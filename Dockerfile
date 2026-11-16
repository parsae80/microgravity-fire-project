FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Install dependencies first so they're cached between builds
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

# App code and data
COPY backend/ backend/
COPY data/ data/

# Cloud Run sets $PORT (8080 by default)
CMD exec uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8080}
