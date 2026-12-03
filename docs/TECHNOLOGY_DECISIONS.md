# TutorGrid — Consolidated Technology Decision Register

**Canonical Sources:** [`docs/MASTER_BLUEPRINT.md`](./MASTER_BLUEPRINT.md) (§§23–24) and [`docs/ADR/`](./ADR/)  
**Status Legend:**
- **Confirmed** — Explicitly approved by the product owner.
- **Recommended** — Technical recommendation not yet explicitly approved.
- **Open** — Requires explicit product-owner decision before implementation.
- **Future** — Confirmed long-term capability, deferred beyond initial MVP slices.

---

## 1. Confirmed & Active Technology Decisions (With Source Provenance)

| Area | Technology / Direction | Status | Source | ADR |
|---|---|---|---|---|
| **Backend Architecture** | Modular monolith (extract services only when justified) | Confirmed | Master Blueprint §17.1, §23; ADR 0001 | [`ADR 0001`](./ADR/0001-approved-stack-and-mvp.md) |
| **Repository Strategy** | Single monorepo | Confirmed | Master Blueprint §17.4, §23 | [`ADR 0001`](./ADR/0001-approved-stack-and-mvp.md) |
| **Task Runner** | `Taskfile.yml` (go-task / `task`); no `Makefile` or `scripts/` | Confirmed | Explicit Product-Owner Decision (2026-11-25) | — |
| **Backend Language & HTTP** | Go + Echo | Confirmed | Master Blueprint §17.2, §23; ADR 0001 | [`ADR 0001`](./ADR/0001-approved-stack-and-mvp.md) |
| **Primary Database** | PostgreSQL (relational + selective JSONB) | Confirmed | Master Blueprint §11, §23; ADR 0001 | [`ADR 0001`](./ADR/0001-approved-stack-and-mvp.md) |
| **DB Access & Migrations** | `pgx/v5` (`pgxpool`) + `tern` *(supersedes Bun + Goose)* | Confirmed | Explicit Product-Owner Decision (2026-11-27); ADR 0005 | [`ADR 0005`](./ADR/0005-go-boilerplate-pgx-tern-asynq-newrelic.md) |
| **Multi-Tenancy & Isolation** | Shared DB/schema + `tenant_id`, Go authz + PostgreSQL RLS (dedicated DB later if needed) | Confirmed | Master Blueprint §6.4, §11.6, §23 | [`ADR 0002`](./ADR/0002-embedded-limen-oauth-and-rls-tenancy.md) *(Proposed)* |
| **Authentication** | Limen (`github.com/thecodearcher/limen`) — Google & GitHub OAuth only; no email/password | Confirmed | Master Blueprint §6.1, §23; ADR 0001 | [`ADR 0002`](./ADR/0002-embedded-limen-oauth-and-rls-tenancy.md) *(Proposed)* |
| **Authorization** | RBAC + resource-level permissions (backend authoritative) | Confirmed | Master Blueprint §6.3, §23; ADR 0001 | [`ADR 0002`](./ADR/0002-embedded-limen-oauth-and-rls-tenancy.md) *(Proposed)* |
| **Frontend Framework & Tooling** | React + Vite + responsive web | Confirmed | Master Blueprint §17.3, §23; ADR 0001 | [`ADR 0004`](./ADR/0004-frontend-ui-and-toolchain.md) *(Proposed)* |
| **UI Component System** | `shadcn/ui` | Confirmed | Master Blueprint §17.3, §23 | [`ADR 0004`](./ADR/0004-frontend-ui-and-toolchain.md) *(Proposed)* |
| **React 19, TypeScript, Tailwind CSS v4** | React 19 + TypeScript + `@tailwindcss/vite` | Recommended / Pending ADR Sign-Off | Selected in Slice 1 `/grill-me` (2026-11-25); Master Blueprint §17.3/§24 requires explicit ADR | [`ADR 0004`](./ADR/0004-frontend-ui-and-toolchain.md) *(Proposed)* |
| **Cache & Ephemeral State** | Redis (cache-aside, rate limiting, temporary classroom state, Centrifugo broker) | Confirmed | Master Blueprint §12, §23; ADR 0001 | [`ADR 0001`](./ADR/0001-approved-stack-and-mvp.md) |
| **Application Realtime** | Centrifugo (backend-authorized channels; never replaces LiveKit) | Confirmed | Master Blueprint §7, §23; ADR 0001 | [`ADR 0001`](./ADR/0001-approved-stack-and-mvp.md) |
| **Video / Audio / WebRTC** | **LiveKit** (mandatory; LiveKit Cloud initially, Hetzner Cloud candidate for later self-hosting) | Confirmed | Master Blueprint §8, §23; ADR 0001 | [`ADR 0001`](./ADR/0001-approved-stack-and-mvp.md) |
| **Object Storage (All Environments)** | Backblaze B2 exclusively (S3-compatible API, direct presigned PUT/GET; MinIO removed from dev & CI; separate private dev & test buckets) | Confirmed | Master Blueprint §9.1–9.3, §23; Explicit PO Decision (2026-11-28) | [`ADR 0003`](./ADR/0003-direct-s3-b2-presigned-storage.md) |
| **Jobs & Background Queues** | **NATS JetStream** (single durable job & event system; supersedes Asynq from ADR 0005; Redis strictly cache/rate-limits/Centrifugo) | Confirmed | Master Blueprint §12, §23; Explicit PO Decision (2026-11-28) | [`ADR 0006`](./ADR/0006-nats-jetstream-durable-jobs.md) |
| **API Architecture** | Hybrid REST + OpenAPI (URL major versions) + selective internal gRPC | Confirmed | Master Blueprint §16, §23; ADR 0001 | [`ADR 0001`](./ADR/0001-approved-stack-and-mvp.md) |
| **Whiteboard & Rendering Architecture** | 100% MIT multi-engine architecture behind TutorGrid-owned canonical JSON schemas (`whiteboard-core`): **Konva.js + `react-konva` v19** (+ `perfect-freehand`, `roughjs`, synced DOM overlay) for the Whiteboard Engine, **PixiJS v8** for animated Activity/Game Engine scenes, **Fabric.js v6** reserved strictly as a future specialist SVG/Image Studio (`tldraw` permanently removed). | Confirmed | Explicit Product-Owner Decision (2026-11-30); ADR 0008 | [`ADR 0008`](./ADR/0008-whiteboard-core-renderers-and-collaboration.md) |
| **Collaboration & CRDT Core** | Reusable **Go-Authoritative Collaboration Core** (`internal/collab`) with domain-specific command semantics (Hybrid Op-CRDT for board geometry/style, idempotent events for activity answers, authoritative permission transitions, validated activity state machines) over Centrifugo + Redis + PostgreSQL ops/snapshots; isolated text CRDT deferred unless classroom usage proves need. | Confirmed | Explicit Product-Owner Decision (2026-11-30); ADR 0008 | [`ADR 0008`](./ADR/0008-whiteboard-core-renderers-and-collaboration.md) |
| **Educational Visual & Literacy Toolkit** | MIT companion libraries in `whiteboard-education`: `roughjs`, `perfect-freehand`, `compromise` (+ syllables), `microsoft/fluentui-emoji`, Web Speech API (`speechSynthesis`), plus existing KaTeX (`trust: false`) & Tiptap. | Confirmed | Explicit Product-Owner Decision (2026-11-30); ADR 0008 | [`ADR 0008`](./ADR/0008-whiteboard-core-renderers-and-collaboration.md) |
| **Media Processing** | Hybrid self-managed (FFmpeg, LibreOffice, Go libraries) via async NATS workers | Confirmed (Future) | Master Blueprint §9.5 | — |
| **Search** | PostgreSQL initially; **Elasticsearch** when search needs exceed PG | Confirmed (Future) | Master Blueprint §13, §23 | — |
| **Analytics** | PostgreSQL initially; **ClickHouse** + NATS/Redis/Centrifugo real-time pipeline as volume grows | Confirmed (Future) | Master Blueprint §14, §23 | — |
| **Hosting & Delivery** | Docker initially (K8s later if justified), Northflank preferred candidate, GitHub Actions, GHCR, Terraform, Cloudflare DNS/CDN | Confirmed direction (validate Northflank) | Master Blueprint §18, §23; ADR 0001 | [`ADR 0001`](./ADR/0001-approved-stack-and-mvp.md) |
| **Secrets Management** | Northflank secrets initially; Vault later if justified | Confirmed direction | Master Blueprint §18.5, §23 | — |
| **Observability** | New Relic APM + Zerolog *(supersedes OTel/Prometheus/Grafana/Sentry)* | Confirmed | Explicit Product-Owner Decision (2026-11-27); ADR 0005 | [`ADR 0005`](./ADR/0005-go-boilerplate-pgx-tern-asynq-newrelic.md) |
| **Transactional Email** | Resend (`resend-go/v2`) | Confirmed | Explicit Product-Owner Decision (2026-11-27); ADR 0005 | [`ADR 0005`](./ADR/0005-go-boilerplate-pgx-tern-asynq-newrelic.md) |
| **Lesson Studio Editor & Math** | TutorGrid-owned typed JSON blocks + **Tiptap** (ProseMirror JSON) + **KaTeX** (`OD-06` resolved, `trust: false`) + `prism-react-renderer` | Confirmed | Explicit Product-Owner Decision (2026-11-28); ADR 0007 | [`ADR 0007`](./ADR/0007-lesson-studio-document-model-tiptap-katex.md) |

---

## 2. Open & Recommended Decisions (Do NOT Treat as Confirmed)

| ID | Topic | Status | Source / Notes | Decision Needed Before |
|---|---|---|---|---|
| **OD-01** | **Initial & Long-Term Whiteboard Renderer** | **Confirmed (`ADR 0008`)** | **Konva.js + `react-konva` v19** (MIT) sole core Whiteboard renderer; **PixiJS v8** (MIT) for Activity/Game runtime; **Fabric.js v6** (MIT) reserved for future specialist SVG/Image Studio. | Resolved |
| **OD-02** | **Commercial `tldraw` Licensing** | **Closed / Removed (`ADR 0008`)** | `tldraw` permanently removed from TutorGrid architecture and docs in favor of 100% MIT rendering stack. | Resolved |
| **OD-03** | **Whiteboard CRDT & Collaboration Architecture** | **Confirmed (`ADR 0008`)** | Reusable **Go-Authoritative Collaboration Core** with Hybrid Op-CRDT (Add-Wins Set + per-field HLC LWW + Fractional Indexing) + domain-specific educational command semantics over Centrifugo, Redis, and PostgreSQL ops/snapshots. | Resolved |
| **OD-04** | **Learner Guest Access** | **Confirmed (2026-11-30)** | Scoped, short-lived, revocable classroom invite tokens for guest learners + full Limen OAuth accounts for workspace teachers/members. | Resolved |
| **OD-05** | **LiveKit Learner Media Defaults & Permissions** | **Confirmed (2026-11-30)** | Learners join LiveKit classrooms with mic/camera/screen share disabled by default; teacher grants/revokes media permissions server-side. | Resolved |
| **OD-06** | **Math / Equation Renderer** | **Confirmed (`ADR 0007`)** | **KaTeX** (`trust: false`, `throwOnError: false`) approved 2026-11-28 for Phase 2 Lesson Studio. | Resolved |
| **OD-07** | **Pilot Concurrency Profile** | **Confirmed (`ADR 0009`)** | Early Pilot Cohort (100–300 users): **15 concurrent live boards × 15 participants** (225 peak concurrent users, ~40 whiteboard ops/sec + ~60 activity submits/sec; 2 vCPU / 4 GB RAM VPS). | Resolved |
| **OD-08** | **MVP Starter Activity Template List** | **Confirmed (2026-12-02)** | 5 declarative types approved & shipped in Phase 5: `quick_quiz` (DOM + KaTeX), `sort_match` (PixiJS v8), `fill_blank` (DOM cloze + tolerance), `memory_match` (PixiJS v8), and `diagram_label` (5 SVG STEM presets + B2 custom image hotspots), across 3 gameplay modes (`classic_focus`, `live_arena`, `mastery_summit`). | Resolved |
| **OD-09** | **External Partner OIDC/SSO** | **Open (Future)** | Master Blueprint §6.5, §24 #5. Exact provider support and timing open. | Phase 4+ / Partner API |
| **OD-10** | **Production Hosting Provider** | **Confirmed (`ADR 0009`)** | **Pxxl App** replaces Northflank: Frontend as Pxxl Static App (`app.<domain>`) + Backend/PG/Redis/NATS/Centrifugo/Caddy Docker stack on a Pxxl-linked Linux VPS (`api.<domain>`, `ws.<domain>`) behind Cloudflare DNS. | Resolved |
| **OD-11** | **Real Backblaze B2 Staging Verification** | **Open** | Master Blueprint §9.4, §24 #10. MinIO alone is insufficient; must test real B2 presigned URL + CORS in staging. | Before Staging/Prod deploy |
| **OD-12** | **AI Provider, White-Label Packaging, Retention Periods, Search Mappings, Partner SDK** | **Open (Future)** | Master Blueprint §24 #13–18. Long-term capabilities; policy/commercial design deferred. | Post-MVP phases |
