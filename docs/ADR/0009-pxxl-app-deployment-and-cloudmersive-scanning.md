# ADR 0009: Pxxl App Deployment Topology, Cloudmersive Malware Scanning & Pilot Concurrency Profile

- **Status:** Accepted (2026-12-02)
- **Supersedes:** Hosting candidate section of `ADR 0001` (Northflank) and resolves `OD-07`, `OD-10`, and the deferred scanner implementation note in `ADR 0003` / `ADR 0007`.

## Context
TutorGrid is entering Phase 6 (Pilot Hardening & Operational Readiness) for the first 1,000-user horizon. We must lock in:
1. Production hosting and deployment architecture (`OD-10`) replacing the earlier Northflank candidate.
2. A real, non-mocked malware-scanning gate (`ADR 0003` / `ADR 0007`) for teacher-uploaded reference files (`PDF`, `PPT/PPTX`, images) before learner delivery.
3. An explicit pilot concurrency target (`OD-07`) to govern load testing, PostgreSQL/Redis connection pooling, and VPS sizing.

## Decision

### 1. Hosting & Deployment Topology — Pxxl App (Replaces Northflank)
- **Frontend (`apps/frontend`):** Deployed as a **Pxxl Static App** (`apps/frontend/pxxl.toml` + `apps/frontend/public/_redirects` SPA fallback), served at `https://app.<domain>` behind Cloudflare DNS.
- **Backend & Stateful/Realtime Stack:** Deployed via Docker (`deployments/docker-compose.prod.yml`) on a **Linux VPS linked to Pxxl App** (initial pilot sizing: **2 vCPU / 4 GB RAM**):
  - `backend` (`apps/backend/Dockerfile`, Go 1.25 Alpine multi-stage image bundling both `tutorgrid` and `migrate` binaries).
  - `postgres` (`postgres:16-alpine`, private internal Docker network only, preserving dual `tutorgrid_migrator` + `tutorgrid_app` `FORCE ROW LEVEL SECURITY` roles).
  - `redis` (`redis:7-alpine`, private internal Docker network only, password-authenticated, bounded memory).
  - `nats` (`nats:2.10-alpine`, private internal Docker network only, JetStream enabled with persistent `/data` volume and token authentication).
  - `centrifugo` (`centrifugo/centrifugo:v5`, Redis-backed, strict origin allowlist, proxied at `wss://ws.<domain>/connection/websocket`).
  - `caddy` (`caddy:2-alpine`, ports `80`/`443` only, automatic TLS termination for `api.<domain>` → `backend:8080` and `ws.<domain>` → `centrifugo:8000`).
- **Domain & Cookie Policy:** Frontend (`app.<domain>`), API (`api.<domain>`), and Realtime (`ws.<domain>`) share the same root domain on **Cloudflare DNS** so Limen HttpOnly OAuth cookies work cleanly with `SameSite=Lax; Secure; HttpOnly` and optional parent `TUTORGRID_AUTH.COOKIE_DOMAIN` across Chrome, Safari, and Firefox.

### 2. Real Malware Scanning Gate — Cloudmersive Virus Scan API
- **Why Cloudmersive:** Self-hosted ClamAV consumes ~1.5–2 GB RAM on a 4 GB pilot VPS, and VirusTotal's free public API prohibits commercial SaaS usage. **Cloudmersive Virus Scan API** (`POST https://api.cloudmersive.com/virus/scan/file`) provides synchronous single-request scanning up to 25 MB (matching TutorGrid's `MaxResourceSizeBytes`) with zero VPS RAM overhead.
- **Pipeline:** `CompleteResourceUpload` publishes a durable NATS JetStream job (`resource.scan`). The Go worker streams the uploaded object directly from Backblaze B2 (`GetObjectStream`, capped at 25 MB) into Cloudmersive and updates `public.resources.malware_scan_status` to `clean`, `infected`, or `failed` (with JetStream retry on transient 5xx).
- **Fail-Closed Enforcement:**
  - `infected` files are blocked for **all users** (`403 RESOURCE_INFECTED`) and quarantined with structured audit logging.
  - `pending` / `failed` files are blocked for **learners** (`403 RESOURCE_SCAN_PENDING`) when `TUTORGRID_SCANNER.ENFORCE_LEARNER_CLEAN_GATE=true` (mandatory default in `staging`/`production`). Teachers/admins can inspect their own pending uploads and trigger manual re-scans (`POST /api/v1/resources/:id/rescan`).

### 3. Pilot Concurrency Profile (`OD-07` Resolved)
- **Early Pilot Cohort Target (100–300 active users):**
  - **15 concurrent live boards × 15 participants** (**225 peak concurrent WebSocket/collab users**).
  - **~40 whiteboard ops/sec** + **~60 activity step/response submissions/sec**.
  - Verified via automated Go concurrency, reconnect seq-gap catch-up, and duplicate submission idempotency benchmarks (`phase6_pilot_hardening_test.go`).

## Consequences
- Northflank is formally retired from TutorGrid's approved stack; **Pxxl App** (Static App + Linked Linux VPS) + Cloudflare DNS + Caddy auto-TLS is the canonical pilot/production deployment model.
- Staging/production deployments must supply a real `TUTORGRID_SCANNER.CLOUDMERSIVE_API_KEY`; local `development` gracefully logs a warning when unset so local authoring does not block without a scanner key.
- Daily encrypted `pg_dump` backups to a dedicated Backblaze B2 backup bucket and tested restore procedures on `tutorgrid_test` establish a 24h RPO / 24h RTO operational baseline.
