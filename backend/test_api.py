import io
import json
import os
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from psycopg.conninfo import make_conninfo

from . import auth, security
from secrets import token_hex
from cryptography.exceptions import InvalidTag
from .backup import backup, restore
from .db import connection, migrate
from .main import app


@pytest.fixture(scope="module")
def api():
    # Keep test records and the migration ledger in a private, disposable schema.
    patch = pytest.MonkeyPatch()
    patch.setenv("LEAN_CODE_KEY", token_hex(32))
    patch.setenv("LEAN_BACKUP_KEY", token_hex(32))
    patch.setenv("LEAN_INVITES", "")
    patch.setenv("SMTP_PORT", "465")
    for field in ("HOST", "USER", "FROM", "PASSWORD"):
        patch.setenv("SMTP_" + field, "test@example.com")
    patch.setattr(security.smtplib, "SMTP_SSL", Mailbox)
    original = os.environ["DATABASE_URL"]
    schema = "test_" + uuid4().hex
    with connection() as db:
        db.execute(f"CREATE SCHEMA {schema}")
    os.environ["DATABASE_URL"] = make_conninfo(original, options=f"-c search_path={schema}")
    try:
        migrate()
        migrate()
        with TestClient(app) as client:
            yield client
    finally:
        patch.undo()
        os.environ["DATABASE_URL"] = original
        with connection() as db:
            db.execute(f"DROP SCHEMA {schema} CASCADE")


class Mailbox:
    codes = {}

    def __init__(self, host, port, context, timeout):
        assert context.check_hostname and port == 465

    def login(self, user, password):
        pass

    def send_message(self, message):
        self.codes[str(message["To"])] = message.get_content().split()[3].strip(".")

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass


def code_for(api, email, purpose):
    assert api.post("/v2/auth/code", json={"email": email, "purpose": purpose}).status_code == 202
    return Mailbox.codes.pop(email)


def register(api, name="Мира"):
    data = {"name": name, "email": f"{uuid4().hex}@example.com", "password": uuid4().hex}
    os.environ["LEAN_INVITES"] += "," + data["email"]
    code = code_for(api, data["email"], "register")
    result = api.post("/v2/auth/register", json=dict(data, code=code))
    assert result.status_code == 201, result.text
    return data, {"Authorization": "Bearer " + result.json()["token"]}, result.json()["user"]["id"]


def test_documentation(api):
    assert api.get("/health").json() == {"status": "ok"}
    assert api.get("/docs").status_code == 404
    assert api.get("/openapi.json").status_code == 404
    assert app.openapi() == json.loads(
        Path(__file__).with_name("openapi.json").read_text(encoding="utf-8"))
    for route in ["/me", "/people", "/posts", "/posts/1/photo", "/posts/1/comments"]:
        assert api.get("/v2" + route).status_code == 401


def test_session(api):
    data, h, uid = register(api)
    assert api.post("/v2/auth/register", json=dict(data, code="00000000")).status_code == 400
    credentials = {"email": data["email"].upper(), "password": data["password"]}
    assert api.post("/v2/auth/login", json={**credentials, "password": "x"*14}).status_code == 401
    assert api.delete("/v2/auth/session", headers=h).status_code == 204
    assert api.get("/v2/me", headers=h).status_code == 401
    login = api.post("/v2/auth/login", json=credentials).json()
    h = {"Authorization": "Bearer " + login["token"]}
    with connection() as db:
        db.execute("UPDATE sessions SET expires_at=now()+interval '1 hour' WHERE user_id=%s", (uid,))
    assert api.get("/v2/me", headers=h).json() == login["user"]
    with connection() as db:
        assert db.execute("""SELECT expires_at <= now()+interval '1 hour' AS renewed
                          FROM sessions WHERE user_id=%s""", (uid,)).fetchone()["renewed"]
    with connection() as db:
        assert db.execute("SELECT password_hash FROM users WHERE id=%s", (uid,)).fetchone()["password_hash"].startswith("$argon2id$")
        db.execute("UPDATE sessions SET expires_at=now() WHERE user_id=%s", (uid,))
    assert api.get("/v2/me", headers=h).status_code == 401


def test_people(api):
    _, a, aid = register(api)
    _, b, bid = register(api, "Борис")
    profile = {"name": "Ася", "bio": "Я здесь"}
    assert api.patch("/v2/me", headers=a, json={**profile, "bio": "\x00"}).status_code == 422
    assert api.patch("/v2/me", headers=a, json={**profile, "id": bid}).status_code == 422
    assert api.patch("/v2/me", headers=a, json=profile).json()["name"] == "Ася"
    assert api.get("/v2/me", headers=b).json()["name"] == "Борис"
    assert api.put(f"/v2/friends/{aid}", headers=a).status_code == 422
    for _ in range(2):
        assert api.put(f"/v2/friends/{bid}", headers=a).json()["relation"] == "outgoing"
    result = api.get("/v2/people", headers=b, params={"q": "АСЯ"}).json()
    assert result == [dict(profile, id=aid, relation="incoming", avatar_version=None)]
    assert api.put(f"/v2/friends/{aid}", headers=b).json()["relation"] == "friend"
    assert api.delete(f"/v2/friends/{bid}", headers=a).json()["relation"] == "none"
    assert api.put(f"/v2/friends/{bid}", headers=a).json()["relation"] == "outgoing"
    assert api.delete(f"/v2/friends/{aid}", headers=b).json()["relation"] == "none"


def test_feed(api):
    _, a, _ = register(api)
    _, b, _ = register(api)
    buf = io.BytesIO()
    Image.new("RGB", (1700, 900)).save(buf, "PNG")
    pic = ("photo", ("test.png", buf.getvalue(), "image/png"))
    payload = {"text": "Первая запись", "request_id": str(uuid4())}
    for files, code in [([pic, pic], 422), ([("other", pic[1])], 422),
                        ([("photo", ("p", b"x", "image/jpeg"))], 415),
                        ([("photo", ("p", b"x" * 5242881, "image/jpeg"))], 413)]:
        assert api.post("/v2/posts", data=payload, files=files, headers=a).status_code == code
    for _ in range(2):
        first = api.post("/v2/posts", data=payload, files=[pic], headers=a).json()
    assert first["has_photo"]
    route = f"/v2/posts/{first['id']}"
    image = Image.open(io.BytesIO(api.get(route+"/photo", headers=b).content))
    assert image.format == "JPEG" and image.width == 1600
    assert api.get("/v2/posts", headers=b).json() == [first]
    second = api.post("/v2/posts", data={**payload, "request_id": str(uuid4())}, headers=b).json()
    assert api.get("/v2/posts", params={"before": second["id"]}, headers=a).json() == [first]
    for _ in range(2):
        assert api.put(route+"/like", headers=b).json()["likes"] == 1
        assert api.post(route+"/comments", headers=b, json=payload).status_code == 200
    assert api.get("/v2/posts", headers=a).json()[1]["liked"] is False
    assert len(api.get(route+"/comments", headers=a).json()) == 1
    assert api.delete(route+"/like", headers=b).json()["likes"] == 0
    assert api.post(route+"/comments", headers=b, json={**payload, "text": " "}).status_code == 422
    assert api.put("/v2/posts/99999/like", headers=b).status_code == 404


def test_avatar(api):
    data, owner, uid = register(api, "Лена")
    _, other, _ = register(api)
    path = f"/v2/people/{uid}/avatar"
    edit = "/v2/me/avatar"
    buf = io.BytesIO()
    Image.new("RGB", (900, 600), "green").save(buf, "PNG")
    file = ("photo", ("test.png", buf.getvalue(), "image/png"))
    assert api.get(path, headers=other).status_code == 404
    assert api.put(edit, files=[file]).status_code == 401
    assert api.delete(edit).status_code == 401
    assert api.put(edit, files=[file, file], headers=owner).status_code == 422
    result = api.put(edit, files=[file], headers=owner).json()
    version = result["avatar_version"]
    assert version and api.get(path).status_code == 401
    assert api.put(edit, files={"photo": ("bad", b"x", "image/png")}, headers=owner).status_code == 415
    assert api.get("/v2/me", headers=owner).json() == result
    data.pop("name")
    assert api.post("/v2/auth/login", json=data).json()["user"] == result
    photo = api.get(path, headers=other)
    assert photo.headers["cache-control"] == "private, no-store"
    with Image.open(io.BytesIO(photo.content)) as image:
        assert image.size == (384, 384) and image.format == "JPEG"
    assert api.get("/v2/people?q=Лена", headers=other).json()[0]["avatar_version"] == version
    body = {"text": "Тест", "request_id": str(uuid4())}
    post = api.post("/v2/posts", data=body, headers=owner).json()
    assert post["author"] == result
    comments = f"/v2/posts/{post['id']}/comments"
    assert api.post(comments, json=body, headers=owner).json()["author"] == result
    assert api.put(edit, files=[file], headers=owner).json()["avatar_version"] != version
    api.delete(edit, headers=other)
    assert api.get(path, headers=other).status_code == 200
    assert api.delete(edit, headers=owner).json()["avatar_version"] is None
    assert api.get(path, headers=other).status_code == 404
    assert api.get(comments, headers=other).json()[0]["author"]["avatar_version"] is None


def test_bad_input_and_throttle(api):
    invalid = {"email": "no", "password": "sensitive"}
    response = api.post("/v2/auth/login", json=invalid)
    assert response.status_code == 422 and invalid["password"] not in response.text
    for _ in range(9):
        response = api.post("/v2/auth/login", json={"email":"absent@example.com","password":uuid4().hex})
    assert response.status_code == 429
    with connection() as db:
        assert db.execute("SELECT 1 FROM rate_limits WHERE hits=9").fetchone()


def test_restore_in_empty_schema(api, tmp_path):
    sample, headers, uid = register(api)
    photo = io.BytesIO()
    Image.new("RGB", (72, 72), "orange").save(photo, "PNG")
    post = api.post("/v2/posts", headers=headers,
                    data={"text": "Перенос\\n\nстроки", "request_id": str(uuid4())},
                    files={"photo": ("image.png", photo.getvalue(), "image/png")}).json()
    route = f"/v2/posts/{post['id']}/photo"
    original = api.get(route, headers=headers).content
    archive = tmp_path / "test.lean"
    backup(archive)
    assert sample["email"].encode() not in archive.read_bytes()
    corrupt = tmp_path / "bad.lean"
    data = bytearray(archive.read_bytes())
    data[50] ^= 1
    corrupt.write_bytes(data)
    with pytest.raises(InvalidTag):
        restore(corrupt)
    with pytest.raises(ValueError, match="empty"):
        restore(archive)
    source = os.environ["DATABASE_URL"]
    target = "restore_" + uuid4().hex
    with connection() as db:
        db.execute(f"CREATE SCHEMA {target}")
    try:
        os.environ["DATABASE_URL"] = make_conninfo(source, options=f"-c search_path={target}")
        migrate()
        restore(archive)
        assert api.get("/v2/me", headers=headers).status_code == 401
        sample.pop("name")
        token = api.post("/v2/auth/login", json=sample).json()["token"]
        login = {"Authorization": "Bearer " + token}
        assert api.get(route, headers=login).content == original
        assert api.get("/v2/posts", headers=login).json()[0] == post
        assert register(api)[2] > uid
    finally:
        os.environ["DATABASE_URL"] = source
        with connection() as db:
            db.execute(f"DROP SCHEMA {target} CASCADE")
