"""Local Windows host. Only --phone binds the API to a LAN address."""
import argparse
import ipaddress
import msvcrt
import os
from pathlib import Path
import secrets
import socket
import sys
from threading import Thread

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import uvicorn

from localdb import configure, pg, start_database

PG = ROOT / "pg" / "bin"


def serve(host, phone, check, accounts):
    tls = {}
    if phone:
        tls = {"ssl_certfile": os.environ["LEAN_TLS_CERT"], "ssl_keyfile": os.environ["LEAN_TLS_KEY"]}
    if check and not phone:
        # Only the isolated --check cluster is used by the WebView self-test.
        from backend.auth import hasher
        from backend.db import connection
        email = "selftest@example.com"
        os.environ["LEAN_INVITES"] = email
        password = secrets.token_hex(24)
        with connection() as db:
            db.execute("""INSERT INTO users(email,password_hash,name,search_name,verified)
                          VALUES (%s,%s,'Test','test',true)
                          ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash""",
                       (email, hasher.hash(password)))
        print("CHECK_LOGIN=" + password, flush=True)
    os.environ["WEB_ORIGINS"] = "https://lean.localhost"
    from backend.main import app
    if not check and not phone and host == "127.0.0.1":
        app.state.previous_accounts = accounts
    config = uvicorn.Config(app, host=host, port=18081 if phone else 0,
                            log_level="warning", access_log=False, proxy_headers=False, limit_concurrency=64, **tls)
    server = uvicorn.Server(config)
    with socket.socket() as listener:
        listener.bind((host, config.port))
        listener.listen(128)
        print("LEAN_PORT=" + str(listener.getsockname()[1]), flush=True)

        def shutdown_on_close():
            sys.stdin.buffer.read(1)
            server.should_exit = True

        Thread(target=shutdown_on_close, daemon=True).start()
        server.run(sockets=[listener])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--phone", type=ipaddress.IPv4Address)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.check and args.phone and not args.phone.is_loopback:
        parser.error("Self-test only supports loopback")
    if args.phone and not any(args.phone in ipaddress.ip_network(net) for net in
                              ("192.168.0.0/16", "172.16.0.0/12", "10.0.0.0/8", "127.0.0.0/8")):
        parser.error("Use a private IPv4 address")
    # The local build can share the project's development DB. Never ship that setting.
    project = (ROOT / "project.local").is_file() and not args.check
    data = ROOT.parents[1] / "tmp" if project else Path(os.environ["LOCALAPPDATA"]) / "Lean" / (
        "TestData" if args.check else "Data")
    data.mkdir(exist_ok=True, parents=True)
    os.chdir(data)
    port = 55440 if project else (55443 if args.check else 55442)
    # Either app can close first. The last one closes only the cluster we started.
    with open(data / "lean.lock", "a+b") as lock:
        def acquire(slot, wait=True):
            lock.seek(slot)
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK if wait else msvcrt.LK_NBLCK, 1)

        def release(slot):
            lock.seek(slot)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)

        seat = 2 if args.phone else 1
        acquire(seat, False)
        acquire(0)
        marker = data / "lean.postmaster"
        pid = data / "testdata/postmaster.pid"
        if start_database(PG, data, port):
            marker.write_bytes(pid.read_bytes().splitlines()[0])
        try:
            try:
                accounts = configure(data, port)
                if accounts and not args.phone and not args.check:
                    # A per-installation opt-in, never bundled or passed to Metro.
                    if (data / "previous-accounts.enabled").is_file():
                        os.environ.setdefault("LEAN_LEGACY_LOCAL", "1")
            finally:
                release(0)
            serve(str(args.phone or "127.0.0.1"), bool(args.phone), args.check, accounts)
        finally:
            acquire(0)
            release(seat)
            try:
                acquire(3 - seat, False)
            except OSError:
                pass
            else:
                if marker.exists() and pid.exists() and marker.read_bytes() == pid.read_bytes().splitlines()[0]:
                    pg(PG, "pg_ctl", "-D", str(data / "testdata"), "-m", "fast", "-w", "stop")
                    marker.unlink()


if __name__ == "__main__":
    main()
