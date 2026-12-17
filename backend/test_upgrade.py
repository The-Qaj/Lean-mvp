"""Login compatibility is limited to the embedded pre-upgrade roster."""
from uuid import uuid4
from fastapi.testclient import TestClient

from .auth import hasher
from .db import connection
from .main import app
from .test_api import api


def test_local_account_upgrade(api, monkeypatch):
    email = uuid4().hex + "@example.com"
    password = uuid4().hex
    credentials = {"email": email, "password": password}
    with connection() as db:
        uid = db.execute("""INSERT INTO users(email,password_hash,name,search_name)
                         VALUES (%s,%s,'Local','local') RETURNING id""",
                         (email, hasher.hash(password))).fetchone()["id"]

    monkeypatch.setenv("LEAN_LEGACY_LOCAL", "1")
    api = TestClient(app, client=("127.0.0.1", 1234))

    def login():
        return api.post("/v2/auth/login", json=credentials)

    monkeypatch.delenv("LEAN_INVITES")
    monkeypatch.delenv("SMTP_HOST")
    assert login().status_code == 401
    monkeypatch.setattr(app.state, "previous_accounts", frozenset([(uid+1, email)]), raising=False)
    assert login().status_code == 401
    app.state.previous_accounts = frozenset([(uid, email)])
    assert api.post("/v2/auth/login", json=dict(credentials, password=uuid4().hex)).status_code == 401
    session = login().json()
    assert session["user"]["id"] == uid
    old = {"Authorization": "Bearer " + session["token"]}
    with connection() as db:
        assert not db.execute("SELECT verified FROM users WHERE id=%s", (uid,)).fetchone()["verified"]
        db.execute("UPDATE sessions SET expires_at=now()+interval '1 hour' WHERE user_id=%s", (uid,))
    updated = api.post("/v2/auth/rotate", headers=old).json()
    assert api.get("/v2/me", headers=old).status_code == 401
    new = {"Authorization": "Bearer " + updated["token"]}
    assert api.get("/v2/me", headers=new).status_code == 200
    with connection() as db:
        assert db.execute("""SELECT expires_at <= now()+interval '1 hour' AS bounded
                          FROM sessions WHERE user_id=%s""", (uid,)).fetchone()["bounded"]
    monkeypatch.setenv("LEAN_INVITES", email)
    assert login().status_code == 401
    assert api.get("/v2/me", headers=new).status_code == 401
    monkeypatch.delenv("LEAN_INVITES")
    monkeypatch.setenv("SMTP_HOST", "test.example.com")
    assert login().status_code == 401
    monkeypatch.delenv("SMTP_HOST")
    app.state.previous_accounts = frozenset()
    assert api.get("/v2/me", headers=new).status_code == 401
