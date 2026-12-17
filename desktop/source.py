"""Assemble the source handoff from a positive list and verify both packages."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED


FILES = {
    ".": """.env.example .gitattributes .gitignore API.md BACKEND.md Build-Lean.ps1
        FRONTEND.md Lean-Mobile.cmd PLAN.md README.md RESULTS.md SECURITY.md
        Start-Lean.ps1 TESTING.md compose.yaml""",
    "backend": """Dockerfile __init__.py auth.py backup.py db.py limits.py load.py main.py models.py
        openapi.json photos.py requirements.in requirements.txt roles.py security.py social.py
        test_api.py test_mail.py test_security.py test_upgrade.py""",
    "backend/migrations": "001_social.sql 002_avatars.sql 003_security.sql",
    "desktop": "Icon.ps1 Lean.cs Lean.ico Lean.manifest localdb.py package.py phone.py server.py source.py test_tls.py",
    "docs": """auth-mobile.png compose.png feed.png friends.png glass.png login.png profile.png
        settings-phone.png settings.png themes.png windows.png""",
    "mobile": """.env.example App.tsx Feed.tsx Glass.tsx Home.tsx Scene.tsx SceneMotion.tsx Settings.tsx
        Sky.tsx ThemePicker.tsx ThemeProvider.tsx api.ts app.json eas.json icon.png index.ts
        package-lock.json package.json photo.ts previewStore.ts schema.ts themes.ts tsconfig.json ui.tsx""",
    "mobile/tests": "security.test.mjs themes.test.mjs",
    "ops": "Caddyfile README.md backup.sh preview.py role.sql",
    "ops/pg": "package-lock.json package.json",
}


def verify_desktop():
    with ZipFile("Lean-Windows-x64.zip") as archive:
        assert archive.testzip() is None
        prefix = "Lean-Windows/service/"
        for name in archive.namelist():
            path = Path(name)
            assert path.parts[0] == "Lean-Windows" and ".." not in path.parts
            assert not set(path.parts) & {"tmp", "testdata", "project.local", "session.bin", "pgpass",
                                          "previous-accounts.enabled", ".env", "Lean-Local", "backups"}
            assert path.suffix.lower() not in {".key", ".dpapi", ".pfx", ".p12", ".log", ".lean", ".db"}
            if name.startswith(prefix + "backend/"):
                assert archive.read(name) == Path(name[len(prefix):]).read_bytes(), name
            if name.startswith("Lean-Windows/client/"):
                assert archive.read(name) == (Path("tmp/secure-app-build") / path.relative_to("Lean-Windows/client")).read_bytes()
        for file in ["server.py", "localdb.py"]:
            assert archive.read(prefix + file) == (Path("desktop") / file).read_bytes()
        assert archive.read("Lean-Windows/Lean.exe") == Path("Lean-Windows/Lean.exe").read_bytes()
        assert len([n for n in archive.namelist() if n.startswith("Lean-Windows/client/") and n.endswith(".js")]) == 1
        assert len([n for n in archive.namelist() if n.startswith("Lean-Windows/client/") and n.endswith(".ttf")]) == 7
        print("Windows archive verified:", len(archive.namelist()))


def source():
    allowed = sorted(Path(folder) / name for folder, names in FILES.items() for name in names.split())
    with TemporaryDirectory(dir="tmp") as folder:
        path = Path(folder) / "Lean-MVP-source.zip"
        with ZipFile(path, "x", ZIP_DEFLATED) as archive:
            for item in allowed:
                assert not item.is_symlink() and item.resolve().is_relative_to(Path.cwd())
                archive.write(item)
        with ZipFile(path) as archive:
            assert archive.testzip() is None
            assert all(archive.read(f.as_posix()) == f.read_bytes() for f in allowed)
            print("Source archive verified:", len(archive.namelist()))
        path.replace(path.name)


if __name__ == "__main__":
    verify_desktop()
    source()
