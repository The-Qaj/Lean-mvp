"""Bootstrap local PostgreSQL, then discard the administrative connection."""
import ctypes as ct
from ctypes import wintypes as win
import os
from pathlib import Path
import secrets
import subprocess
import tempfile

import psycopg
from psycopg import sql

from backend.db import migrate
from backend.roles import grant_runtime


class Blob(ct.Structure):
    _fields_ = [("length", win.DWORD), ("data", ct.c_void_p)]


def protect(data, decrypt=False):
    raw = ct.create_string_buffer(data)
    source = Blob(len(data), ct.addressof(raw))
    target = Blob()
    api = ct.windll.crypt32
    transform = api.CryptUnprotectData if decrypt else api.CryptProtectData
    if not transform(ct.byref(source), None, None, None, None, 1, ct.byref(target)):
        raise ct.WinError()
    try:
        return ct.string_at(target.data, target.length)
    finally:
        ct.windll.kernel32.LocalFree(ct.c_void_p(target.data))


def secret(path, legacy=None):
    if path.exists():
        return protect(path.read_bytes(), True).decode("ascii")
    value = legacy.read_bytes().strip() if legacy and legacy.exists() else secrets.token_hex(32).encode()
    sealed = protect(value)
    if protect(sealed, True) != value:
        raise RuntimeError("Cannot verify DPAPI storage")
    with path.open("xb") as stream:
        stream.write(sealed)
        stream.flush()
        os.fsync(stream.fileno())
    return value.decode("ascii")


def pg(bindir, command, *args, check=True):
    return subprocess.run([str(bindir / (command + ".exe")), *args],
                          stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                          check=check, creationflags=subprocess.CREATE_NO_WINDOW).returncode


def start_database(bindir, data, port):
    cluster = data / "testdata"
    legacy = data / "pgpass"
    if (cluster / "PG_VERSION").exists() and not (data / "admin.dpapi").exists() and not legacy.exists():
        raise RuntimeError("Existing database requires the original local credential")
    admin = secret(data / "admin.dpapi", legacy)
    if not (cluster / "PG_VERSION").is_file():
        cp = ct.windll.kernel32.GetACP()
        encoding = f"WIN{cp}" if 1250 <= cp <= 1258 else "UTF8"
        # initdb requires a file. Only create it during first initialization.
        with tempfile.NamedTemporaryFile(dir=data, delete_on_close=False) as pw:
            pw.write(admin.encode())
            pw.close()
            pg(bindir, "initdb", "-D", str(cluster), "-U", "lean", "-E", encoding, "--locale=C",
               "--auth=scram-sha-256", "--pwfile=" + pw.name)
    if pg(bindir, "pg_ctl", "-D", str(cluster), "status", check=False):
        pg(bindir, "pg_ctl", "-D", str(cluster), "-l", str(data / "postgres.log"),
           "-o", f"-h 127.0.0.1 -p {port}", "-w", "start")
        return True
    return False


def convert_legacy(data):
    legacy = data / "pgpass"
    if not legacy.exists():
        return
    path = data / "admin.dpapi"
    if legacy.is_symlink() or path.is_symlink():
        raise RuntimeError("Unexpected credential path")
    value = secret(path, legacy)
    if secret(path) != value or not value or legacy.read_bytes().strip() != value.encode():
        raise RuntimeError("Credential migration verification failed")
    legacy.unlink()


def previous_accounts(db):
    """Remember only the exact local identities present before the v2 upgrade.

    The registry is owned by the bootstrap role and never writable by the API.
    Newly created v2 databases have no registry.
    """
    if db.execute("SELECT to_regclass('public.users') IS NULL").fetchone()[0]:
        return frozenset()
    if db.execute("SELECT to_regclass('lean_desktop.previous_accounts') IS NULL").fetchone()[0]:
        old = db.execute("""
            SELECT EXISTS (SELECT 1 FROM public.migrations WHERE name='001_social.sql')
                AND NOT EXISTS (SELECT 1 FROM public.migrations WHERE name='003_security.sql')
                AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema='public' AND table_name='users' AND column_name='verified')
        """).fetchone()[0]
        if not old:
            return frozenset()
        db.execute("CREATE SCHEMA lean_desktop")
        db.execute("REVOKE ALL ON SCHEMA lean_desktop FROM PUBLIC, lean_api, lean_owner")
        db.execute("""CREATE TABLE lean_desktop.previous_accounts AS
                      SELECT id,email FROM public.users""")
    return frozenset(db.execute("SELECT id,email FROM lean_desktop.previous_accounts"))


def configure(data, port):
    admin = secret(data / "admin.dpapi")
    runtime = secret(data / "runtime.dpapi")
    owner = secret(data / "owner.dpapi")
    base = f"@127.0.0.1:{port}/"
    with psycopg.connect("postgresql://lean" + base + "postgres", password=admin,
                         autocommit=True, connect_timeout=5) as db:
        convert_legacy(data)
        for name, value in [("lean_owner", owner), ("lean_api", runtime)]:
            if not db.execute("SELECT 1 FROM pg_roles WHERE rolname=%s", (name,)).fetchone():
                db.execute(sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(
                    sql.Identifier(name), sql.Literal(value)))
        db.execute("ALTER ROLE lean_api CONNECTION LIMIT 32")
        if not db.execute("SELECT 1 FROM pg_database WHERE datname='lean'").fetchone():
            db.execute("CREATE DATABASE lean OWNER lean_owner TEMPLATE template0 ENCODING 'UTF8'")
    with psycopg.connect("postgresql://lean" + base + "lean", password=admin, connect_timeout=5) as db:
        accounts = previous_accounts(db)
        db.execute("ALTER DATABASE lean OWNER TO lean_owner")
        db.execute("GRANT USAGE, CREATE ON SCHEMA public TO lean_owner")
        for table in ("migrations","users","sessions","posts","comments","friends","likes",
                      "rate_limits","challenges"):
            db.execute(sql.SQL("ALTER TABLE IF EXISTS public.{} OWNER TO lean_owner").format(
                sql.Identifier(table)))
    os.environ.pop("PGPASSWORD", None)
    os.environ["DATABASE_URL"] = "postgresql://lean_owner:" + owner + base + "lean"
    try:
        migrate()
        grant_runtime()
    finally:
        os.environ["DATABASE_URL"] = "postgresql://lean_api:" + runtime + base + "lean"
    os.environ.setdefault("LEAN_CODE_KEY", secret(data / "code.dpapi"))
    return accounts
