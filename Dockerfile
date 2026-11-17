FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Install dependencies first so they're cached between builds
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

# Copy all code (ai_engine, scientific_tools, backend, data, ...)
# .dockerignore keeps out the frontend, .venv, .git, etc.
COPY . .

CMD exec uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8080}
