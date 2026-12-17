import asyncio
from threading import BoundedSemaphore

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse


class RequestLimits:
    """Bound input before JSON/multipart parsing, including chunked requests."""
    def __init__(self, app):
        self.app = app
        self.uploads = BoundedSemaphore(4)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def respond(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Cache-Control"] = "private, no-store"
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "no-referrer"
                headers["X-Frame-Options"] = "DENY"
                if scope["path"] != "/docs":
                    headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
            await send(message)

        async def reject(status, detail):
            await JSONResponse({"detail": detail}, status)(scope, receive, respond)

        upload = (scope["method"], scope["path"]) in {
            ("POST", "/v2/posts"), ("PUT", "/v2/me/avatar")}
        maximum = 6_000_000 if upload else 32768
        headers = Headers(scope=scope)
        length = headers.get("content-length", "0")
        if not length.isascii() or not length.isdecimal() or len(length) > 10:
            return await reject(400, "Некорректный размер")
        if int(length) > maximum:
            return await reject(413, "Запрос слишком большой")
        if scope["method"] not in {"PUT", "POST", "PATCH"}:
            return await self.app(scope, receive, respond)
        if upload and not self.uploads.acquire(False):
            return await reject(503, "Сервер занят. Повторите позже")
        try:
            body = bytearray()
            try:
                async with asyncio.timeout(30):
                    while True:
                        msg = await receive()
                        if msg["type"] == "http.disconnect":
                            return
                        body.extend(msg.get("body", b""))
                        if len(body) > maximum:
                            return await reject(413, "Запрос слишком большой")
                        if not msg.get("more_body"):
                            break
            except TimeoutError:
                return await reject(408, "Истекло время загрузки")

            async def replay():
                nonlocal body
                if body is None:
                    return await receive()
                data, body = bytes(body), None
                return {"type": "http.request", "body": data, "more_body": False}

            await self.app(scope, replay, respond)
        finally:
            if upload:
                self.uploads.release()
