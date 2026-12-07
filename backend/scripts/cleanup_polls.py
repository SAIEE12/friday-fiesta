"""One-off safe cleanup script for duplicate polls or orphaned votes."""
import argparse
import shutil
from pathlib import Path

from app.config import settings
from app.database import SessionLocal
from app.models import Poll, Vote


def main(apply: bool):
    db = SessionLocal()
    try:
        polls = db.query(Poll).order_by(Poll.poll_date.asc(), Poll.id.asc()).all()
        seen_dates: dict = {}
        to_archive: list[Poll] = []
        for p in polls:
            if p.status == "archived":
                continue
            if p.poll_date in seen_dates:
                to_archive.append(seen_dates[p.poll_date])
                seen_dates[p.poll_date] = p
            else:
                seen_dates[p.poll_date] = p

        orphan_votes = db.query(Vote).filter(~Vote.poll_id.in_([p.id for p in polls])).all()

        print(f"Found {len(to_archive)} duplicate-date polls to archive.")
        for p in to_archive:
            print(f"  - Poll id={p.id}, date={p.poll_date}, status={p.status}")
        print(f"Found {len(orphan_votes)} orphaned votes.")

        if not apply:
            print("Dry run only. Pass --apply to execute changes.")
            return

        if settings.DATABASE_URL.startswith("sqlite:///"):
            db_file = Path(settings.DATABASE_URL.replace("sqlite:///", "", 1))
            if db_file.exists():
                backup = db_file.with_suffix(".db.bak")
                shutil.copy2(db_file, backup)
                print(f"Backed up DB to {backup}")

        for p in to_archive:
            p.status = "archived"
        for v in orphan_votes:
            db.delete(v)
        db.commit()
        print("Cleanup applied.")
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="Apply cleanup changes")
    args = parser.parse_args()
    main(apply=args.apply)
