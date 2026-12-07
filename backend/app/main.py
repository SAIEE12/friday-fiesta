import csv
import io
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import qrcode
from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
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
    GameScore,
    Notification,
    Poll,
    Setting,
    Vote,
)
from .notifier import Notifier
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
    Base.metadata.create_all(bind=engine)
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


def _compute_poll_counts(db: Session, poll: Poll) -> PollCounts:
    active_count = db.query(Employee).filter(Employee.is_active == True, Employee.role == "engineer").count()  # noqa: E712
    votes = db.query(Vote).filter(Vote.poll_id == poll.id).all()
    veg = sum(1 for v in votes if v.choice == "veg")
    non_veg = sum(1 for v in votes if v.choice == "non_veg")
    not_coming = sum(1 for v in votes if v.choice == "not_coming")
    not_voted = max(0, active_count - len(votes))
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


@app.get("/api/poll/current", response_model=PollPublicResponse | None)
def get_current_poll(db: Session = Depends(get_db)):
    close_expired_polls(db)
    poll = db.query(Poll).order_by(Poll.poll_date.desc(), Poll.id.desc()).first()
    if not poll:
        return None
    return PollPublicResponse(
        id=poll.id,
        poll_date=poll.poll_date,
        closes_at=poll.closes_at,
        status=poll.status,
        counts=_compute_poll_counts(db, poll),
    )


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
        .filter(FunFriday.event_date == today, FunFriday.is_cancelled == False)  # noqa: E712
        .first()
    )
    if not ff:
        return None
    return _ff_to_out(ff)


@app.get("/api/funfriday/history", response_model=list[FunFridayOut])
def get_fun_friday_history(db: Session = Depends(get_db)):
    rows = (
        db.query(FunFriday)
        .filter(FunFriday.is_cancelled == False)  # noqa: E712
        .order_by(FunFriday.event_date.desc())
        .limit(24)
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

    q = db.query(
        GameScore.employee_id,
        Employee.name,
        func.max(GameScore.score).label("best_score"),
    ).join(Employee, Employee.id == GameScore.employee_id)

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


@app.post("/api/game/score", response_model=GameScoreResult)
def submit_game_score(payload: GameScoreSubmit, db: Session = Depends(get_db)):
    emp = db.query(Employee).filter(Employee.id == payload.employee_id, Employee.is_active == True).first()  # noqa: E712
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    if payload.score > payload.catches * 5:
        raise HTTPException(status_code=400, detail="Invalid score for catch count")

    now_utc = datetime.now(timezone.utc)
    last_play = (
        db.query(GameScore)
        .filter(GameScore.employee_id == emp.id)
        .order_by(GameScore.played_at.desc())
        .first()
    )
    if last_play:
        played_at = last_play.played_at if last_play.played_at.tzinfo else last_play.played_at.replace(tzinfo=timezone.utc)
        if (now_utc - played_at).total_seconds() < 25:
            raise HTTPException(status_code=429, detail="Too many submissions. Wait 25 seconds.")

    week_start = get_week_start_ist()
    prev_best_row = (
        db.query(GameScore)
        .filter(GameScore.employee_id == emp.id, GameScore.week_start == week_start)
        .order_by(GameScore.score.desc())
        .first()
    )
    is_pb = prev_best_row is None or payload.score > prev_best_row.score

    db.add(GameScore(employee_id=emp.id, score=payload.score, played_at=now_utc, week_start=week_start))
    db.commit()

    board = _compute_leaderboard(db, "week", limit=100)
    rank = next((b.rank for b in board if b.employee_id == emp.id), None)

    return GameScoreResult(score=payload.score, is_personal_best=is_pb, rank=rank, week_start=week_start)


@app.get("/api/game/leaderboard", response_model=list[LeaderboardEntry])
def get_game_leaderboard(scope: str = "week", db: Session = Depends(get_db)):
    return _compute_leaderboard(db, "all" if scope == "all" else "week", limit=10)


@app.delete("/api/admin/game/leaderboard")
def admin_reset_leaderboard(db: Session = Depends(get_db), _: dict = Depends(require_admin)):
    db.query(GameScore).delete()
    db.commit()
    return {"ok": True}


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
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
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
    existing = db.query(Poll).filter(Poll.poll_date == poll_date).first()
    if existing:
        existing.status = "open"
        if payload.closes_at:
            existing.closes_at = payload.closes_at
        db.commit()
        db.refresh(existing)
        return PollPublicResponse(
            id=existing.id,
            poll_date=existing.poll_date,
            closes_at=existing.closes_at,
            status=existing.status,
            counts=_compute_poll_counts(db, existing),
        )

    cfg = get_settings_dict(db)
    close_t = parse_hhmm(cfg.get("poll_close_time", "13:00"))
    closes_at = payload.closes_at or datetime.combine(poll_date, close_t, tzinfo=IST).astimezone(timezone.utc)
    poll = Poll(poll_date=poll_date, closes_at=closes_at, status="open", created_by="admin")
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


@app.patch("/api/admin/poll/{poll_id}", response_model=PollPublicResponse)
def admin_update_poll(
    poll_id: int,
    payload: PollUpdateRequest,
    db: Session = Depends(get_db),
    _: dict = Depends(require_admin),
):
    poll = db.query(Poll).filter(Poll.id == poll_id).first()
    if not poll:
        raise HTTPException(status_code=404, detail="Poll not found")
    if payload.closes_at is not None:
        poll.closes_at = payload.closes_at
    if payload.status is not None:
        poll.status = payload.status
    db.commit()
    db.refresh(poll)
    return PollPublicResponse(
        id=poll.id,
        poll_date=poll.poll_date,
        closes_at=poll.closes_at,
        status=poll.status,
        counts=_compute_poll_counts(db, poll),
    )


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
    active_emps = db.query(Employee).filter(Employee.is_active == True, Employee.role == "engineer").order_by(Employee.name.asc()).all()  # noqa: E712
    non_voters = [e for e in active_emps if e.id not in voted_ids]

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
    ensure_auto_fun_friday(db)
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
