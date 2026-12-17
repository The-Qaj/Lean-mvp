"""Run only as the database owner after migrations."""
from .db import connection

GRANTS = """
REVOKE CREATE ON SCHEMA public FROM PUBLIC, lean_api;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM lean_api;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM lean_api;
GRANT USAGE ON SCHEMA public TO lean_api;
GRANT SELECT, INSERT, UPDATE ON users TO lean_api;
GRANT SELECT, INSERT ON posts, comments TO lean_api;
GRANT SELECT, INSERT, DELETE ON likes, sessions TO lean_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON friends, challenges, rate_limits TO lean_api;
GRANT USAGE ON SEQUENCE users_id_seq, posts_id_seq, comments_id_seq TO lean_api;
"""


def grant_runtime():
    with connection() as db:
        db.execute(GRANTS)


if __name__ == "__main__":
    grant_runtime()
