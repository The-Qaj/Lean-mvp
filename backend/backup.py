"""Authenticated streaming backup. No plaintext archive on disk."""
import argparse
import os
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.hashes import SHA256

from .db import connection

TABLES = ("users", "friends", "posts", "likes", "comments")
MAGIC = b"LeanBackup2"
CHUNK = 1024 * 1024


def version(db):
    applied = db.execute("SELECT name FROM migrations ORDER BY name").fetchall()
    return "\n".join(row["name"] for row in applied).encode()


def key():
    raw = bytes.fromhex(os.environ["LEAN_BACKUP_KEY"])
    if len(raw) != 32:
        raise ValueError("Expected a 32-byte backup key")
    return raw


class Records:
    def __init__(self, stream, secret, writing):
        self.stream = stream
        self.counter = 0
        if writing:
            salt = os.urandom(32)
            stream.write(MAGIC + salt)
        else:
            if self.take(len(MAGIC)) != MAGIC:
                raise ValueError("Unknown backup format")
            salt = self.take(32)
        self.cipher = AESGCM(HKDF(SHA256(), 32, salt, MAGIC).derive(secret))

    def take(self, size):
        data = self.stream.read(size)
        if len(data) != size:
            raise ValueError("Incomplete backup")
        return data

    def nonce(self):
        self.counter += 1
        return self.counter.to_bytes(12, "big")

    def write(self, section, data):
        sealed = self.cipher.encrypt(self.nonce(), data, section.encode())
        self.stream.write(len(sealed).to_bytes(4, "big") + sealed)

    def read(self, section):
        size = int.from_bytes(self.take(4), "big")
        if not 16 <= size <= CHUNK + 16:
            raise ValueError("Invalid backup record")
        return self.cipher.decrypt(self.nonce(), self.take(size), section.encode())


def backup(path: Path):
    secret = key()
    with connection() as db, db.cursor() as cur:
        cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        cur.execute("SET LOCAL statement_timeout = 0")
        with path.open("xb") as stream:
            archive = Records(stream, secret, True)
            archive.write("version", version(db))
            for table in TABLES:
                with cur.copy(f"COPY {table} TO STDOUT") as source:
                    for row in source:
                        for start in range(0, len(row), CHUNK):
                            archive.write(table, bytes(row[start:start + CHUNK]))
                archive.write(table, b"")
            archive.write("complete", MAGIC)


def restore(path: Path):
    with connection() as db, db.cursor() as cur, path.open("rb") as stream:
        archive = Records(stream, key(), False)
        if archive.read("version") != version(db):
            raise ValueError("Missing or incompatible migrations")
        cur.execute("SET LOCAL statement_timeout = 0")
        cur.execute("LOCK TABLE users,friends,posts,likes,comments,sessions,challenges IN ACCESS EXCLUSIVE MODE")
        for table in TABLES + ("sessions", "challenges"):
            if cur.execute(f"SELECT 1 FROM {table} LIMIT 1").fetchone():
                raise ValueError("Restore requires an empty database")
        for table in TABLES:
            with cur.copy(f"COPY {table} FROM STDIN") as dest:
                while data := archive.read(table):
                    dest.write(data)
        if archive.read("complete") != MAGIC or stream.read(1):
            raise ValueError("Invalid backup ending")
        for table in ("users", "posts", "comments"):
            cur.execute(f"SELECT setval('{table}_id_seq', COALESCE(max(id),0)+1, false) FROM {table}")


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=["backup", "restore"])
    parser.add_argument("path", type=Path)
    args = parser.parse_args()
    (backup if args.operation == "backup" else restore)(args.path)
