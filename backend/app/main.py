import csv
import io
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import qrcode
from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
from sqlalchemy.orm import Session

from .auth import (
    COOKIE_NAME,
    check_lockout,
    clear_failed_attempts,
    create_admin_token,
    get_or_init_pin_hash,
    hash_pin,
    record_failed_attempt,
    require_admin,
    verify_pin,
)
from .config import settings
from .database import Base, engine, get_db
from .models import (
    Employee,
    FunFriday,
    FunFridayConductor,
    GameChampion,
    GameScore,
    GameSetting,
    Notification,
    NotificationLog,
    Poll,
    PushSubscription,
    Setting,
    Vote,
)
from .notifier import Notifier
from .push import (
    is_push_configured,
    is_valid_push_endpoint,
    resolve_audience_subscriptions,
    send_to_audience,
)
from .scheduler import start_scheduler, stop_scheduler
from .schemas import (
    AdminLoginRequest,
    AdminVoteOverrideRequest,
    ConductorOut,
    EmployeeAdmin,
    EmployeeCreate,
    EmployeeImportRequest,
    EmployeePublic,
    EmployeeUpdate,
    FunFridayCreateUpdate,
    FunFridayOut,
    GameScoreResult,
    GameScoreSubmit,
    LeaderboardEntry,
    NotificationOut,
    PollCounts,
    PollCreateRequest,
    PollDetailsResponse,
    PollPublicResponse,
    PollUpdateRequest,
    RandomPickRequest,
    SettingsUpdateRequest,
    VoteDetail,
    VoteRequest,
)
from .services import (
    build_caterer_summary,
    close_expired_polls,
    create_weekly_poll_if_needed,
    ensure_auto_fun_friday,
    get_game_settings_dict,
    get_next_auto_create_dt,
    get_settings_dict,
    get_upcoming_friday,
    get_week_start_ist,
    parse_hhmm,
    random_pick_conductors,
)

IST = ZoneInfo(settings.TZ)


@asynccontextmanager
async def lifespan(app: FastAPI):
    import logging
    import re
    from sqlalchemy import text

    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        cols = [r[1] for r in conn.execute(text("PRAGMA table_info(polls)")).fetchall()]
        if "ignored_employee_ids" not in cols:
            conn.execute(text("ALTER TABLE polls ADD COLUMN ignored_employee_ids TEXT NOT NULL DEFAULT '[]'"))
    pub_url = settings.PUBLIC_APP_URL
    if pub_url.startswith("http://") or re.search(r":\d+", pub_url.replace("http://", "").replace("https://", "")) or re.search(r"\d+\.\d+\.\d+\.\d+", pub_url):
        logging.getLogger("uvicorn").warning(
            "PUBLIC_APP_URL (%s) uses http, a raw IP, or a port. Set an https:// hostname for WhatsApp one-tap QR share and link previews.",
            pub_url,
        )
    start_scheduler()
    yield
    stop_scheduler()


app = FastAPI(title="Fiesta API", version="2.0.0", lifespan=lifespan)

cors_origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")


def _get_ignored_ids(poll: Poll) -> set[int]:
    import json

    try:
        return set(int(x) for x in json.loads(poll.ignored_employee_ids or "[]"))
    except Exception:
        return set()


def _compute_poll_counts(db: Session, poll: Poll) -> PollCounts:
    ignored = _get_ignored_ids(poll)
    active_emps = db.query(Employee).filter(Employee.is_active == True).all()  # noqa: E712
    eligible_ids = {e.id for e in active_emps if e.id not in ignored}
    votes = db.query(Vote).filter(Vote.poll_id == poll.id).all()
    veg = sum(1 for v in votes if v.choice == "veg" and v.employee_id not in ignored)
    non_veg = sum(1 for v in votes if v.choice == "non_veg" and v.employee_id not in ignored)
    not_coming = sum(1 for v in votes if v.choice == "not_coming" and v.employee_id not in ignored)
    voted_eligible = {v.employee_id for v in votes if v.employee_id in eligible_ids}
    not_voted = max(0, len(eligible_ids) - len(voted_eligible))
    return PollCounts(veg=veg, non_veg=non_veg, not_coming=not_coming, not_voted=not_voted)


def _ff_to_out(ff: FunFriday) -> FunFridayOut:
    return FunFridayOut(
        id=ff.id,
        event_date=ff.event_date,
        is_auto=ff.is_auto,
        is_cancelled=ff.is_cancelled,
        activity_name=ff.activity_name,
        activity_description=ff.activity_description,
        start_time=ff.start_time,
        announced=ff.announced,
        conductors=[ConductorOut(id=c.employee.id, name=c.employee.name) for c in ff.conductors],
    )


# ─── PUBLIC ENDPOINTS ──────────────────────────────────────────────────────────


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/og-image.png")
def get_og_image(db: Session = Depends(get_db)):
    from PIL import ImageDraw

    cfg = get_settings_dict(db)
    app_url = cfg.get("public_app_url", settings.PUBLIC_APP_URL)

    img = Image.new("RGB", (1200, 630), "#0E0E10")
    draw = ImageDraw.Draw(img)

    # Lime accent block on right for QR
    draw.rounded_rectangle([760, 65, 1135, 565], radius=36, fill="#D4FF3F")
    qr = qrcode.QRCode(version=1, box_size=9, border=2)
    qr.add_data(app_url)
    qr.make(fit=True)
    qr_img = qr.make_image(fill_color="#0E0E10", back_color="#F5F0E6").convert("RGB").resize((300, 300))
    img.paste(qr_img, (798, 120))

    # Left brand text blocks
    draw.text((70, 90), "FIESTA.", fill="#D4FF3F")
    draw.text((70, 170), "VEG OR NON-VEG?", fill="#F5F0E6")
    draw.rounded_rectangle([70, 290, 260, 370], radius=20, fill="#D4FF3F")
    draw.rounded_rectangle([285, 290, 520, 370], radius=20, fill="#FF6B4A")

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="image/png",
        headers={"Cache-Control": "public, max-age=300"},
    )


@app.get("/api/og", response_class=HTMLResponse)
def get_og_html(db: Session = Depends(get_db)):
    import html as html_lib

    cfg = get_settings_dict(db)
    app_url = html_lib.escape(cfg.get("public_app_url", settings.PUBLIC_APP_URL).rstrip("/"))
    close_time = html_lib.escape(cfg.get("poll_close_time", "13:00"))
    html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Fiesta. | Friday Snacks</title>
  <meta property="og:type" content="website" />
  <meta property="og:title" content="Friday Fiesta: Veg or non-veg?" />
  <meta property="og:description" content="Vote before {close_time}" />
  <meta property="og:image" content="{app_url}/api/og-image.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:url" content="{app_url}/" />
  <meta name="twitter:card" content="summary_large_image" />
</head>
<body>Redirecting to Fiesta...</body>
</html>"""
    return HTMLResponse(content=html)


@app.get("/api/poll/current", response_model=PollPublicResponse | None)
def get_current_poll(db: Session = Depends(get_db)):
    close_expired_polls(db)
    open_poll = (
        db.query(Poll)
        .filter(Poll.status == "open")
        .order_by(Poll.poll_date.desc(), Poll.created_at.desc(), Poll.id.desc())
        .first()
    )
    poll = open_poll or (
        db.query(Poll)
        .filter(Poll.status != "archived")
        .order_by(Poll.poll_date.desc(), Poll.created_at.desc(), Poll.id.desc())
        .first()
    )
    if not poll:
        return None
    return PollPublicResponse(
        id=poll.id,
        poll_date=poll.poll_date,
        closes_at=poll.closes_at,
        status=poll.status,
        counts=_compute_poll_counts(db, poll),
    )


@app.get("/api/poll/{poll_id}/my-vote")
def get_my_vote(poll_id: int, employee_id: int, db: Session = Depends(get_db)):
    vote = (
        db.query(Vote)
        .filter(Vote.poll_id == poll_id, Vote.employee_id == employee_id)
        .first()
    )
    return {"choice": vote.choice if vote else None}


@app.get("/api/employees", response_model=list[EmployeePublic])
def list_public_employees(db: Session = Depends(get_db)):
    return (
        db.query(Employee)
        .filter(Employee.is_active == True)  # noqa: E712
        .order_by(Employee.name.asc())
        .all()
    )


@app.post("/api/vote", response_model=PollPublicResponse)
def cast_vote(payload: VoteRequest, db: Session = Depends(get_db)):
    close_expired_polls(db)
    poll = db.query(Poll).filter(Poll.status == "open").order_by(Poll.poll_date.desc()).first()
    if not poll:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No open poll available")

    now_utc = datetime.now(timezone.utc)
    closes_at = poll.closes_at if poll.closes_at.tzinfo else poll.closes_at.replace(tzinfo=timezone.utc)
    if now_utc >= closes_at:
        poll.status = "closed"
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Poll is closed")

    emp = db.query(Employee).filter(Employee.id == payload.employee_id, Employee.is_active == True).first()  # noqa: E712
    if not emp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")

    vote = db.query(Vote).filter(Vote.poll_id == poll.id, Vote.employee_id == emp.id).first()
    if vote:
        vote.choice = payload.choice
        vote.updated_at = now_utc
    else:
        vote = Vote(poll_id=poll.id, employee_id=emp.id, choice=payload.choice, updated_at=now_utc)
        db.add(vote)
    db.commit()

    return PollPublicResponse(
        id=poll.id,
        poll_date=poll.poll_date,
        closes_at=poll.closes_at,
        status=poll.status,
        counts=_compute_poll_counts(db, poll),
    )


@app.get("/api/funfriday/current", response_model=FunFridayOut | None)
def get_current_fun_friday(db: Session = Depends(get_db)):
    today = datetime.now(IST).date()
    ensure_auto_fun_friday(db, today)
    ff = (
        db.query(FunFriday)
        .filter(
            FunFriday.event_date >= today,
            FunFriday.is_cancelled == False,  # noqa: E712
            FunFriday.announced == True,  # noqa: E712
        )
        .order_by(FunFriday.event_date.asc())
        .first()
    )
    if not ff:
        return None
    return _ff_to_out(ff)


@app.get("/api/funfriday/history", response_model=list[FunFridayOut])
def get_fun_friday_history(db: Session = Depends(get_db)):
    today = datetime.now(IST).date()
    rows = (
        db.query(FunFriday)
        .filter(
            FunFriday.event_date < today,
            FunFriday.is_cancelled == False,  # noqa: E712
            FunFriday.announced == True,  # noqa: E712
        )
        .order_by(FunFriday.event_date.desc())
        .limit(50)
        .all()
    )
    return [_ff_to_out(r) for r in rows]


@app.get("/api/settings/public")
def get_public_settings(db: Session = Depends(get_db)):
    cfg = get_settings_dict(db)
    return {
        "veg_photo_path": cfg.get("veg_photo_path", "/img/veg-snack.webp"),
        "non_veg_photo_path": cfg.get("non_veg_photo_path", "/img/nonveg-snack.webp"),
        "poll_close_time": cfg.get("poll_close_time", "13:00"),
        "fun_friday_start_time": cfg.get("fun_friday_start_time", "16:00"),
        "enable_snack_catch": cfg.get("enable_snack_catch", "true") == "true",
        "auto_create_day": cfg.get("auto_create_day", "thursday"),
        "auto_create_time": cfg.get("auto_create_time", "09:00"),
        "next_poll_at": get_next_auto_create_dt(db).isoformat(),
    }


# ─── SNACK CATCH GAME ──────────────────────────────────────────────────────────


def _compute_leaderboard(db: Session, scope: str, limit: int = 10) -> list[LeaderboardEntry]:
    from sqlalchemy import func

    q = (
        db.query(
            GameScore.employee_id,
            Employee.name,
            func.max(GameScore.score).label("best_score"),
        )
        .join(Employee, Employee.id == GameScore.employee_id)
        .filter(GameScore.is_archived == False, Employee.hide_from_leaderboard == False)  # noqa: E712
    )

    if scope == "week":
        q = q.filter(GameScore.week_start == get_week_start_ist())

    rows = (
        q.group_by(GameScore.employee_id, Employee.name)
        .order_by(func.max(GameScore.score).desc())
        .limit(limit)
        .all()
    )
    return [
        LeaderboardEntry(
            rank=idx + 1,
            employee_id=r.employee_id,
            employee_name=r.name,
            best_score=r.best_score,
        )
        for idx, r in enumerate(rows)
    ]


@app.get("/api/game/config")
def get_game_config(db: Session = Depends(get_db)):
    gs = get_game_settings_dict(db)
    return {
        "enable_snack_catch": gs["enable_snack_catch"] == "true",
        "availability": gs["availability"],
        "round_seconds": int(gs["round_seconds"]),
        "difficulty": gs["difficulty"],
        "good_points": int(gs["good_points"]),
        "golden_points": int(gs["golden_points"]),
        "bad_points": int(gs["bad_points"]),
        "top_n": int(gs["top_n"]),
        "hide_leaderboard": gs["hide_leaderboard"] == "true",
        "prize_text": gs["prize_text"],
        "sound_default": gs["sound_default"] == "on",
    }


@app.post("/api/game/score", response_model=GameScoreResult)
def submit_game_score(payload: GameScoreSubmit, db: Session = Depends(get_db)):
    gs = get_game_settings_dict(db)
    if gs["enable_snack_catch"] != "true":
        raise HTTPException(status_code=403, detail="Snack Catch is currently disabled")

    emp = db.query(Employee).filter(Employee.id == payload.employee_id, Employee.is_active == True).first()  # noqa: E712
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    round_sec = int(gs["round_seconds"])
    golden_pts = int(gs["golden_points"])
    max_theoretical = round_sec * 8
    if payload.score > payload.catches * golden_pts or payload.score > max_theoretical:
        raise HTTPException(status_code=400, detail="Invalid score for round settings")

    now_utc = datetime.now(timezone.utc)
    cooldown = int(gs["cooldown_seconds"])
    last_play = (
        db.query(GameScore)
        .filter(GameScore.employee_id == emp.id, GameScore.is_archived == False)  # noqa: E712
        .order_by(GameScore.played_at.desc())
        .first()
    )
    if last_play and cooldown > 0:
        played_at = last_play.played_at if last_play.played_at.tzinfo else last_play.played_at.replace(tzinfo=timezone.utc)
        if (now_utc - played_at).total_seconds() < cooldown:
            raise HTTPException(status_code=429, detail=f"Too many submissions. Wait {cooldown} seconds.")

    max_daily = int(gs["max_plays_per_day"])
    if max_daily > 0:
        today_start_ist = datetime.combine(datetime.now(IST).date(), datetime.min.time(), tzinfo=IST).astimezone(timezone.utc)
        today_count = (
            db.query(GameScore)
            .filter(GameScore.employee_id == emp.id, GameScore.played_at >= today_start_ist)
            .count()
        )
        if today_count >= max_daily:
            raise HTTPException(status_code=429, detail="Daily play limit reached")

    week_start = get_week_start_ist()
    prev_best_row = (
        db.query(GameScore)
        .filter(
            GameScore.employee_id == emp.id,
            GameScore.week_start == week_start,
            GameScore.is_archived == False,  # noqa: E712
        )
        .order_by(GameScore.score.desc())
        .first()
    )
    is_pb = prev_best_row is None or payload.score > prev_best_row.score

    db.add(
        GameScore(
            employee_id=emp.id,
            score=payload.score,
            round_seconds=round_sec,
            played_at=now_utc,
            week_start=week_start,
        )
    )
    db.commit()

    board = _compute_leaderboard(db, "week", limit=100)
    rank = next((b.rank for b in board if b.employee_id == emp.id), None)

    return GameScoreResult(score=payload.score, is_personal_best=is_pb, rank=rank, week_start=week_start)


@app.get("/api/game/leaderboard", response_model=list[LeaderboardEntry])
def get_game_leaderboard(scope: str = "week", db: Session = Depends(get_db)):
    gs = get_game_settings_dict(db)
    if gs["hide_leaderboard"] == "true":
        return []
    limit = int(gs["top_n"])
    return _compute_leaderboard(db, "all" if scope == "all" else "week", limit=limit)


@app.get("/api/admin/game/settings")
def admin_get_game_settings(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    return get_game_settings_dict(db)


@app.put("/api/admin/game/settings")
def admin_update_game_settings(
    payload: dict,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    if "round_seconds" in payload:
        rs = int(payload["round_seconds"])
        if rs < 15 or rs > 60:
            raise HTTPException(status_code=400, detail="round_seconds must be between 15 and 60")
    if "top_n" in payload:
        tn = int(payload["top_n"])
        if tn < 5 or tn > 20:
            raise HTTPException(status_code=400, detail="top_n must be between 5 and 20")

    for k, v in payload.items():
        row = db.query(GameSetting).filter(GameSetting.key == k).first()
        if row:
            row.value = str(v)
        else:
            db.add(GameSetting(key=k, value=str(v)))
    db.commit()
    return get_game_settings_dict(db)


@app.post("/api/admin/game/reset")
def admin_reset_game_leaderboard(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    board = _compute_leaderboard(db, "week", limit=1)
    if board:
        champ = board[0]
        db.add(
            GameChampion(
                week_start=get_week_start_ist(),
                employee_id=champ.employee_id,
                score=champ.best_score,
            )
        )
    db.query(GameScore).filter(GameScore.is_archived == False).update({"is_archived": True})  # noqa: E712
    db.commit()
    return {"ok": True}


@app.get("/api/admin/game/scores")
def admin_list_game_scores(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    rows = (
        db.query(GameScore)
        .filter(GameScore.is_archived == False)  # noqa: E712
        .order_by(GameScore.played_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": r.id,
            "employee_id": r.employee_id,
            "employee_name": r.employee.name,
            "score": r.score,
            "round_seconds": r.round_seconds,
            "played_at": r.played_at,
        }
        for r in rows
    ]


@app.delete("/api/admin/game/scores/{score_id}")
def admin_delete_game_score(score_id: int, db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    row = db.query(GameScore).filter(GameScore.id == score_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Score not found")
    db.delete(row)
    db.commit()
    return {"ok": True}


@app.get("/api/admin/game/champions")
def admin_list_champions(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    rows = db.query(GameChampion).order_by(GameChampion.week_start.desc(), GameChampion.id.desc()).limit(8).all()
    return [
        {
            "id": r.id,
            "week_start": r.week_start,
            "employee_name": r.employee.name,
            "score": r.score,
        }
        for r in rows
    ]


@app.post("/api/admin/share-log")
def admin_log_share(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    t_str = datetime.now(IST).strftime("%I:%M %p").lstrip("0")
    db.add(Notification(type="share", message=f"Poll link shared, {t_str}", is_read=False))
    db.commit()
    return {"ok": True, "time": t_str}


# ─── WEB PUSH & ANNOUNCEMENTS ──────────────────────────────────────────────────


@app.get("/api/push/public-key")
def push_public_key():
    return {
        "enabled": is_push_configured(),
        "public_key": settings.VAPID_PUBLIC_KEY or None,
    }


@app.post("/api/push/subscribe")
def push_subscribe(payload: dict, request: Request, db: Session = Depends(get_db)):
    endpoint = str(payload.get("endpoint", "")).strip()
    keys = payload.get("keys") or {}
    p256dh = str(keys.get("p256dh", "")).strip()
    auth = str(keys.get("auth", "")).strip()
    emp_id = payload.get("employee_id")

    if not endpoint or not p256dh or not auth:
        raise HTTPException(status_code=400, detail="Invalid push subscription")
    if not is_valid_push_endpoint(endpoint):
        raise HTTPException(status_code=400, detail="Unsupported push endpoint")

    ua = (request.headers.get("user-agent") or "")[:250]
    existing = db.query(PushSubscription).filter(PushSubscription.endpoint == endpoint).first()
    if existing:
        existing.p256dh = p256dh
        existing.auth = auth
        existing.employee_id = int(emp_id) if emp_id else None
        existing.user_agent = ua
        existing.is_active = True
        existing.failed_count = 0
    else:
        db.add(
            PushSubscription(
                employee_id=int(emp_id) if emp_id else None,
                endpoint=endpoint,
                p256dh=p256dh,
                auth=auth,
                user_agent=ua,
                is_active=True,
            )
        )
    db.commit()
    return {"ok": True}


@app.post("/api/push/unsubscribe")
def push_unsubscribe(payload: dict, db: Session = Depends(get_db)):
    endpoint = str(payload.get("endpoint", "")).strip()
    if endpoint:
        sub = db.query(PushSubscription).filter(PushSubscription.endpoint == endpoint).first()
        if sub:
            sub.is_active = False
            db.commit()
    return {"ok": True}


@app.get("/api/announcements/latest")
def latest_announcement(since: int | None = None, db: Session = Depends(get_db)):
    from datetime import timedelta

    cutoff = datetime.now(timezone.utc) - timedelta(hours=2)
    q = db.query(NotificationLog).filter(
        NotificationLog.kind.in_(["snacks_ready", "custom"]),
        NotificationLog.created_at >= cutoff,
    )
    if since is not None:
        q = q.filter(NotificationLog.id > since)
    row = q.order_by(NotificationLog.created_at.desc()).first()
    if not row:
        return None
    return {
        "id": row.id,
        "kind": row.kind,
        "title": row.title,
        "body": row.body,
        "important": row.important,
        "sent_at": row.created_at,
        "created_at": row.created_at,
    }


@app.post("/api/announcements/{notif_id}/ack")
def ack_announcement(notif_id: int, db: Session = Depends(get_db)):
    row = db.query(NotificationLog).filter(NotificationLog.id == notif_id).first()
    if row:
        row.ack_count += 1
        db.commit()
    return {"ok": True}


@app.post("/api/admin/notify")
def admin_send_notify(payload: dict, db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    from datetime import timedelta

    kind = str(payload.get("kind", "snacks_ready"))
    audience = str(payload.get("audience", "voted"))
    custom_body = str(payload.get("body", "")).strip()
    custom_title = str(payload.get("title", "")).strip()

    if kind == "snacks_ready":
        title = "Snacks are ready"
        body = "Collect your snacks from the cafeteria."
        if custom_body:
            body = f"{body} {custom_body}"
        tag = "snacks-ready"
    elif kind == "custom":
        if not custom_title or not custom_body:
            raise HTTPException(status_code=400, detail="Title and message are required")
        if len(custom_body) > 140:
            raise HTTPException(status_code=400, detail="Message must be 140 characters or less")
        title = custom_title
        body = custom_body
        tag = "custom"
    else:
        raise HTTPException(status_code=400, detail="Unsupported notification kind")

    # 60s duplicate broadcast rate limit
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=60)
    recent = (
        db.query(NotificationLog)
        .filter(
            NotificationLog.kind == kind,
            NotificationLog.audience == audience,
            NotificationLog.created_at >= cutoff,
        )
        .first()
    )
    if recent:
        raise HTTPException(status_code=429, detail="Already sent in the last 60 seconds. Please wait.")

    important = bool(payload.get("important", kind == "snacks_ready"))
    log = send_to_audience(
        db=db,
        kind=kind,
        title=title,
        body=body,
        url="/",
        audience=audience,
        ttl=7200,
        tag=tag,
        created_by="admin",
        important=important,
    )
    return {
        "id": log.id,
        "sent_count": log.sent_count,
        "failed_count": log.failed_count,
        "created_at": log.created_at,
    }


@app.post("/api/admin/notify/test")
def admin_send_test_notify(payload: dict, db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    endpoint = str(payload.get("endpoint", "")).strip()
    if not endpoint:
        raise HTTPException(status_code=400, detail="No device endpoint provided")
    sub = db.query(PushSubscription).filter(PushSubscription.endpoint == endpoint, PushSubscription.is_active == True).first()  # noqa: E712
    if not sub:
        raise HTTPException(status_code=404, detail="Device not subscribed")
    from .push import _send_one
    import json

    payload_json = json.dumps(
        {
            "title": "Fiesta. Test",
            "body": "Push notifications are working on this device!",
            "icon": "/icon-192.png",
            "badge": "/icon-192.png",
            "tag": "test",
            "data": {"url": "/"},
        }
    )
    _, ok, _ = _send_one(
        {"id": sub.id, "endpoint": sub.endpoint, "p256dh": sub.p256dh, "auth": sub.auth},
        payload_json,
        300,
        "normal",
    )
    return {"ok": ok}


@app.get("/api/admin/notify/history")
def admin_notify_history(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    rows = db.query(NotificationLog).order_by(NotificationLog.created_at.desc()).limit(30).all()
    return [
        {
            "id": r.id,
            "kind": r.kind,
            "title": r.title,
            "body": r.body,
            "audience": r.audience,
            "sent_count": r.sent_count,
            "failed_count": r.failed_count,
            "ack_count": r.ack_count,
            "important": r.important,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@app.get("/api/admin/notify/stats")
def admin_notify_stats(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    active_subs = db.query(PushSubscription).filter(PushSubscription.is_active == True).all()  # noqa: E712
    sub_emp_ids = {s.employee_id for s in active_subs if s.employee_id is not None}
    emps = db.query(Employee).filter(Employee.is_active == True).order_by(Employee.name.asc()).all()  # noqa: E712
    unsubscribed = [{"id": e.id, "name": e.name} for e in emps if e.id not in sub_emp_ids]
    return {
        "active_phones": len(active_subs),
        "subscribed_employees": len(sub_emp_ids),
        "total_employees": len(emps),
        "unsubscribed_employees": unsubscribed,
    }


# ─── ADMIN AUTH ────────────────────────────────────────────────────────────────


@app.post("/api/admin/login")
def admin_login(
    payload: AdminLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    client_ip = request.client.host if request.client else "unknown"
    check_lockout(client_ip)

    pin_hash = get_or_init_pin_hash(db)
    if not verify_pin(payload.pin, pin_hash):
        remaining = record_failed_attempt(client_ip)
        if remaining == 0:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many wrong PIN attempts. Locked out for 5 minutes.",
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid PIN. {remaining} attempts remaining.",
        )

    clear_failed_attempts(client_ip)
    token = create_admin_token()
    is_https = (
        request.url.scheme == "https"
        or request.headers.get("x-forwarded-proto") == "https"
    )
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=is_https,
        max_age=8 * 3600,
        path="/",
    )
    return {"ok": True}


@app.post("/api/admin/logout")
def admin_logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@app.get("/api/admin/me")
def admin_me(_: dict = Depends(require_admin)):
    return {"authenticated": True}


# ─── ADMIN EMPLOYEES ───────────────────────────────────────────────────────────


@app.get("/api/admin/employees", response_model=list[EmployeeAdmin])
def admin_list_employees(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    return db.query(Employee).order_by(Employee.name.asc()).all()


@app.post("/api/admin/employees", response_model=EmployeeAdmin, status_code=201)
def admin_create_employee(
    payload: EmployeeCreate,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    existing = db.query(Employee).filter(Employee.name == payload.name.strip()).first()
    if existing:
        raise HTTPException(status_code=400, detail="Employee with this name already exists")
    emp = Employee(
        name=payload.name.strip(),
        role=payload.role,
        default_diet=payload.default_diet,
        phone=payload.phone.strip() if payload.phone else None,
        is_active=payload.is_active,
    )
    db.add(emp)
    db.commit()
    db.refresh(emp)
    return emp


@app.put("/api/admin/employees/{emp_id}", response_model=EmployeeAdmin)
def admin_update_employee(
    emp_id: int,
    payload: EmployeeUpdate,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    emp = db.query(Employee).filter(Employee.id == emp_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    if payload.name is not None:
        emp.name = payload.name.strip()
    if payload.role is not None:
        emp.role = payload.role
    if payload.default_diet is not None:
        emp.default_diet = payload.default_diet
    if payload.phone is not None:
        emp.phone = payload.phone.strip() or None
    if payload.is_active is not None:
        emp.is_active = payload.is_active
    if payload.hide_from_leaderboard is not None:
        emp.hide_from_leaderboard = payload.hide_from_leaderboard
    db.commit()
    db.refresh(emp)
    return emp


@app.delete("/api/admin/employees/{emp_id}")
def admin_delete_employee(
    emp_id: int,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    emp = db.query(Employee).filter(Employee.id == emp_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    db.delete(emp)
    db.commit()
    return {"ok": True}


@app.post("/api/admin/employees/import")
def admin_import_employees(
    payload: EmployeeImportRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    reader = csv.reader(io.StringIO(payload.csv_text.strip()))
    added = 0
    for row in reader:
        if not row:
            continue
        name = row[0].strip()
        if not name or name.lower() == "name":
            continue
        if db.query(Employee).filter(Employee.name == name).first():
            continue
        diet = row[1].strip().lower() if len(row) > 1 and row[1].strip() else None
        if diet not in ("veg", "non_veg", "not_coming", None):
            diet = None
        phone = row[2].strip() if len(row) > 2 and row[2].strip() else None
        db.add(Employee(name=name, role="engineer", default_diet=diet, phone=phone, is_active=True))
        added += 1
    db.commit()
    return {"added": added}


# ─── ADMIN POLL ────────────────────────────────────────────────────────────────


@app.get("/api/admin/polls", response_model=list[PollPublicResponse])
def admin_list_polls(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    polls = db.query(Poll).order_by(Poll.poll_date.desc(), Poll.id.desc()).limit(30).all()
    return [
        PollPublicResponse(
            id=p.id,
            poll_date=p.poll_date,
            closes_at=p.closes_at,
            status=p.status,
            counts=_compute_poll_counts(db, p),
        )
        for p in polls
    ]


@app.post("/api/admin/poll", response_model=PollPublicResponse, status_code=201)
def admin_create_poll(
    payload: PollCreateRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    poll_date = payload.poll_date or get_upcoming_friday()
    existing = (
        db.query(Poll)
        .filter(Poll.poll_date == poll_date, Poll.status != "archived")
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"POLL_EXISTS:{existing.id}",
        )

    import json

    cfg = get_settings_dict(db)
    close_t = parse_hhmm(cfg.get("poll_close_time", "13:00"))
    closes_at = payload.closes_at or datetime.combine(poll_date, close_t, tzinfo=IST).astimezone(timezone.utc)
    poll = Poll(
        poll_date=poll_date,
        closes_at=closes_at,
        status="open",
        created_by="admin",
        ignored_employee_ids=json.dumps(payload.ignored_employee_ids),
    )
    db.add(poll)
    db.commit()
    db.refresh(poll)
    return PollPublicResponse(
        id=poll.id,
        poll_date=poll.poll_date,
        closes_at=poll.closes_at,
        status=poll.status,
        counts=_compute_poll_counts(db, poll),
    )


@app.post("/api/admin/poll/{poll_id}/start-fresh", response_model=PollPublicResponse, status_code=201)
def admin_start_fresh_poll(
    poll_id: int,
    payload: PollCreateRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    old_poll = db.query(Poll).filter(Poll.id == poll_id).first()
    if not old_poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    old_poll.status = "archived"

    poll_date = payload.poll_date or old_poll.poll_date
    cfg = get_settings_dict(db)
    close_t = parse_hhmm(cfg.get("poll_close_time", "13:00"))
    closes_at = payload.closes_at or datetime.combine(poll_date, close_t, tzinfo=IST).astimezone(timezone.utc)
    new_poll = Poll(poll_date=poll_date, closes_at=closes_at, status="open", created_by="admin")
    db.add(new_poll)
    db.commit()
    db.refresh(new_poll)
    return PollPublicResponse(
        id=new_poll.id,
        poll_date=new_poll.poll_date,
        closes_at=new_poll.closes_at,
        status=new_poll.status,
        counts=_compute_poll_counts(db, new_poll),
    )


@app.patch("/api/admin/poll/{poll_id}", response_model=PollPublicResponse)
def admin_update_poll(
    poll_id: int,
    payload: PollUpdateRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    import json

    poll = db.query(Poll).filter(Poll.id == poll_id).first()
    if not poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    if payload.poll_date is not None:
        poll.poll_date = payload.poll_date
    if payload.closes_at is not None:
        poll.closes_at = payload.closes_at
    if payload.status is not None:
        poll.status = payload.status
    if payload.ignored_employee_ids is not None:
        poll.ignored_employee_ids = json.dumps(payload.ignored_employee_ids)
    db.commit()
    db.refresh(poll)
    return PollPublicResponse(
        id=poll.id,
        poll_date=poll.poll_date,
        closes_at=poll.closes_at,
        status=poll.status,
        counts=_compute_poll_counts(db, poll),
    )


@app.delete("/api/admin/poll/{poll_id}")
def admin_delete_poll(
    poll_id: int,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    poll = db.query(Poll).filter(Poll.id == poll_id).first()
    if not poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    db.delete(poll)
    db.commit()
    return {"ok": True}


@app.get("/api/admin/poll/{poll_id}/details", response_model=PollDetailsResponse)
def admin_poll_details(
    poll_id: int,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    poll = db.query(Poll).filter(Poll.id == poll_id).first()
    if not poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    votes = db.query(Vote).filter(Vote.poll_id == poll.id).order_by(Vote.updated_at.desc()).all()
    voted_ids = {v.employee_id for v in votes}
    ignored = _get_ignored_ids(poll)
    active_emps = db.query(Employee).filter(Employee.is_active == True).order_by(Employee.name.asc()).all()  # noqa: E712
    non_voters = [e for e in active_emps if e.id not in voted_ids and e.id not in ignored]

    return PollDetailsResponse(
        id=poll.id,
        poll_date=poll.poll_date,
        closes_at=poll.closes_at,
        status=poll.status,
        counts=_compute_poll_counts(db, poll),
        votes=[
            VoteDetail(
                employee_id=v.employee_id,
                employee_name=v.employee.name,
                choice=v.choice,
                updated_at=v.updated_at,
            )
            for v in votes
        ],
        non_voters=non_voters,
        caterer_summary=build_caterer_summary(db, poll),
    )


@app.put("/api/admin/vote")
def admin_override_vote(
    payload: AdminVoteOverrideRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    poll = db.query(Poll).filter(Poll.id == payload.poll_id).first()
    if not poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    emp = db.query(Employee).filter(Employee.id == payload.employee_id).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    now_utc = datetime.now(timezone.utc)
    vote = db.query(Vote).filter(Vote.poll_id == poll.id, Vote.employee_id == emp.id).first()
    if vote:
        vote.choice = payload.choice
        vote.updated_at = now_utc
    else:
        db.add(Vote(poll_id=poll.id, employee_id=emp.id, choice=payload.choice, updated_at=now_utc))
    db.commit()
    return {"ok": True}


@app.get("/api/admin/poll/{poll_id}/export")
def admin_export_poll_csv(
    poll_id: int,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    poll = db.query(Poll).filter(Poll.id == poll_id).first()
    if not poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    votes = db.query(Vote).filter(Vote.poll_id == poll.id).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Name", "Choice", "Updated At (IST)"])
    for v in votes:
        dt_ist = v.updated_at.astimezone(IST).strftime("%Y-%m-%d %H:%M:%S")
        writer.writerow([v.employee.name, v.choice, dt_ist])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=fiesta-poll-{poll.poll_date}.csv"},
    )


# ─── ADMIN FUN FRIDAY ──────────────────────────────────────────────────────────


@app.get("/api/admin/funfriday", response_model=list[FunFridayOut])
def admin_list_fun_fridays(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    rows = db.query(FunFriday).order_by(FunFriday.event_date.desc()).all()
    return [_ff_to_out(r) for r in rows]


@app.post("/api/admin/funfriday", response_model=FunFridayOut)
def admin_upsert_fun_friday(
    payload: FunFridayCreateUpdate,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    if len(payload.conductor_ids) not in (0, 2):
        raise HTTPException(status_code=400, detail="Select either 0 or exactly 2 conductors")
    if len(set(payload.conductor_ids)) != len(payload.conductor_ids):
        raise HTTPException(status_code=400, detail="Conductors must be 2 distinct engineers")

    ff = db.query(FunFriday).filter(FunFriday.event_date == payload.event_date).first()
    if not ff:
        ff = FunFriday(
            event_date=payload.event_date,
            is_auto=False,
            is_cancelled=payload.is_cancelled,
            activity_name=payload.activity_name,
            activity_description=payload.activity_description,
            start_time=payload.start_time,
        )
        db.add(ff)
        db.flush()
    else:
        ff.is_cancelled = payload.is_cancelled
        ff.activity_name = payload.activity_name
        ff.activity_description = payload.activity_description
        ff.start_time = payload.start_time

    db.query(FunFridayConductor).filter(FunFridayConductor.fun_friday_id == ff.id).delete()
    for emp_id in payload.conductor_ids:
        db.add(FunFridayConductor(fun_friday_id=ff.id, employee_id=emp_id))
    db.commit()
    db.refresh(ff)
    return _ff_to_out(ff)


@app.post("/api/admin/funfriday/random-pick", response_model=list[ConductorOut])
def admin_random_pick(
    payload: RandomPickRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    ff = db.query(FunFriday).filter(FunFriday.id == payload.fun_friday_id).first()
    if not ff:
        raise HTTPException(status_code=404, detail="Fun Friday not found")
    cfg = get_settings_dict(db)
    no_repeat_n = int(cfg.get("no_repeat_events", "3"))
    try:
        picked = random_pick_conductors(db, ff.id, no_repeat_n=no_repeat_n)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    db.query(FunFridayConductor).filter(FunFridayConductor.fun_friday_id == ff.id).delete()
    for emp in picked:
        db.add(FunFridayConductor(fun_friday_id=ff.id, employee_id=emp.id))
    db.commit()
    return [ConductorOut(id=e.id, name=e.name) for e in picked]


@app.post("/api/admin/funfriday/{ff_id}/announce", response_model=FunFridayOut)
def admin_announce_fun_friday(
    ff_id: int,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    ff = db.query(FunFriday).filter(FunFriday.id == ff_id).first()
    if not ff:
        raise HTTPException(status_code=404, detail="Fun Friday not found")
    if len(ff.conductors) != 2:
        raise HTTPException(status_code=400, detail="Must assign exactly 2 conductors before announcing")
    ff.announced = True
    db.commit()
    db.refresh(ff)
    return _ff_to_out(ff)


@app.post("/api/admin/funfriday/{ff_id}/cancel", response_model=FunFridayOut)
def admin_cancel_fun_friday(
    ff_id: int,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    ff = db.query(FunFriday).filter(FunFriday.id == ff_id).first()
    if not ff:
        raise HTTPException(status_code=404, detail="Fun Friday not found")
    ff.is_cancelled = True
    ff.announced = False
    db.commit()
    db.refresh(ff)
    return _ff_to_out(ff)


@app.delete("/api/admin/funfriday/{ff_id}")
def admin_delete_fun_friday(
    ff_id: int,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    ff = db.query(FunFriday).filter(FunFriday.id == ff_id).first()
    if not ff:
        raise HTTPException(status_code=404, detail="Fun Friday not found")
    db.delete(ff)
    db.commit()
    return {"ok": True}


# ─── ADMIN SETTINGS, QR & NOTIFICATIONS ────────────────────────────────────────


@app.get("/api/admin/settings")
def admin_get_settings(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    return get_settings_dict(db)


@app.put("/api/admin/settings")
def admin_update_settings(
    payload: SettingsUpdateRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    data = payload.model_dump(exclude_none=True)
    if "message_link_text" in data and " " in data["message_link_text"]:
        raise HTTPException(status_code=400, detail="message_link_text cannot contain spaces")
    new_pin = data.pop("new_admin_pin", None)
    if new_pin:
        row = db.query(Setting).filter(Setting.key == "admin_pin_hash").first()
        hashed = hash_pin(new_pin)
        if row:
            row.value = hashed
        else:
            db.add(Setting(key="admin_pin_hash", value=hashed))

    for k, v in data.items():
        row = db.query(Setting).filter(Setting.key == k).first()
        if row:
            row.value = str(v)
        else:
            db.add(Setting(key=k, value=str(v)))
    db.commit()
    return get_settings_dict(db)


@app.post("/api/admin/settings/photo")
async def admin_upload_photo(
    kind: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    if kind not in ("veg", "non_veg"):
        raise HTTPException(status_code=400, detail="kind must be 'veg' or 'non_veg'")

    raw = await file.read()
    try:
        img = Image.open(io.BytesIO(raw)).convert("RGB")
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid image file")

    if img.width > 800:
        ratio = 800 / img.width
        img = img.resize((800, int(img.height * ratio)), Image.Resampling.LANCZOS)

    filename = f"{kind}.webp"
    out_path = Path(settings.UPLOAD_DIR) / filename
    img.save(out_path, format="WEBP", quality=82, method=6)

    key = "veg_photo_path" if kind == "veg" else "non_veg_photo_path"
    url_path = f"/uploads/{filename}?v={int(datetime.now(timezone.utc).timestamp())}"
    row = db.query(Setting).filter(Setting.key == key).first()
    if row:
        row.value = url_path
    else:
        db.add(Setting(key=key, value=url_path))
    db.commit()
    return {"path": url_path}


@app.get("/api/admin/qr")
def admin_get_qr(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    cfg = get_settings_dict(db)
    app_url = cfg.get("public_app_url", settings.PUBLIC_APP_URL)
    qr = qrcode.QRCode(version=1, box_size=10, border=2)
    qr.add_data(app_url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0E0E10", back_color="#F5F0E6")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return StreamingResponse(buf, media_type="image/png")


@app.get("/api/admin/notifications", response_model=list[NotificationOut])
def admin_get_notifications(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    return db.query(Notification).order_by(Notification.created_at.desc()).limit(20).all()


@app.get("/api/admin/network-ip")
def admin_get_network_ip(_: dict = Depends(require_admin)):
    import socket

    ip = "127.0.0.1"
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
    except Exception:
        pass
    return {"ip": ip, "url": f"http://{ip}:5173"}
