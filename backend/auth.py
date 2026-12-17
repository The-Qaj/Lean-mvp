import hmac
import os
from hashlib import sha256
from secrets import randbelow, token_urlsafe
from threading import BoundedSemaphore
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg import Connection

from .db import connection
from .models import CodeRequest, Credentials, PasswordChange, Registration, Reset, Session, Profile
from .security import audit, code_digest, deliver, invited, rate

router = APIRouter(tags=["Сессии"])
hasher = PasswordHasher(parallelism=2)
dummy = hasher.hash(token_urlsafe())
password_slots = BoundedSemaphore(4)
db_slots = BoundedSemaphore(16)


def transaction():
    if not db_slots.acquire(timeout=1):
        raise HTTPException(503, "Сервер занят. Повторите позже")
    try:
        with connection() as db:
            yield db
    finally:
        db_slots.release()


DB = Annotated[Connection, Depends(transaction, scope="function")]


def throttle(request: Request, db: DB):
    host = request.client.host if request.client else "unknown"
    rate(db, ("auth_ip", host, 360, 60))


def digest(token: str) -> str:
    return sha256(token.encode()).hexdigest()


def admitted(request: Request, user: dict) -> bool:
    if user["verified"]:
        return bool(invited(user["email"]))
    # Only the embedded host supplies this immutable, pre-migration registry.
    # An explicit invitation policy (including an empty list) always wins.
    if (os.getenv("LEAN_LEGACY_LOCAL") != "1" or "LEAN_INVITES" in os.environ
            or os.getenv("SMTP_HOST") or not request.client or request.client.host != "127.0.0.1"):
        return False
    return (user["id"], user["email"]) in getattr(request.app.state, "previous_accounts", ())


def current(request: Request, db: DB, auth: Annotated[HTTPAuthorizationCredentials | None,
                                                    Depends(HTTPBearer(auto_error=False))]) -> dict:
    row = auth and db.execute("""
        SELECT u.id,u.name,u.bio,u.avatar_version,u.email,u.verified,s.digest
        FROM sessions s JOIN users u ON s.user_id=u.id
        WHERE s.digest=%s AND s.expires_at>now()
    """, (digest(auth.credentials),)).fetchone()
    if not row or not admitted(request, row):
        raise HTTPException(401, "Войдите в аккаунт", headers={"WWW-Authenticate": "Bearer"})
    if request.method != "GET":
        action = request.scope["endpoint"].__name__
        limit = {"publish": 10, "comment": 30, "upload_avatar": 5, "befriend": 20,
                 "change_password": 5}.get(action, 60)
        if action not in ("logout", "logout_all"):
            rate(db, ("write", row["id"], 100, 60), (action, row["id"], limit, 60))
        # Serialize quotas, revocation and password changes for this account.
        db.execute("SELECT id FROM users WHERE id=%s FOR NO KEY UPDATE", (row["id"],))
        if not db.execute("SELECT 1 FROM sessions WHERE digest=%s AND expires_at>now()",
                          (row["digest"],)).fetchone():
            raise HTTPException(401, "Войдите в аккаунт")
        audit.info("write_attempt user=%s operation=%s", row["id"], action)
    return row


Me = Annotated[dict, Depends(current)]


def issue(db, user):
    token = token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires_at<=now()")
    db.execute("""DELETE FROM sessions WHERE digest IN
                  (SELECT digest FROM sessions WHERE user_id=%s ORDER BY expires_at DESC OFFSET 9)""",
               (user["id"],))
    session = db.execute("""
        INSERT INTO sessions (digest,user_id) VALUES (%s,%s) RETURNING expires_at
    """, (digest(token), user["id"])).fetchone()
    audit.info("session_issued user=%s", user["id"])
    return Session(token=token, user=Profile(**user), **session)


def encode(password):
    with password_slots:
        return hasher.hash(password.get_secret_value())


def matches(user, password):
    try:
        with password_slots:
            hasher.verify(user["password_hash"] if user else dummy, password.get_secret_value())
        return bool(user)
    except VerifyMismatchError:
        return False


public = [Depends(throttle)]


@router.post("/auth/code", status_code=202, dependencies=public, response_class=Response)
def request_code(data: CodeRequest, db: DB, tasks: BackgroundTasks):
    email = data.email.casefold()
    rate(db, ("mail", email, 3, 600))
    if not all(os.getenv(k) for k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM", "LEAN_CODE_KEY")):
        raise HTTPException(503, "Почтовый сервис не настроен")
    try:
        configured = len(bytes.fromhex(os.environ["LEAN_CODE_KEY"])) == 32
    except ValueError:
        configured = False
    if not configured:
        raise HTTPException(503, "Почтовый сервис не настроен")
    exists = bool(db.execute("SELECT 1 FROM users WHERE email=%s", (email,)).fetchone())
    recipient = invited(email)
    if recipient and exists == (data.purpose == "reset"):
        code = f"{randbelow(100000000):08d}"
        db.execute("""
            INSERT INTO challenges VALUES (%s,%s,%s,now()+interval '10 minutes')
            ON CONFLICT(email) DO UPDATE SET purpose=excluded.purpose,digest=excluded.digest,
                expires_at=excluded.expires_at
        """, (email, data.purpose, code_digest(email, data.purpose, code)))
        tasks.add_task(deliver, recipient, data.purpose, code)
    return Response(status_code=202)


def confirm(db, data, purpose):
    email = data.email.casefold()
    rate(db, ("confirm", email, 6, 600))
    if purpose == "reset":
        db.execute("SELECT id FROM users WHERE email=%s FOR NO KEY UPDATE", (email,))
    row = db.execute("""SELECT digest FROM challenges WHERE email=%s AND purpose=%s
                        AND expires_at>now() FOR UPDATE""", (email, purpose)).fetchone()
    if not row or not invited(email) or not hmac.compare_digest(
            row["digest"], code_digest(email, purpose, data.code)):
        audit.warning("confirmation_failed")
        raise HTTPException(400, "Проверьте адрес и код")
    db.execute("DELETE FROM challenges WHERE email=%s", (email,))
    return email


@router.post("/auth/register", status_code=201, dependencies=public)
def register(data: Registration, db: DB) -> Session:
    email = confirm(db, data, "register")
    user = db.execute("""
        INSERT INTO users(email,password_hash,name,search_name,verified) VALUES (%s,%s,%s,%s,true)
        ON CONFLICT DO NOTHING RETURNING id,name,bio
    """, (email, encode(data.password), data.name, data.name.casefold())).fetchone()
    if not user:
        raise HTTPException(400, "Проверьте адрес и код")
    return issue(db, user)


@router.post("/auth/login", dependencies=public)
def login(data: Credentials, request: Request, db: DB) -> Session:
    email = data.email.casefold()
    rate(db, ("login", email, 8, 300))
    user = db.execute("""SELECT id,name,bio,avatar_version,password_hash,email,verified FROM users
                         WHERE email=%s FOR NO KEY UPDATE""", (email,)).fetchone()
    if not matches(user, data.password) or not admitted(request, user):
        audit.warning("login_failed")
        raise HTTPException(401, "Проверьте email и пароль")
    return issue(db, user)


def revoke(db, uid):
    db.execute("DELETE FROM sessions WHERE user_id=%s", (uid,))
    audit.info("sessions_revoked user=%s", uid)


@router.post("/auth/reset", dependencies=public)
def reset(data: Reset, db: DB) -> Session:
    email = confirm(db, data, "reset")
    user = db.execute("""UPDATE users SET password_hash=%s,verified=true WHERE email=%s
                         RETURNING id,name,bio,avatar_version""", (encode(data.password), email)).fetchone()
    if not user:
        raise HTTPException(400, "Проверьте адрес и код")
    revoke(db, user["id"])
    return issue(db, user)


@router.post("/auth/password", status_code=204)
def change_password(data: PasswordChange, me: Me, db: DB):
    user = db.execute("SELECT password_hash FROM users WHERE id=%s", (me["id"],)).fetchone()
    if not matches(user, data.current_password) or data.current_password == data.password:
        raise HTTPException(400, "Проверьте текущий пароль и выберите другой новый пароль")
    db.execute("UPDATE users SET password_hash=%s WHERE id=%s", (encode(data.password), me["id"]))
    db.execute("DELETE FROM challenges WHERE email=%s", (me["email"],))
    revoke(db, me["id"])


@router.post("/auth/rotate")
def rotate(me: Me, db: DB) -> Session:
    token = token_urlsafe(32)
    row = db.execute("""DELETE FROM sessions WHERE digest=%s AND expires_at>now()
                        RETURNING expires_at""", (me["digest"],)).fetchone()
    if not row:
        raise HTTPException(401, "Войдите в аккаунт")
    db.execute("INSERT INTO sessions (digest,user_id,expires_at) VALUES (%s,%s,%s)",
               (digest(token), me["id"], row["expires_at"]))
    audit.info("session_rotated user=%s", me["id"])
    return Session(token=token, user=Profile(**me), **row)


@router.delete("/auth/sessions", status_code=204)
def logout_all(me: Me, db: DB):
    revoke(db, me["id"])


@router.delete("/auth/session", status_code=204)
def logout(me: Me, db: DB):
    db.execute("DELETE FROM sessions WHERE digest=%s", (me["digest"],))
    audit.info("session_revoked user=%s", me["id"])
