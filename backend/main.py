import json
import logging
import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from psycopg import DataError

from . import auth, social
from .models import Error
from .limits import RequestLimits

docs = os.getenv("LEAN_LOCAL_DOCS") == "1"
app = FastAPI(title="Lean", version="2.0.0", redoc_url=None,
              docs_url="/docs" if docs else None,
              openapi_url="/openapi.json" if docs else None)
app.add_middleware(RequestLimits)
app.add_middleware(
    CORSMiddleware, allow_origins=os.getenv("WEB_ORIGINS", "http://localhost:8081,http://127.0.0.1:8081").split(","),
    allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(RequestValidationError)
@app.exception_handler(DataError)
def invalid(request: Request, exc):
    return JSONResponse({"detail": "Проверьте заполнение полей"}, 422)


@app.exception_handler(Exception)
def unavailable(request: Request, exc):
    logging.error("API error: %s", type(exc).__name__)
    return JSONResponse({"detail": "Сервер временно недоступен"}, 500)


@app.get("/health")
def health(db: auth.DB) -> dict[str, str]:
    db.execute("SELECT id FROM users LIMIT 1")
    return {"status": "ok"}


for router in [auth.router, social.router]:
    app.include_router(router, prefix="/v2", responses={
        status: {"model": Error} for status in (400, 401, 404, 408, 413, 415, 422, 429, 500, 503)
    })


if __name__ == "__main__":
    Path(__file__).with_name("openapi.json").write_text(
        json.dumps(app.openapi(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
