"""Run a small reproducible HTTP exercise against a disposable Lean database."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from urllib.parse import urlsplit
from statistics import median
from time import perf_counter
from uuid import uuid4

import httpx


def worker(config, credentials):
    timings = []
    with httpx.Client(base_url=config.url.rstrip("/") + "/v2/", timeout=25) as client:
        def request(method, path, **kwargs):
            start = perf_counter()
            result = client.request(method, path, **kwargs)
            timings.append((perf_counter() - start) * 1000)
            result.raise_for_status()
            return result.json() if result.content else None

        session = request("POST", "auth/login", json=credentials)
        client.headers["Authorization"] = "Bearer " + session["token"]
        post = request("POST", "posts", data={"text": "Тест", "request_id": str(uuid4())})
        for _ in range(config.rounds):
            request("GET", "posts")
            request("GET", "people?q=Пров")
            request("PUT", f"posts/{post['id']}/like")
            request("POST", f"posts/{post['id']}/comments", json={"text": "Тест", "request_id": str(uuid4())})
            request("DELETE", f"posts/{post['id']}/like")
        request("DELETE", "auth/session")
    return timings


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="Test API root without /v2")
    parser.add_argument("--users", type=int, default=5)
    parser.add_argument("--rounds", type=int, default=3)
    parser.add_argument("--disposable", action="store_true", required=True,
                        help="Confirms that test data may be written")
    config = parser.parse_args()
    url = urlsplit(config.url)
    if url.scheme != "https" and not (url.scheme=="http" and url.hostname=="127.0.0.1"):
        parser.error("Use HTTPS or the local loopback server")
    accounts = json.loads(os.environ["LEAN_TEST_ACCOUNTS"])
    if len(accounts) < config.users:
        parser.error("Set one disposable test account per user")
    start = perf_counter()
    with ThreadPoolExecutor(config.users) as pool:
        results = sorted(t for batch in pool.map(worker, [config] * config.users, accounts) for t in batch)
    print(f"requests={len(results)}, elapsed={perf_counter()-start:.2f}s, "
          f"p50={median(results):.1f}ms, p95={results[int(.95*len(results))]:.1f}ms")
