from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
from fastapi import Cookie, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from .config import settings
from .database import get_db
from .models import Setting

COOKIE_NAME = "fiesta_admin"
JWT_ALGORITHM = "HS256"
JWT_EXP_HOURS = 8
MAX_ATTEMPTS = 5
LOCKOUT_MINUTES = 5

# In-memory rate-limit store keyed by client IP
_failed_attempts: dict[str, dict] = {}


def hash_pin(pin: str) -> str:
    return bcrypt.hashpw(pin.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_pin(pin: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pin.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def get_or_init_pin_hash(db: Session) -> str:
    row = db.query(Setting).filter(Setting.key == "admin_pin_hash").first()
    if row and row.value:
        return row.value
    hashed = hash_pin(settings.ADMIN_PIN)
    if row:
        row.value = hashed
    else:
        db.add(Setting(key="admin_pin_hash", value=hashed))
    db.commit()
    return hashed


def check_lockout(client_ip: str) -> None:
    entry = _failed_attempts.get(client_ip)
    if not entry:
        return
    locked_until = entry.get("locked_until")
    if locked_until and datetime.now(timezone.utc) < locked_until:
        remaining = int((locked_until - datetime.now(timezone.utc)).total_seconds())
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many wrong PIN attempts. Try again in {remaining}s.",
        )
    if locked_until and datetime.now(timezone.utc) >= locked_until:
        _failed_attempts.pop(client_ip, None)


def record_failed_attempt(client_ip: str) -> int:
    entry = _failed_attempts.setdefault(client_ip, {"count": 0, "locked_until": None})
    entry["count"] += 1
    if entry["count"] >= MAX_ATTEMPTS:
        entry["locked_until"] = datetime.now(timezone.utc) + timedelta(minutes=LOCKOUT_MINUTES)
        return 0
    return MAX_ATTEMPTS - entry["count"]


def clear_failed_attempts(client_ip: str) -> None:
    _failed_attempts.pop(client_ip, None)


def create_admin_token() -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": "admin",
        "iat": now,
        "exp": now + timedelta(hours=JWT_EXP_HOURS),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=JWT_ALGORITHM)


def verify_admin_token(token: str) -> dict:
    try:
        return jwt.decode(token, settings.JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session")


def require_admin(
    request: Request,
    fiesta_admin: str | None = Cookie(default=None),
) -> dict:
    token = fiesta_admin
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Admin authentication required")
    return verify_admin_token(token)
