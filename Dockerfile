# Build the single-page frontend once, then serve it from the FastAPI process.
FROM node:20-alpine AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_HOST=0.0.0.0 \
    APP_PORT=8000 \
    DATABASE_URL=sqlite:////data/drainage.db
WORKDIR /app/backend
COPY backend/pyproject.toml ./
COPY backend/app ./app
RUN pip install --no-cache-dir . \
    && useradd --system --uid 10001 --create-home drainage \
    && mkdir /data \
    && chown -R drainage:drainage /app /data
COPY --from=frontend-build /build/frontend/dist /app/frontend/dist
USER drainage
EXPOSE 8000
CMD ["python", "-m", "app"]
