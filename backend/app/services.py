import calendar
import random
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session

from .config import settings
from .models import (
    Employee,
    FunFriday,
    FunFridayConductor,
    Poll,
    Setting,
    Vote,
)
from .notifier import notifier

IST = ZoneInfo(settings.TZ)

DEFAULT_SETTINGS: dict[str, str] = {
    "auto_create_day": "thursday",
    "auto_create_time": "09:00",
    "poll_close_time": "13:00",
    "fun_friday_start_time": "16:00",
    "reminder_time": "12:00",
    "no_repeat_events": "3",
    "public_app_url": settings.PUBLIC_APP_URL,
    "veg_photo_path": "/img/veg-snack.webp",
    "non_veg_photo_path": "/img/nonveg-snack.webp",
    "enable_snack_catch": "true",
}


def get_week_start_ist(ref_date: date | None = None) -> date:
    d = ref_date or datetime.now(IST).date()
    return d - timedelta(days=d.weekday())


def get_next_auto_create_dt(db: Session) -> datetime:
    cfg = get_settings_dict(db)
    day_map = {
        "monday": 0,
        "tuesday": 1,
        "wednesday": 2,
        "thursday": 3,
        "friday": 4,
        "saturday": 5,
        "sunday": 6,
    }
    target_wd = day_map.get(cfg.get("auto_create_day", "thursday").lower(), 3)
    create_t = parse_hhmm(cfg.get("auto_create_time", "09:00"))
    now_ist = datetime.now(IST)
    days_ahead = (target_wd - now_ist.weekday()) % 7
    candidate = datetime.combine(now_ist.date() + timedelta(days=days_ahead), create_t, tzinfo=IST)
    if candidate <= now_ist:
        candidate += timedelta(days=7)
    return candidate.astimezone(timezone.utc)


def get_settings_dict(db: Session) -> dict[str, str]:
    rows = db.query(Setting).all()
    result = dict(DEFAULT_SETTINGS)
    for row in rows:
        if row.key != "admin_pin_hash":
            result[row.key] = row.value
    return result


def get_last_friday_of_month(year: int, month: int) -> date:
    last_day = calendar.monthrange(year, month)[1]
    d = date(year, month, last_day)
    while d.weekday() != 4:  # 4 == Friday
        d -= timedelta(days=1)
    return d


def get_upcoming_friday(from_date: date | None = None) -> date:
    d = from_date or datetime.now(IST).date()
    days_ahead = (4 - d.weekday()) % 7
    return d + timedelta(days=days_ahead)


def parse_hhmm(hhmm: str) -> time:
    parts = hhmm.strip().split(":")
    return time(int(parts[0]), int(parts[1]))


def ensure_auto_fun_friday(db: Session, target_date: date | None = None) -> FunFriday | None:
    """Ensure the last Friday of the given month has an auto FunFriday row if not cancelled."""
    ref = target_date or datetime.now(IST).date()
    last_fri = get_last_friday_of_month(ref.year, ref.month)
    existing = db.query(FunFriday).filter(FunFriday.event_date == last_fri).first()
    if existing:
        return existing
    cfg = get_settings_dict(db)
    ff = FunFriday(
        event_date=last_fri,
        is_auto=True,
        is_cancelled=False,
        start_time=cfg.get("fun_friday_start_time", "16:00"),
        announced=False,
    )
    db.add(ff)
    db.commit()
    db.refresh(ff)
    return ff


def random_pick_conductors(db: Session, fun_friday_id: int, no_repeat_n: int = 3) -> list[Employee]:
    """Pick 2 active engineers, avoiding anyone who conducted in the last N Fun Fridays."""
    active_engineers = (
        db.query(Employee)
        .filter(Employee.is_active == True, Employee.role == "engineer")  # noqa: E712
        .all()
    )
    if len(active_engineers) < 2:
        raise ValueError("Need at least 2 active engineers to pick conductors.")

    recent_ffs = (
        db.query(FunFriday)
        .filter(FunFriday.id != fun_friday_id, FunFriday.is_cancelled == False)  # noqa: E712
        .order_by(FunFriday.event_date.desc())
        .limit(max(0, no_repeat_n))
        .all()
    )
    recent_ids: set[int] = set()
    for ff in recent_ffs:
        for c in ff.conductors:
            recent_ids.add(c.employee_id)

    eligible = [e for e in active_engineers if e.id not in recent_ids]
    if len(eligible) < 2:
        eligible = active_engineers

    picked = random.sample(eligible, 2)
    return picked


def build_caterer_summary(db: Session, poll: Poll) -> str:
    votes = db.query(Vote).filter(Vote.poll_id == poll.id).all()
    veg_names = sorted([v.employee.name for v in votes if v.choice == "veg"])
    non_veg_names = sorted([v.employee.name for v in votes if v.choice == "non_veg"])
    not_coming_names = sorted([v.employee.name for v in votes if v.choice == "not_coming"])

    lines = [
        f"Fiesta Snacks Count ({poll.poll_date.strftime('%d %b %Y')})",
        f"Veg: {len(veg_names)}",
        f"Non-Veg: {len(non_veg_names)}",
        f"Not Coming: {len(not_coming_names)}",
        "",
        f"Veg ({len(veg_names)}): {', '.join(veg_names) if veg_names else 'None'}",
        f"Non-Veg ({len(non_veg_names)}): {', '.join(non_veg_names) if non_veg_names else 'None'}",
    ]
    return "\n".join(lines)


def create_weekly_poll_if_needed(db: Session, created_by: str = "auto") -> Poll:
    friday = get_upcoming_friday()
    existing = db.query(Poll).filter(Poll.poll_date == friday).first()
    if existing:
        return existing

    cfg = get_settings_dict(db)
    close_t = parse_hhmm(cfg.get("poll_close_time", "13:00"))
    closes_ist = datetime.combine(friday, close_t, tzinfo=IST)
    closes_utc = closes_ist.astimezone(timezone.utc)

    poll = Poll(
        poll_date=friday,
        closes_at=closes_utc,
        status="open",
        created_by=created_by,
    )
    db.add(poll)
    db.commit()
    db.refresh(poll)

    app_url = cfg.get("public_app_url", settings.PUBLIC_APP_URL)
    msg = (
        f"Friday Snacks Poll is OPEN for {friday.strftime('%d %b %Y')}! "
        f"Vote before {close_t.strftime('%I:%M %p').lstrip('0')}: {app_url}"
    )
    notifier.notify(db, "poll_created", msg)
    return poll


def close_expired_polls(db: Session) -> list[Poll]:
    now_utc = datetime.now(timezone.utc)
    open_polls = db.query(Poll).filter(Poll.status == "open").all()
    closed: list[Poll] = []
    for poll in open_polls:
        closes_at = poll.closes_at
        if closes_at.tzinfo is None:
            closes_at = closes_at.replace(tzinfo=timezone.utc)
        if now_utc >= closes_at:
            poll.status = "closed"
            closed.append(poll)
    if closed:
        db.commit()
        for poll in closed:
            summary = build_caterer_summary(db, poll)
            notifier.notify(db, "poll_closed", summary)
    return closed
