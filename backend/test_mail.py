"""Exercise SMTP over a verified local TLS connection without external mail."""
from concurrent.futures import ThreadPoolExecutor
from email import policy
from email.parser import BytesParser
import socket
import ssl

from desktop.test_tls import loopback_certificate
from .security import deliver


def test_smtp_tls(monkeypatch, tmp_path):
    cert, key = loopback_certificate(tmp_path)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(cert, key)
    monkeypatch.setenv("SSL_CERT_FILE", cert)
    monkeypatch.setenv("SMTP_HOST", "127.0.0.1")
    monkeypatch.setenv("SMTP_USER", "test")
    monkeypatch.setenv("SMTP_PASSWORD", "ephemeral-test")
    monkeypatch.setenv("SMTP_FROM", "test@example.com")
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.settimeout(8)
        listener.listen(1)
        monkeypatch.setenv("SMTP_PORT", str(listener.getsockname()[1]))

        def inbox():
            client, _ = listener.accept()
            client.settimeout(8)
            with ctx.wrap_socket(client, server_side=True) as stream, stream.makefile("rb") as source:
                stream.sendall(b"220 localhost\r\n")
                assert source.readline().lower().startswith(b"ehlo ")
                stream.sendall(b"250-localhost\r\n250 AUTH PLAIN\r\n")
                assert source.readline().startswith(b"AUTH PLAIN ")
                stream.sendall(b"235 OK\r\n")
                for cmd in (b"mail from:", b"rcpt to:"):
                    assert source.readline().lower().startswith(cmd)
                    stream.sendall(b"250 OK\r\n")
                assert source.readline().strip().lower() == b"data"
                stream.sendall(b"354 send\r\n")
                data = []
                while line := source.readline():
                    if line == b".\r\n":
                        break
                    data.append(line)
                stream.sendall(b"250 OK\r\n")
                assert source.readline().strip().lower() == b"quit"
                stream.sendall(b"221 bye\r\n")
                return BytesParser(policy=policy.default).parsebytes(b"".join(data))

        with ThreadPoolExecutor(1) as executor:
            message = executor.submit(inbox)
            deliver("member@example.com", "reset", "01234567")
            received = message.result(timeout=10)
        assert received["To"] == "member@example.com"
        assert "01234567" in received.get_content()
