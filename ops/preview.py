"""Start only the preview services that are not already running."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from threading import Thread
from urllib.request import urlopen

from pathlib import Path
import uvicorn

from desktop.localdb import configure, start_database


def available(url):
    try:
        with urlopen(url, timeout=2) as response:
            return response.status == 200
    except OSError:
        return False


if __name__ == "__main__":
    data = Path("tmp").resolve()
    pg = data / "pg/node_modules/@embedded-postgres/windows-x64/native/bin"
    start_database(pg, data, 55440)
    configure(data, 55440)
    web = "http://127.0.0.1:8081/"
    api = "http://127.0.0.1:8000/"
    print("Lean", web, flush=True)
    run_api = not available(api + "health")
    if not available(web):
        server = ThreadingHTTPServer(("127.0.0.1", 8081),
                                     partial(SimpleHTTPRequestHandler, directory="mobile/dist"))
        if run_api:
            Thread(target=server.serve_forever, daemon=True).start()
        else:
            server.serve_forever()
    if run_api:
        uvicorn.run("backend.main:app", host="127.0.0.1", port=8000, access_log=False, proxy_headers=False, limit_concurrency=64)
