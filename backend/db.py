import os
from pathlib import Path
from psycopg import connect
from psycopg.rows import dict_row


def connection():
    db = connect(os.environ["DATABASE_URL"], row_factory=dict_row, connect_timeout=5)
    db.execute("SET TIME ZONE 'UTC'")
    db.execute("SET statement_timeout = 15000")
    db.execute("SET lock_timeout = 5000")
    return db


def migrate():
    with connection() as db:
        db.execute("SELECT pg_advisory_xact_lock(284106)")
        db.execute("CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)")
        for path in sorted(Path(__file__).with_name("migrations").glob("*.sql")):
            if not db.execute("SELECT 1 FROM migrations WHERE name=%s", (path.name,)).fetchone():
                db.execute(path.read_text(encoding="utf-8"))
                db.execute("INSERT INTO migrations VALUES (%s)", (path.name,))
                print(f"Applied {path.name}")


if __name__ == "__main__":
    migrate()
