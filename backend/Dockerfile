FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py backend/
COPY migrations backend/migrations
USER 10001
CMD ["sh", "-ec", "exec python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --no-access-log --limit-concurrency 128"]
