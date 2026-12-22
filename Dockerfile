FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json next.config.mjs postcss.config.mjs ./
COPY app/ app/
COPY public/ public/
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_ORBIT_HOSTED=1
RUN npm run build && \
    for route in profile resumes autofill technical-jobs sales-jobs applications applied-jobs expired calendar analytics activity settings job; do \
      test -f "out/${route}/index.html" && test -f "out/${route}/index.txt" || exit 1; \
    done

FROM python:3.13-slim-bookworm
WORKDIR /srv/orbit
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 TOKENIZERS_PARALLELISM=false \
    ALLOW_SIGNUP=0 ORBIT_LOCAL_APPLY=0 SECURE_COOKIE=1
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core ca-certificates libgomp1 \
    && rm -rf /var/lib/apt/lists/* && useradd -m -u 10001 orbit
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ backend/
COPY extension/ extension/
RUN python backend/model_setup.py
COPY --from=frontend /build/out out/
USER orbit
EXPOSE 10000
CMD ["sh", "-c", "exec python -m uvicorn backend.hosted:create_app --factory --host 0.0.0.0 --port ${PORT:-10000} --workers 1 --no-access-log"]
