"""Regression coverage for the protections in SECURITY.md."""
import io
import os
from uuid import uuid4
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from . import auth, security
from .db import connection
from .main import app
from .test_api import Mailbox, api, code_for, register


def test_closed_registration(api):
    outsider = f"{uuid4().hex}@example.com"
    data, headers, uid = register(api)
    for addr in (outsider, data["email"]):
        result = api.post("/v2/auth/code", json={"email": addr, "purpose": "register"})
        assert result.status_code == 202 and not result.content
        assert addr not in Mailbox.codes
        assert api.post("/v2/auth/register", json=dict(data, email=addr, code="00000000")).status_code == 400
    with patch.dict(os.environ, LEAN_INVITES=""):
        assert api.get("/v2/posts", headers=headers).status_code == 401
    with connection() as db:
        db.execute("UPDATE users SET verified=false WHERE id=%s", (uid,))
    assert api.get("/v2/me", headers=headers).status_code == 401
    with patch.dict(os.environ, SMTP_HOST=""):
        assert api.post("/v2/auth/code", json={"email": outsider, "purpose": "register"}).status_code == 503


def test_password_cycle(api):
    user, first, uid = register(api)
    user.pop("name")
    email = user["email"]
    login = api.post("/v2/auth/login", json=user).json()
    second = {"Authorization": "Bearer " + login["token"]}
    code = code_for(api, email, "reset")
    new = uuid4().hex
    payload = dict(email=email, password=new, code=code)
    assert api.post("/v2/auth/register", json=dict(payload, name="x")).status_code == 400
    result = api.post("/v2/auth/reset", json=payload)
    assert result.status_code == 200
    assert api.post("/v2/auth/reset", json=payload).status_code == 400
    for headers in (first, second):
        assert api.get("/v2/me", headers=headers).status_code == 401
    assert api.post("/v2/auth/login", json=user).status_code == 401
    third = {"Authorization": "Bearer " + result.json()["token"]}
    change = dict(current_password=uuid4().hex, password=uuid4().hex)
    assert api.post("/v2/auth/password", headers=third, json=change).status_code == 400
    assert api.post("/v2/auth/password", headers=third, json=dict(change, current_password=new)).status_code == 204
    assert api.get("/v2/me", headers=third).status_code == 401
    sessions = []
    for _ in range(2):
        session = api.post("/v2/auth/login", json=dict(user, password=change["password"])).json()
        sessions.append({"Authorization": "Bearer " + session["token"]})
    assert api.delete("/v2/auth/sessions", headers=sessions[0]).status_code == 204
    assert all(api.get("/v2/me", headers=h).status_code == 401 for h in sessions)
    payload["code"] = code_for(api, email, "reset")
    with connection() as db:
        db.execute("UPDATE challenges SET expires_at=now() WHERE email=%s", (email,))
    assert api.post("/v2/auth/reset", json=payload).status_code == 400


def test_request_budget(api):
    assert api.post("/v2/posts", content=b"x" * 6000001).status_code == 413
    assert api.post("/v2/auth/login", content=iter([b"x"*17000]*2)).status_code == 413
    res = api.get("/health")
    assert res.headers["x-content-type-options"] == "nosniff"
    assert "no-store" in res.headers["cache-control"]
    assert "frame-ancestors 'none'" in res.headers["content-security-policy"]
    with patch.object(auth.db_slots, "acquire", return_value=False):
        assert api.get("/health").status_code == 503
    assert api.get("/health").status_code == 200


def test_shared_account_limits(api):
    data = {"email": f"{uuid4().hex}@example.com", "password": uuid4().hex}
    with patch.object(security.audit, "warning") as log:
        for _ in range(8):
            assert api.post("/v2/auth/login", json=data).status_code == 401
        with TestClient(app, client=("192.0.2.1", 10000)) as other:
            assert other.post("/v2/auth/login", json=data).status_code == 429
        assert "login_failed" in str(log.call_args_list)
        assert "rate_denied" in str(log.call_args_list)
        assert all(v not in str(log.call_args_list) for v in data.values())


def test_pages_and_quotas(api):
    _, headers, uid = register(api)
    for _ in range(2):
        register(api, "Batch")
    first = api.get("/v2/people?q=Batch&limit=1", headers=headers).json()
    second = api.get("/v2/people?q=Batch&after=" + str(first[0]["id"]), headers=headers).json()
    assert len(first) == len(second) == 1 and second[0]["id"] > first[0]["id"]
    assert api.get("/v2/people?limit=51", headers=headers).status_code == 422
    claim = {"text": "Hello", "request_id": str(uuid4())}
    post = api.post("/v2/posts", headers=headers, data=claim).json()
    route = f"/v2/posts/{post['id']}/comments"
    for _ in range(2):
        assert api.post(route, headers=headers, json=dict(claim, request_id=str(uuid4()))).status_code == 200
    first = api.get(route + "?limit=1", headers=headers).json()
    second = api.get(route + "?after=" + str(first[0]["id"]), headers=headers).json()
    assert len(first) == len(second) == 1 and second[0]["id"] > first[0]["id"]
    with connection() as db:
        db.execute("""INSERT INTO posts(author_id,body,request_id)
                      SELECT %s,'test',gen_random_uuid() FROM generate_series(1,999)""", (uid,))
        db.execute("""INSERT INTO comments(post_id,author_id,body,request_id)
                      SELECT %s,%s,'test',gen_random_uuid() FROM generate_series(1,4998)""", (post["id"], uid))
    assert api.post("/v2/posts", headers=headers, data=claim).json() == dict(post, comments=5000)
    assert api.post("/v2/posts", headers=headers, data=dict(claim, request_id=str(uuid4()))).status_code == 429
    assert api.post(route, headers=headers, json=claim).status_code == 429
    buf = io.BytesIO()
    Image.new("RGB", (4, 4)).save(buf, "PNG")
    for i in range(6):
        result = api.put("/v2/me/avatar", headers=headers, files={"photo": ("a.png", buf.getvalue(), "image/png")})
        assert result.status_code == (200 if i < 5 else 429)


def test_rotation_and_expiry(api):
    _, h, uid = register(api)
    with connection() as db:
        deadline = db.execute("SELECT expires_at FROM sessions WHERE user_id=%s", (uid,)).fetchone()
    fresh = api.post("/v2/auth/rotate", headers=h)
    assert fresh.status_code == 200
    assert api.get("/v2/me", headers=h).status_code == 401
    renewed = {"Authorization": "Bearer " + fresh.json()["token"]}
    assert api.get("/v2/me", headers=renewed).status_code == 200
    with connection() as db:
        assert db.execute("SELECT expires_at FROM sessions WHERE user_id=%s", (uid,)).fetchone() == deadline
        db.execute("UPDATE sessions SET expires_at=now() WHERE user_id=%s", (uid,))
    assert api.post("/v2/auth/rotate", headers=renewed).status_code == 401


def test_proxy_identity(api):
    from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware
    host = "172.29.254.2"
    wrapped = ProxyHeadersMiddleware(app, trusted_hosts=host)
    from hashlib import sha256

    def hits(ip):
        with connection() as db:
            bucket = sha256(f"auth_ip:{ip}".encode()).hexdigest()
            row = db.execute("SELECT hits FROM rate_limits WHERE bucket=%s", (bucket,)).fetchone()
            return row["hits"] if row else 0

    for proxy, addr in [(host, "192.0.2.14"), ("192.0.2.13", "192.0.2.15")]:
        with TestClient(wrapped, client=(proxy, 1234)) as client:
            client.post("/v2/auth/login", headers={"X-Forwarded-For": addr}, json={})
        assert hits(addr) == int(proxy == host)
        assert hits(proxy) == int(proxy != host)


def test_code_attempt_limit(api):
    email = f"{uuid4().hex}@example.com"
    os.environ["LEAN_INVITES"] += "," + email
    code = code_for(api, email, "register")
    data = dict(email=email, password=uuid4().hex, name="New", code=str((int(code)+1)%100000000).zfill(8))
    for _ in range(6):
        assert api.post("/v2/auth/register", json=data).status_code == 400
    assert api.post("/v2/auth/register", json=dict(data, code=code)).status_code == 429


def test_local_upgrade_requires_opt_in(api, monkeypatch):
    data, h, uid = register(api)
    with connection() as db:
        db.execute("UPDATE users SET verified=false WHERE id=%s", (uid,))
        original = db.execute("SELECT expires_at FROM sessions WHERE user_id=%s", (uid,)).fetchone()
    monkeypatch.setattr(app.state, "previous_accounts", {(uid, data["email"])}, raising=False)
    monkeypatch.delenv("LEAN_INVITES")
    monkeypatch.delenv("SMTP_HOST")
    monkeypatch.delenv("LEAN_LEGACY_LOCAL", raising=False)
    with TestClient(app, client=("127.0.0.1", 2000)) as local:
        assert local.get("/v2/me", headers=h).status_code == 401
        monkeypatch.setenv("LEAN_LEGACY_LOCAL", "1")
        assert api.get("/v2/me", headers=h).status_code == 401
        assert local.post("/v2/auth/rotate", headers=h).status_code == 200
        with connection() as db:
            assert db.execute("SELECT expires_at FROM sessions WHERE user_id=%s", (uid,)).fetchone() == original
        monkeypatch.setenv("LEAN_INVITES","")
        data.pop("name")
        assert local.post("/v2/auth/login", json=data).status_code == 401
