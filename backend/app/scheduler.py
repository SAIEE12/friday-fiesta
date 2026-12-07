from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from .config import settings
from .database import SessionLocal
from .models import FunFriday, Vote
from .notifier import notifier
from .services import (
    close_expired_polls,
    create_weekly_poll_if_needed,
    ensure_auto_fun_friday,
    get_last_friday_of_month,
    get_settings_dict,
    parse_hhmm,
)

IST = ZoneInfo(settings.TZ)
scheduler = BackgroundScheduler(timezone=IST)


def job_auto_create_poll():
    db = SessionLocal()
    try:
        create_weekly_poll_if_needed(db, created_by="auto")
    finally:
        db.close()


def job_close_expired_polls():
    db = SessionLocal()
    try:
        close_expired_polls(db)
    finally:
        db.close()


def job_fun_friday_monday_alert():
    db = SessionLocal()
    try:
        today = datetime.now(IST).date()
        friday = today + timedelta(days=(4 - today.weekday()) % 7)
        ensure_auto_fun_friday(db, friday)
        ff = db.query(FunFriday).filter(
            FunFriday.event_date == friday,
            FunFriday.is_cancelled == False,  # noqa: E712
        ).first()
        if ff and len(ff.conductors) < 2:
            notifier.notify(
                db,
                "fun_friday_alert",
                f"Pick conductors for Fun Friday on {friday.strftime('%d %b %Y')}!",
            )
    finally:
        db.close()


def start_scheduler():
    if scheduler.running:
        return

    db = SessionLocal()
    try:
        cfg = get_settings_dict(db)
        create_day = cfg.get("auto_create_day", "thursday").lower()[:3]
        create_t = parse_hhmm(cfg.get("auto_create_time", "09:00"))
    finally:
        db.close()

    scheduler.add_job(
        job_auto_create_poll,
        CronTrigger(day_of_week=create_day, hour=create_t.hour, minute=create_t.minute, timezone=IST),
        id="auto_create_poll",
        replace_existing=True,
    )
    scheduler.add_job(
        job_close_expired_polls,
        IntervalTrigger(minutes=1, timezone=IST),
        id="close_expired_polls",
        replace_existing=True,
    )
    scheduler.add_job(
        job_fun_friday_monday_alert,
        CronTrigger(day_of_week="mon", hour=9, minute=30, timezone=IST),
        id="fun_friday_monday_alert",
        replace_existing=True,
    )
    scheduler.start()


def stop_scheduler():
    if scheduler.running:
        scheduler.shutdown(wait=False)
