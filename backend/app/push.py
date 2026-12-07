import json
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from urllib.parse import urlparse

from pywebpush import WebPushException, webpush
from sqlalchemy.orm import Session

from .config import settings
from .models import Employee, NotificationLog, Poll, PushSubscription, Vote

logger = logging.getLogger("uvicorn")

ALLOWED_PUSH_HOSTS = (
    "fcm.googleapis.com",
    "updates.push.services.mozilla.com",
    "notify.windows.com",
)


def is_valid_push_endpoint(endpoint: str) -> bool:
    try:
        parsed = urlparse(endpoint)
        if parsed.scheme != "https" or not parsed.hostname:
            return False
        host = parsed.hostname.lower()
        if host in ALLOWED_PUSH_HOSTS:
            return True
        if host.endswith(".push.apple.com") or host.endswith(".notify.windows.com"):
            return True
        return False
    except Exception:
        return False


def is_push_configured() -> bool:
    return bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY)


def resolve_audience_subscriptions(db: Session, audience: str) -> list[PushSubscription]:
    subs = (
        db.query(PushSubscription)
        .filter(PushSubscription.is_active == True)  # noqa: E712
        .all()
    )
    if audience == "everyone":
        return subs

    poll = (
        db.query(Poll)
        .filter(Poll.status != "archived")
        .order_by(Poll.poll_date.desc(), Poll.id.desc())
        .first()
    )
    if not poll:
        return []

    votes = db.query(Vote).filter(Vote.poll_id == poll.id).all()
    vote_by_emp = {v.employee_id: v.choice for v in votes}

    matched: list[PushSubscription] = []
    for s in subs:
        if s.employee_id is None:
            continue
        choice = vote_by_emp.get(s.employee_id)
        if audience == "voted_veg" and choice == "veg":
            matched.append(s)
        elif audience == "voted_non_veg" and choice == "non_veg":
            matched.append(s)
        elif audience == "voted" and choice in ("veg", "non_veg"):
            matched.append(s)
        elif audience == "not_coming" and choice == "not_coming":
            matched.append(s)
        elif audience == "not_voted" and choice is None:
            matched.append(s)
    return matched


def _send_one(sub_info: dict, payload_json: str, ttl: int, urgency: str) -> tuple[int, bool, bool]:
    """Returns (sub_id, ok, permanent_gone)."""
    try:
        webpush(
            subscription_info={
                "endpoint": sub_info["endpoint"],
                "keys": {"p256dh": sub_info["p256dh"], "auth": sub_info["auth"]},
            },
            data=payload_json,
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": settings.VAPID_SUBJECT},
            ttl=ttl,
            headers={"Urgency": urgency},
        )
        return (sub_info["id"], True, False)
    except WebPushException as exc:
        status_code = getattr(getattr(exc, "response", None), "status_code", None)
        gone = status_code in (404, 410)
        return (sub_info["id"], False, gone)
    except Exception:
        return (sub_info["id"], False, False)


def send_to_audience(
    db: Session,
    kind: str,
    title: str,
    body: str,
    url: str = "/",
    audience: str = "everyone",
    ttl: int = 7200,
    tag: str | None = None,
    created_by: str = "admin",
    important: bool = False,
) -> NotificationLog:
    subs = resolve_audience_subscriptions(db, audience)
    sent_count = 0
    failed_count = 0

    log = NotificationLog(
        kind=kind,
        title=title,
        body=body,
        audience=audience,
        created_by=created_by,
        important=important,
        sent_count=0,
        failed_count=0,
    )
    db.add(log)
    db.commit()
    db.refresh(log)

    if is_push_configured() and subs:
        payload_json = json.dumps(
            {
                "id": log.id,
                "kind": kind,
                "title": title,
                "body": body,
                "important": important,
                "sentAt": log.created_at.isoformat(),
                "icon": "/icon-192.png",
                "badge": "/icon-192.png",
                "tag": tag or kind,
                "data": {"id": log.id, "url": url},
            }
        )
        urgency = "high" if kind == "snacks_ready" else "normal"
        sub_dicts = [
            {"id": s.id, "endpoint": s.endpoint, "p256dh": s.p256dh, "auth": s.auth}
            for s in subs
        ]
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(
                pool.map(lambda sd: _send_one(sd, payload_json, ttl, urgency), sub_dicts)
            )

        now_utc = datetime.now(timezone.utc)
        sub_map = {s.id: s for s in subs}
        for sub_id, ok, gone in results:
            sub = sub_map[sub_id]
            if ok:
                sent_count += 1
                sub.last_success_at = now_utc
                sub.failed_count = 0
            else:
                failed_count += 1
                if gone:
                    sub.is_active = False
                else:
                    sub.failed_count += 1
                    if sub.failed_count >= 5:
                        sub.is_active = False

    log.sent_count = sent_count
    log.failed_count = failed_count
    db.commit()
    db.refresh(log)
    return log
