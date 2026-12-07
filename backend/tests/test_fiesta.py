from datetime import date, datetime, timedelta, timezone
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.auth import _failed_attempts
from app.database import Base, get_db
from app.main import app
from app.models import Employee, FunFriday, FunFridayConductor, GameScore, Poll
from app.services import get_last_friday_of_month, get_week_start_ist, random_pick_conductors

SQLALCHEMY_TEST_URL = "sqlite:///./test_fiesta.db"
test_engine = create_engine(SQLALCHEMY_TEST_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(autouse=True)
def setup_db():
    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    _failed_attempts.clear()
    yield
    Base.metadata.drop_all(bind=test_engine)


client = TestClient(app)


def test_last_friday_of_month():
    assert get_last_friday_of_month(2026, 12) == date(2026, 12, 25)
    assert get_last_friday_of_month(2026, 11) == date(2026, 11, 27)
    assert get_last_friday_of_month(2026, 2) == date(2026, 2, 27)


def test_vote_change_and_closed_poll_rejection():
    db = TestingSessionLocal()
    emp = Employee(name="Test Engineer", role="engineer", is_active=True)
    db.add(emp)
    poll = Poll(
        poll_date=date(2026, 12, 11),
        closes_at=datetime.now(timezone.utc) + timedelta(hours=3),
        status="open",
        created_by="admin",
    )
    db.add(poll)
    db.commit()
    emp_id = emp.id
    poll_id = poll.id
    db.close()

    # Cast initial vote
    res = client.post("/api/vote", json={"employee_id": emp_id, "choice": "veg"})
    assert res.status_code == 200
    assert res.json()["counts"]["veg"] == 1

    # Change vote before close
    res = client.post("/api/vote", json={"employee_id": emp_id, "choice": "non_veg"})
    assert res.status_code == 200
    assert res.json()["counts"]["veg"] == 0
    assert res.json()["counts"]["non_veg"] == 1

    # Close poll and verify rejection
    db = TestingSessionLocal()
    p = db.query(Poll).filter(Poll.id == poll_id).first()
    p.status = "closed"
    db.commit()
    db.close()

    res = client.post("/api/vote", json={"employee_id": emp_id, "choice": "veg"})
    assert res.status_code == 400


def test_random_pick_avoids_recent_conductors():
    db = TestingSessionLocal()
    emps = [Employee(name=f"Eng {i}", role="engineer", is_active=True) for i in range(6)]
    db.add_all(emps)
    db.commit()

    # Past Fun Friday with Eng 0 and Eng 1
    past_ff = FunFriday(event_date=date(2026, 11, 27), is_auto=True, start_time="16:00")
    db.add(past_ff)
    db.flush()
    db.add(FunFridayConductor(fun_friday_id=past_ff.id, employee_id=emps[0].id))
    db.add(FunFridayConductor(fun_friday_id=past_ff.id, employee_id=emps[1].id))

    current_ff = FunFriday(event_date=date(2026, 12, 25), is_auto=True, start_time="16:00")
    db.add(current_ff)
    db.commit()

    picked = random_pick_conductors(db, current_ff.id, no_repeat_n=3)
    picked_ids = {p.id for p in picked}
    assert len(picked) == 2
    assert emps[0].id not in picked_ids
    assert emps[1].id not in picked_ids
    db.close()


def test_admin_auth_and_lockout():
    # Unauthenticated access rejected
    res = client.get("/api/admin/employees")
    assert res.status_code == 401

    # 5 wrong attempts trigger lockout
    for i in range(4):
        res = client.post("/api/admin/login", json={"pin": "0000"})
        assert res.status_code == 401

    res = client.post("/api/admin/login", json={"pin": "0000"})
    assert res.status_code == 429

    # Even right PIN is blocked during lockout
    res = client.post("/api/admin/login", json={"pin": "1234"})
    assert res.status_code == 429

    # Clear lockout and login with default PIN 1234
    _failed_attempts.clear()
    res = client.post("/api/admin/login", json={"pin": "1234"})
    assert res.status_code == 200
    assert "fiesta_admin" in res.cookies

    res = client.get("/api/admin/employees")
    assert res.status_code == 200


def test_week_start_monday_boundary():
    # Sunday 2026-12-06 -> Monday 2026-11-30
    assert get_week_start_ist(date(2026, 12, 6)) == date(2026, 11, 30)
    # Monday 2026-12-07 -> Monday 2026-12-07
    assert get_week_start_ist(date(2026, 12, 7)) == date(2026, 12, 7)


def test_game_score_validation_and_personal_best():
    db = TestingSessionLocal()
    emp = Employee(name="Gamer Eng", role="engineer", is_active=True)
    db.add(emp)
    db.commit()
    emp_id = emp.id
    db.close()

    # Reject impossible score for catches
    res = client.post(
        "/api/game/score",
        json={"employee_id": emp_id, "score": 50, "duration_sec": 30, "catches": 2},
    )
    assert res.status_code == 400

    # Valid first submission -> personal best = True
    res = client.post(
        "/api/game/score",
        json={"employee_id": emp_id, "score": 12, "duration_sec": 30, "catches": 10},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["is_personal_best"] is True
    assert data["rank"] == 1

    # Rate-limit: immediate second submission rejected with 429
    res = client.post(
        "/api/game/score",
        json={"employee_id": emp_id, "score": 15, "duration_sec": 30, "catches": 12},
    )
    assert res.status_code == 429
