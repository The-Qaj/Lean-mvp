"""Start a native Expo Go session against the same local database as Lean.exe."""
import ipaddress
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import ssl
from tempfile import TemporaryDirectory
import time
import urllib.request
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
SERVICE = ROOT / "Lean-Windows/service"
MOBILE = ROOT / "mobile"
check = "--check" in sys.argv


def address():
    if check:
        return "127.0.0.1"
    if len(sys.argv) > 1:
        return str(ipaddress.IPv4Address(sys.argv[1]))
    choices = []
    for item in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
        ip = ipaddress.IPv4Address(item[4][0])
        if ip.is_private and not ip.is_loopback and not ip.is_link_local and str(ip) not in choices:
            choices.append(str(ip))
    if not choices:
        sys.exit("Подключите компьютер к домашней сети.")
    if len(choices) == 1:
        return choices[0]
    for i, value in enumerate(choices, 1):
        print(f"{i}. {value}")
    selected = int(input("Введите номер адреса Wi-Fi или Ethernet: "))
    if not 1 <= selected <= len(choices):
        sys.exit("Неизвестный адрес.")
    return choices[selected - 1]


def verify(host):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(35):
        try:
            with opener.open("http://localhost:8082/status", timeout=2) as response:
                assert b"packager-status:running" in response.read()
                break
        except OSError:
            time.sleep(0.5)
    else:
        raise TimeoutError("Metro failed to start")
    context = ssl.create_default_context(cafile=os.environ["LEAN_TLS_CERT"])
    tls = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=context))
    with tls.open(f"https://{host}:18081/health", timeout=5) as response:
        assert json.load(response)["status"] == "ok"
    for asset in ("icon.png", "node_modules/@expo-google-fonts/manrope/500Medium/Manrope_500Medium.ttf",
                  "node_modules/@expo-google-fonts/manrope/800ExtraBold/Manrope_800ExtraBold.ttf"):
        with opener.open("http://localhost:8082/assets/" + asset + "?platform=android",timeout=20) as response:
            assert len(response.read()) > 1000
    print("Icon and fonts OK",flush=True)
    for platform in ("android", "ios"):
        req = urllib.request.Request("http://localhost:8082/", headers={
            "expo-platform": platform, "accept": "application/expo+json"})
        with opener.open(req,timeout=60) as response:
            manifest = json.load(response)
        url = manifest["launchAsset"]["url"]
        assert urlsplit(url).hostname in {"localhost","127.0.0.1"}
        # Windows may bind Metro's localhost listener only to ::1.
        with opener.open(url.replace("://127.0.0.1:", "://localhost:"), timeout=240) as response:
            bundle = response.read()
        assert len(bundle) > 100000 and b"https://127.0.0.1:18081" in bundle
        print(platform, manifest["runtimeVersion"], len(bundle), "bytes",flush=True)


def main():
    host = address()
    if not check:
        for key in ("LEAN_TLS_CERT", "LEAN_TLS_KEY"):
            if not os.getenv(key) or not Path(os.environ[key]).is_file():
                sys.exit("Укажите LEAN_TLS_CERT и LEAN_TLS_KEY для HTTPS. Нужен доверенный сертификат на IP компьютера.")
            os.environ[key] = str(Path(os.environ[key]).resolve())
        print("Lean для телефона · только для доверенной сети и тестовых данных")
        print("Подключите телефон к той же сети и откройте QR-код в Expo Go.")
        print(f"Ручной адрес exp://{host}:8082. Для остановки нажмите Ctrl+C.")
    client_env = {k:v for k,v in os.environ.items() if not k.startswith(
        ("SMTP_", "LEAN_", "DB_", "PGPASSWORD", "DATABASE_URL"))}
    env = dict(client_env, EXPO_PUBLIC_API_URL=f"https://{host}:18081",
               REACT_NATIVE_PACKAGER_HOSTNAME=host, EXPO_NO_TELEMETRY="1")
    if check:
        env["CI"] = "1"
        env["REACT_NATIVE_PACKAGER_HOSTNAME"] = "localhost"
    service = subprocess.Popen(
        [sys.executable, "-I", "-B", "-X", "utf8", "server.py", "--phone", host]
        + (["--check"] if check else []),
        cwd=SERVICE, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        for line in service.stdout:
            if line.strip() == b"LEAN_PORT=18081":
                break
        else:
            sys.exit("Не удалось запустить API. Проверьте адрес сети и порт 18081.")
        metro = subprocess.Popen([
            "node", "node_modules/expo/bin/cli", "start", "--go", "--port", "8082",
            "--localhost" if check else "--lan", "--max-workers", "2"
        ], cwd=MOBILE, env=env)
        try:
            if check:
                verify(host)
            else:
                sys.exit(metro.wait())
        except KeyboardInterrupt:
            pass
        finally:
            if metro.poll() is None:
                metro.terminate()
                metro.wait(timeout=10)
    finally:
        service.stdin.close()
        service.wait(timeout=20)


if __name__ == "__main__":
    if check:
        sys.path.insert(0, str(ROOT / "desktop"))
        from test_tls import loopback_certificate
        with TemporaryDirectory() as folder:
            os.environ["LEAN_TLS_CERT"], os.environ["LEAN_TLS_KEY"] = loopback_certificate(Path(folder))
            main()
    else:
        main()
