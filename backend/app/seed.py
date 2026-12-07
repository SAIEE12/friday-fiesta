import argparse
from datetime import datetime, timezone

from .database import Base, SessionLocal, engine
from .models import Employee, Poll, Vote
from .services import create_weekly_poll_if_needed, ensure_auto_fun_friday

SAMPLE_ENGINEERS = [
    ("Aarav Sharma", "veg", "+919876543210"),
    ("Bhavna Iyer", "non_veg", "+919876543211"),
    ("Chirag Patel", "veg", "+919876543212"),
    ("Divya Nair", "non_veg", "+919876543213"),
    ("Eshan Verma", "veg", "+919876543214"),
    ("Farah Khan", "non_veg", "+919876543215"),
    ("Gaurav Mehta", "veg", "+919876543216"),
    ("Harini Rao", "non_veg", "+919876543217"),
    ("Ishaan Kulkarni", "veg", "+919876543218"),
    ("Jhanvi Desai", "non_veg", "+919876543219"),
]


def seed(with_demo_votes: bool = False):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(Employee).count() == 0:
            for name, diet, phone in SAMPLE_ENGINEERS:
                db.add(Employee(name=name, role="engineer", default_diet=diet, phone=phone, is_active=True))
            db.commit()

        if with_demo_votes:
            poll = create_weekly_poll_if_needed(db, created_by="auto")
            if db.query(Vote).filter(Vote.poll_id == poll.id).count() == 0:
                emps = db.query(Employee).order_by(Employee.id.asc()).all()
                choices = ["veg", "non_veg", "veg", "non_veg", "veg", "not_coming", "non_veg"]
                for emp, ch in zip(emps[: len(choices)], choices):
                    db.add(Vote(poll_id=poll.id, employee_id=emp.id, choice=ch, updated_at=datetime.now(timezone.utc)))
                db.commit()

        ensure_auto_fun_friday(db)
        print("Seeded Fiesta database successfully.")
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--with-demo-votes", action="store_true", help="Insert demo votes")
    args = parser.parse_args()
    seed(with_demo_votes=args.with_demo_votes)
