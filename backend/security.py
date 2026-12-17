"""Shared admission limits, invitation checks and mail delivery."""
import hashlib
import hmac
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from threading import BoundedSemaphore

from fastapi import HTTPException

mail_slots = BoundedSemaphore(4)
audit = logging.getLogger("lean.security")
audit.setLevel(logging.INFO)
if not audit.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s security %(message)s"))
    audit.addHandler(handler)
    audit.propagate = False


def invited(email):
    # Deliver to the trusted address as written by the operator.
    return next((s.strip() for s in os.getenv("LEAN_INVITES", "").split(",")
                 if s.strip() and s.strip().casefold() == email), None)


def code_digest(email, purpose, code):
    key = bytes.fromhex(os.environ["LEAN_CODE_KEY"])
    if len(key) != 32:
        raise ValueError("Invalid code key")
    return hmac.new(key, f"{email}\0{purpose}\0{code}".encode(), hashlib.sha256).hexdigest()


def deliver(email, purpose, code):
    if not mail_slots.acquire(timeout=30):
        audit.warning("mail_busy")
        return
    try:
        msg = EmailMessage()
        msg["From"] = os.environ["SMTP_FROM"]
        msg["To"] = email
        msg["Subject"] = "Lean — подтверждение почты" if purpose == "register" else "Lean — сброс пароля"
        msg.set_content(f"Ваш код Lean {code}. Действует 10 минут. Никому не сообщайте его.")
        with smtplib.SMTP_SSL(os.environ["SMTP_HOST"], int(os.getenv("SMTP_PORT", "465")),
                              timeout=10, context=ssl.create_default_context()) as server:
            server.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            server.send_message(msg)
    except Exception as exc:
        audit.error("mail_failed kind=%s", type(exc).__name__)
    finally:
        mail_slots.release()


def rate(db, *limits):
    """Only call before business writes. Counters survive rejected attempts."""
    db.execute("DELETE FROM rate_limits WHERE until_at < now() - interval '1 minute'")
    for label, subject, maximum, seconds in limits:
        bucket = hashlib.sha256(f"{label}:{subject}".encode()).hexdigest()
        hits = db.execute("""
            INSERT INTO rate_limits VALUES (%s,1,now()+%s*interval '1 second')
            ON CONFLICT(bucket) DO UPDATE SET
              hits=CASE WHEN rate_limits.until_at<=now() THEN 1 ELSE rate_limits.hits+1 END,
              until_at=CASE WHEN rate_limits.until_at<=now() THEN excluded.until_at ELSE rate_limits.until_at END
            RETURNING hits
        """, (bucket, seconds)).fetchone()["hits"]
        if hits > maximum:
            db.commit()
            audit.warning("rate_denied kind=%s", label)
            raise HTTPException(429, "Слишком много запросов. Повторите позже")
    db.commit()
