# TutorGrid Circle — Operations, Deployment & Recovery Runbook (ADR 0009)

> **Target Architecture:** Pxxl App Static Site (`apps/frontend`) + Pxxl-linked Linux VPS Docker stack (`deployments/docker-compose.prod.yml`) behind Cloudflare DNS + Caddy Auto-TLS.
> **Pilot Capacity Profile (`OD-07`):** 15 concurrent live boards × 15 participants (225 peak concurrent WebSocket/collab users, ~40 whiteboard ops/sec, ~60 activity submits/sec) on a **2 vCPU / 4 GB RAM VPS** (upgrade to 4 vCPU / 8 GB RAM as cohort approaches 1,000 users).

---

## 1. Domain & Cloudflare DNS Setup
Configure three records under the **same root domain** so Limen HttpOnly OAuth cookies (`SameSite=Lax; Secure; HttpOnly`) work reliably across Chrome, Safari, and Firefox:

| Hostname | Target | Cloudflare Proxy | Purpose |
|---|---|---|---|
| `app.<domain>` | Pxxl Static App CNAME/A | Proxied (Orange) or DNS-only per Pxxl instructions | React/Vite SPA (`apps/frontend`) |
| `api.<domain>` | Linux VPS Public IPv4 (`A`) | **DNS-Only (Grey)** during initial Caddy ACME TLS issuance, or **Full (Strict)** once cert is active | Go + Echo API (`backend:8080`) |
| `ws.<domain>` | Linux VPS Public IPv4 (`A`) | **Full (Strict)** with WebSockets ON | Centrifugo v5 WebSockets (`centrifugo:8000`) |

Configure OAuth callback URLs in Google Cloud Console & GitHub OAuth App:
- Google: `https://api.<domain>/auth/oauth/google/callback`
- GitHub: `https://api.<domain>/auth/oauth/github/callback`

---

## 2. Frontend Deployment on Pxxl App (Static App)
1. In the **Pxxl App** dashboard, connect your GitHub repository and create a **Static App**:
   - **Root Directory:** `apps/frontend` (reads `apps/frontend/pxxl.toml` and `apps/frontend/public/_redirects`).
   - **Install Command:** `bun install --frozen-lockfile`
   - **Build Command:** `bun run build`
   - **Output Directory:** `dist`
2. Set the build environment variable in Pxxl App:
   - `VITE_API_URL=https://api.<domain>`
3. Attach custom domain `app.<domain>`.

---

## 3. Backend Stack Deployment on Pxxl-Linked Linux VPS
1. Provision a Linux VPS (Ubuntu 24.04 LTS, **2 vCPU / 4 GB RAM / 40+ GB SSD**), install Docker Engine + Docker Compose plugin, and link the server in **Pxxl App** (`pxxl servers`).
2. Firewall rules (UFW): allow **only** `22/tcp` (SSH), `80/tcp`, `443/tcp`, and `443/udp` (HTTP/3). Never expose PostgreSQL (`5432`), Redis (`6379`), NATS (`4222`/`8222`), or Centrifugo API (`8000`) publicly.
3. Clone the repository on the VPS, copy `.env.production.example` to `deployments/.env.prod` (`chmod 600 deployments/.env.prod`), and populate all real credentials (generate 32+ byte random values via `openssl rand -hex 32`).
4. Build, migrate forward-only, and launch:
   ```bash
   cd deployments
   docker compose --env-file .env.prod -f docker-compose.prod.yml build backend
   docker compose --env-file .env.prod -f docker-compose.prod.yml up -d postgres redis nats centrifugo
   # Run forward-only tern migrations using the built-in migrate binary:
   docker compose --env-file .env.prod -f docker-compose.prod.yml run --rm backend /usr/local/bin/migrate
   # Start API + Caddy auto-TLS:
   docker compose --env-file .env.prod -f docker-compose.prod.yml up -d backend caddy
   ```
5. Verify probes:
   - `curl -sf https://api.<domain>/healthz` → `200 OK`
   - `curl -sf https://api.<domain>/readyz` → `200 OK` with `database: healthy`, `redis: healthy`, `nats: healthy`
   - `curl -sf https://ws.<domain>/health` → `200 OK`
   - `curl -sI https://ws.<domain>/api` → **`403 Forbidden`** (Caddy blocks external access to Centrifugo's server API).

---

## 4. Backblaze B2 Staging CORS & Malware Gate Verification (`OD-11`)
Apply the following S3-compatible CORS rule to your staging & production Backblaze B2 bucket (strictly scoped to `https://app.<domain>`):
```json
[
  {
    "corsRuleName": "tutorgrid-browser-direct-upload",
    "allowedOrigins": ["https://app.yourdomain.com"],
    "allowedOperations": ["s3_put", "s3_get", "s3_head"],
    "allowedHeaders": ["content-type", "content-length"],
    "exposeHeaders": ["etag"],
    "maxAgeSeconds": 3600
  }
]
```
**Verification checklist:**
1. Upload a valid PDF via `/resources` from `https://app.<domain>` → verify HTTP `200` direct PUT to B2, `/complete` returns `200`, and `malware_scan_status` transitions `pending → clean` via Cloudmersive.
2. As a workspace learner, confirm downloading a `pending` resource returns `403`, and downloading a `clean` resource returns a signed `Content-Disposition: attachment` URL.
3. Upload an EICAR test file (in staging only) → confirm Cloudmersive transitions `malware_scan_status` to `infected` and **both** teachers and learners receive `403` on download.

---

## 5. Automated Backup & Tested Restore (RPO 24h / RTO 24h)
Schedule a daily encrypted `pg_dump` cron job on the VPS writing to a separate private Backblaze B2 backup bucket (`tutorgrid-pg-backups`):
```bash
# Daily 02:00 UTC backup (custom format, compressed)
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
docker compose --env-file /opt/tutorgrid/deployments/.env.prod \
  -f /opt/tutorgrid/deployments/docker-compose.prod.yml \
  exec -T postgres pg_dump -U tutorgrid_migrator -d tutorgrid -Fc \
  | gzip -9 > "/var/backups/tutorgrid/tutorgrid_${STAMP}.dump.gz"
# Upload encrypted archive to Backblaze B2 backup bucket (rclone or aws s3 cp --endpoint-url)
# Prune local backups older than 7 days; retain 30 days in B2 lifecycle rules.
```
**Local / CI Restore Rehearsal (`tutorgrid_test` ONLY — never dev `tutorgrid`):**
- Run `task db:backup:test` followed by `task db:restore:test` to verify end-to-end dump + clean restore parity against `tutorgrid_test`.
- **CRITICAL SECURITY RULE:** Always run `pg_restore --clean --if-exists` **WITHOUT `--no-owner` or `--no-privileges`** AND immediately run `deployments/postgres/post-restore-acls.sql` so PostgreSQL preserves `tutorgrid_reconcile_definer` ownership and revokes `ALTER DEFAULT PRIVILEGES` `UPDATE, DELETE` grants on immutable `lesson_versions`, `whiteboard_versions`, and `activity_versions` tables.

---

## 6. Deployment Rollback Rehearsal
- **Database migrations are strictly forward-only in staging/production.** Always tag the previous backend Docker image before building a new release:
  ```bash
  docker tag tutorgrid-backend:latest tutorgrid-backend:previous
  ```
- **Application Rollback (< 60s):**
  1. On VPS: `TUTORGRID_BACKEND_IMAGE=tutorgrid-backend:previous docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --no-build backend`
  2. On Pxxl App dashboard: click **Rollback** on the Frontend Static App to the previous verified deployment.
  3. Verify `https://api.<domain>/readyz` returns `200 OK`.

---

## 7. Observability & Alerting (New Relic APM + Zerolog)
Configure these pilot alert conditions in New Relic APM (`TutorGrid-Production`):
- **API 5xx Error Rate:** `> 2%` over 5 minutes → Critical alert.
- **API p95 Latency:** `> 750 ms` over 5 minutes → Warning alert.
- **Readiness Probe Failure:** Synthetic monitor on `https://api.<domain>/readyz` failing 2 consecutive checks → Critical alert.
- **Security / Quarantine Log Alert:** Zerolog log match on `"SECURITY: resource quarantined as infected"` or `"rate limit exceeded"` spike → Security notification.
- **VPS Disk & Memory:** Disk usage `> 80%` or RAM `> 85%` (monitored via Pxxl App server metrics / New Relic Infrastructure).
