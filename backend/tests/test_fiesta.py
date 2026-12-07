from datetime import date, datetime, timedelta, timezone
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.auth import _failed_attempts
from app.database import Base, get_db
from app.main import app
from app.models import Employee, FunFriday, FunFridayConductor, GameScore, Poll
from app.services import (
    format_names_list,
    format_poll_date_phrase,
    get_last_friday_of_month,
    get_message_link,
    get_week_start_ist,
    random_pick_conductors,
    render_whatsapp_template,
)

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


def test_new_poll_starts_at_zero_and_conflict_start_fresh():
    db = TestingSessionLocal()
    e1 = Employee(name="Eng A", role="engineer", default_diet="veg", is_active=True)
    e2 = Employee(name="Eng B", role="engineer", default_diet="non_veg", is_active=True)
    db.add_all([e1, e2])
    db.commit()
    e1_id, e2_id = e1.id, e2.id
    db.close()

    # Default diet must not create votes
    res = client.post("/api/admin/login", json={"pin": "1234"})
    assert res.status_code == 200

    res = client.post("/api/admin/poll", json={"poll_date": "2026-12-11"})
    assert res.status_code == 201
    poll_a = res.json()
    assert poll_a["counts"]["veg"] == 0

    # Vote in Poll A
    client.post("/api/vote", json={"employee_id": e1_id, "choice": "veg"})
    client.post("/api/vote", json={"employee_id": e2_id, "choice": "non_veg"})

    # Conflict on same date -> 409
    res = client.post("/api/admin/poll", json={"poll_date": "2026-12-11"})
    assert res.status_code == 409

    # Start fresh -> archives Poll A, creates Poll B with 0 votes
    res = client.post(f"/api/admin/poll/{poll_a['id']}/start-fresh", json={"poll_date": "2026-12-11"})
    assert res.status_code == 201
    poll_b = res.json()
    assert poll_b["id"] != poll_a["id"]
    assert poll_b["counts"]["veg"] == 0
    assert poll_b["counts"]["non_veg"] == 0

    # My vote in Poll B is None
    mv = client.get(f"/api/poll/{poll_b['id']}/my-vote?employee_id={e1_id}").json()
    assert mv["choice"] is None


def test_whatsapp_template_rendering():
    names = format_names_list(["ANIL KUMAR", "sai manish", "a", "b", "c", "d", "e", "f", "g", "h"])
    assert names.startswith("Anil Kumar, Sai Manish")
    assert "and 2 more" in names

    tpl = "Fun Friday!\nActivity: {activity}\nHosts: {host1} and {host2}"
    out = render_whatsapp_template(tpl, {"activity": "Quiz", "host1": "", "host2": ""})
    assert "Activity: Quiz" in out
    assert "Hosts:" not in out

    # Today vs weekday wording
    assert format_poll_date_phrase(date(2026, 12, 11), today_ist=date(2026, 12, 11)) == "today"
    assert format_poll_date_phrase(date(2026, 12, 11), today_ist=date(2026, 12, 7)) == "on *Fri, 11 Dec*"

    # Link on its own line
    poll_tpl = "*Friday Fiesta* 🍽️\nVote before *{close_time}* {when}.\n\nVote here:\n{link}"
    rendered = render_whatsapp_template(poll_tpl, {"close_time": "1:00 PM", "when": "on *Fri, 11 Dec*", "link": "http://fiesta.company.local"})
    assert "\n\nVote here:\nhttp://fiesta.company.local" in rendered


def test_game_settings_validation_and_reset_champion():
    client.post("/api/admin/login", json={"pin": "1234"})
    res = client.put("/api/admin/game/settings", json={"round_seconds": 10})
    assert res.status_code == 400

    res = client.put("/api/admin/game/settings", json={"round_seconds": 45, "enable_snack_catch": "false"})
    assert res.status_code == 200

    db = TestingSessionLocal()
    emp = Employee(name="Champ", role="engineer", is_active=True)
    db.add(emp)
    db.commit()
    emp_id = emp.id
    db.close()

    # Disabled game rejects score
    res = client.post("/api/game/score", json={"employee_id": emp_id, "score": 10, "duration_sec": 30, "catches": 10})
    assert res.status_code == 403

    # Re-enable, submit score, then reset -> saves champion
    client.put("/api/admin/game/settings", json={"enable_snack_catch": "true"})
    res = client.post("/api/game/score", json={"employee_id": emp_id, "score": 15, "duration_sec": 30, "catches": 15})
    assert res.status_code == 200

    res = client.post("/api/admin/game/reset")
    assert res.status_code == 200
    champs = client.get("/api/admin/game/champions").json()
    assert len(champs) == 1
    assert champs[0]["score"] == 15


def test_og_tags_and_preview_image():
    res = client.get("/api/og")
    assert res.status_code == 200
    assert 'property="og:title"' in res.text
    assert 'property="og:image"' in res.text
    assert 'name="twitter:card"' in res.text

    img_res = client.get("/api/og-image.png")
    assert img_res.status_code == 200
    assert img_res.headers["content-type"] == "image/png"
    assert len(img_res.content) < 300 * 1024


def test_message_link_text_placeholder_and_validation():
    link = get_message_link({"message_link_text": "https://fiesta.yourcompany.com", "public_app_url": "http://192.168.1.5:5173"})
    assert link == "https://fiesta.yourcompany.com"
    assert "192.168.1.5" not in link
    assert ":5173" not in link
    assert get_message_link({"message_link_text": "", "public_app_url": "http://192.168.1.5:5173"}) == "http://192.168.1.5:5173"

    client.post("/api/admin/login", json={"pin": "1234"})
    res = client.put("/api/admin/settings", json={"message_link_text": "bad link with spaces"})
    assert res.status_code == 400

    qr_res = client.get("/api/admin/qr")
    assert qr_res.status_code == 200
    assert qr_res.headers["content-type"] == "image/png"


def test_fun_friday_next_vs_past_history():
    from datetime import timedelta
    from zoneinfo import ZoneInfo

    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    db = TestingSessionLocal()
    past_ff = FunFriday(
        event_date=today - timedelta(days=7),
        is_auto=False,
        is_cancelled=False,
        announced=True,
        activity_name="Past Quiz",
        start_time="16:00",
    )
    future_ff = FunFriday(
        event_date=today + timedelta(days=14),
        is_auto=False,
        is_cancelled=False,
        announced=True,
        activity_name="Future Games",
        start_time="16:00",
    )
    cancelled_ff = FunFriday(
        event_date=today - timedelta(days=14),
        is_auto=False,
        is_cancelled=True,
        announced=True,
        activity_name="Cancelled",
        start_time="16:00",
    )
    db.add_all([past_ff, future_ff, cancelled_ff])
    db.commit()
    db.close()

    nxt = client.get("/api/funfriday/current").json()
    assert nxt is not None
    assert nxt["event_date"] >= today.isoformat()

    hist = client.get("/api/funfriday/history").json()
    dates = [h["event_date"] for h in hist]
    assert (today - timedelta(days=7)).isoformat() in dates
    assert (today + timedelta(days=14)).isoformat() not in dates
    assert (today - timedelta(days=14)).isoformat() not in dates


def test_push_subscribe_validation_and_latest_announcement():
    # Reject invalid/untrusted push endpoint
    res = client.post(
        "/api/push/subscribe",
        json={
            "endpoint": "https://evil.example.com/push",
            "keys": {"p256dh": "k", "auth": "a"},
        },
    )
    assert res.status_code == 400

    # Accept valid FCM endpoint
    res = client.post(
        "/api/push/subscribe",
        json={
            "endpoint": "https://fcm.googleapis.com/fcm/send/abc123",
            "keys": {"p256dh": "k", "auth": "a"},
        },
    )
    assert res.status_code == 200

    # Admin send snacks_ready + 60s duplicate rate limit
    client.post("/api/admin/login", json={"pin": "1234"})
    res = client.post("/api/admin/notify", json={"kind": "snacks_ready", "audience": "everyone"})
    assert res.status_code == 200

    res2 = client.post("/api/admin/notify", json={"kind": "snacks_ready", "audience": "everyone"})
    assert res2.status_code == 429

    # Latest announcement returns it within 2 hours
    latest = client.get("/api/announcements/latest").json()
    assert latest is not None
    assert latest["title"] == "Snacks are ready"
