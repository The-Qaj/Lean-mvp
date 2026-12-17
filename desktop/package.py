"""Assemble only redistributable application files, never a running database."""
import hashlib
import tempfile
import re
import importlib.metadata as metadata
from pathlib import Path
import shutil
import subprocess
import sys
import os
import zipfile

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
HOST = ROOT / 'desktop'
DEST = ROOT / 'Lean-Windows'
STAGING = tempfile.TemporaryDirectory(dir=ROOT / 'tmp', prefix='lean-build-')
TARGET = Path(STAGING.name) / 'Lean-Windows'
SERVICE = TARGET / 'service'
PACKAGE = ROOT / 'tmp/webview2.zip'
VERSION = '1.0.3537.50'
DIGEST = '5ea526bbd728adda0da4d31219267e96460494a427e4894c4e09d9f320f4b9aa'
PG = Path('tmp/pg/node_modules/@embedded-postgres/windows-x64')
engine = Path(sys.base_prefix)
for directory in (TARGET, SERVICE, TARGET / 'licenses'):
    directory.mkdir(exist_ok=True)


def copytree(source, dest, *skip):
    shutil.copytree(source, dest, dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns('__pycache__', '*.pyc', *skip))


def copy(source, dest):
    dest.parent.mkdir(exist_ok=True, parents=True)
    shutil.copyfile(source, dest)


def runtime():
    assert sys.version_info[:2] == (3, 12) and (PG / 'native').exists()
    for name in ['python.exe', 'python312.dll', 'python3.dll', 'vcruntime140.dll', 'vcruntime140_1.dll']:
        copy(engine / name, SERVICE / name)
    copy(engine / 'LICENSE.txt', TARGET / 'licenses/python.txt')
    copytree(engine / 'DLLs', SERVICE / 'DLLs')
    copytree(engine / 'Lib', SERVICE / 'Lib', 'site-packages', 'idlelib', 'tkinter',
             'ensurepip', 'test', 'turtledemo')
    for line in Path('backend/requirements.txt').read_text().splitlines():
        if '==' not in line or line.startswith('#'):
            continue
        name, version = line.split('==')
        dist = metadata.distribution(name)
        if dist.version != version or not dist.files:
            raise ValueError('Dependency mismatch: ' + name)
        for item in dist.files:
            if '..' in item.parts or item.is_absolute() or item.suffix == '.pyc':
                continue
            copy(item.locate(), SERVICE / 'Lib/site-packages' / item)
    copytree(PG / 'native', SERVICE / 'pg')
    copy(PG / 'LICENSE.md', TARGET / 'licenses/postgres.md')
    for license_name in ('LICENSE', 'LICENSE_FONT'):
        copy(Path('mobile/node_modules/@expo-google-fonts/manrope') / license_name,
             TARGET / 'licenses/manrope' / license_name)
    if not PACKAGE.is_file():
        url = 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{0}/microsoft.web.webview2.{0}.nupkg'.format(VERSION)
        subprocess.run(['curl.exe','--fail','--location',url,'-o',str(PACKAGE)],check=True)
    if hashlib.sha256(PACKAGE.read_bytes()).hexdigest() != DIGEST:
        raise ValueError('WebView2 checksum mismatch')
    with zipfile.ZipFile(PACKAGE) as z:
        for item in ['lib/net462/Microsoft.Web.WebView2.Core.dll',
                     'lib/net462/Microsoft.Web.WebView2.WinForms.dll',
                     'runtimes/win-x64/native/WebView2Loader.dll']:
            (TARGET / Path(item).name).write_bytes(z.read(item))
        for name in ['LICENSE.txt','NOTICE.txt']:
            (TARGET / 'licenses' / ('WebView2-' + name)).write_bytes(z.read(name))


def app():
    copy(HOST / 'server.py', SERVICE / 'server.py')
    copy(HOST / 'localdb.py', SERVICE / 'localdb.py')
    for module in ('__init__','auth','db','limits','main','models','photos','roles','security','social'):
        copy(Path('backend') / (module + '.py'), SERVICE / 'backend' / (module + '.py'))
    for migration in ('001_social.sql','002_avatars.sql','003_security.sql'):
        copy(Path('backend/migrations') / migration, SERVICE / 'backend/migrations' / migration)
    web = Path('tmp/secure-app-build')
    index = (web / 'index.html').read_text(encoding='utf-8')
    bundles = re.findall(r'src="/(_expo/static/js/web/index-[a-f0-9]{32}\.js)"', index)
    if len(bundles) != 1:
        raise ValueError("Unexpected web bundle")
    copy(web / 'index.html', TARGET / 'client/index.html')
    copy(web / bundles[0], TARGET / 'client' / bundles[0])
    for font in (web / 'assets/node_modules/@expo-google-fonts/manrope').glob('*/*.ttf'):
        if re.fullmatch(r'Manrope_\w+\.[0-9a-f]{32}\.ttf', font.name):
            copy(font, TARGET / 'client' / font.relative_to(web))
    csc = Path(os.environ['WINDIR']) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    subprocess.run([str(csc), '/nologo', '/target:winexe', '/platform:x64', '/codepage:65001',
        '/optimize+', '/out:' + str(TARGET / 'Lean.exe'), '/win32icon:' + str(HOST / 'Lean.ico'),
        '/win32manifest:' + str(HOST / 'Lean.manifest'),
        '/r:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Security.dll',
        '/r:' + str(TARGET / 'Microsoft.Web.WebView2.Core.dll'),
        '/r:' + str(TARGET / 'Microsoft.Web.WebView2.WinForms.dll'),
        str(HOST / 'Lean.cs')], check=True)

def archive():
    # Private build directory, never the user's working installation.
    package = Path(STAGING.name) / 'Lean-Windows-x64.zip'
    with zipfile.ZipFile(package, 'x', zipfile.ZIP_DEFLATED, compresslevel=5) as z:
        for path in sorted(TARGET.rglob('*')):
            if not path.is_file():
                continue
            if path.name.startswith('.env') or path.suffix.lower() in {
                    '.dpapi', '.key', '.pfx', '.p12', '.log', '.lean', '.zip', '.db'} or path.name in {
                    'pgpass','project.local','session.bin'}:
                raise ValueError('Unexpected staged file: ' + path.name)
            z.write(path, path.relative_to(TARGET.parent))
    with zipfile.ZipFile(package) as check:
        if check.testzip() is not None:
            raise ValueError('Damaged package')
    package.replace(ROOT / package.name)
    shutil.copytree(TARGET, DEST, dirs_exist_ok=True)
    if (ROOT / 'tmp/testdata/PG_VERSION').is_file() and any(
            (ROOT / 'tmp' / name).is_file() for name in ('admin.dpapi', 'pgpass')):
        (DEST / 'service/project.local').touch()


if __name__ == '__main__':
    runtime()
    app()
    archive()
    STAGING.cleanup()
