# TutorGrid — Antigravity Project Constitution

## Mission
Build TutorGrid as a teaching and learning creation-and-delivery platform. TutorGrid is not an LMS, school administration system, tutor CRM, or generic video-meeting clone. Its core product is the Lesson Studio, Whiteboard Engine, and Educational Activity/Game Engine, delivered through Live Classroom and available standalone or embedded.

## Source of truth
Before changing code, read `docs/MASTER_BLUEPRINT.md`, `docs/PRODUCT_CONSTITUTION.md`, `docs/PRODUCT_CAPABILITY_MAP.md`, `docs/MVP_SCOPE.md`, `docs/PRODUCT_SPEC.md`, `docs/ARCHITECTURE.md`, and `docs/TECHNOLOGY_DECISIONS.md`. For the task's module, read the relevant `.agents/rules/*.md` file and existing ADRs in `docs/ADR/`. Existing code and tests are evidence of implementation, not permission to change product decisions.

## Non-negotiable product rules
1. Do not invent, remove, simplify, or materially reinterpret product requirements. If a requirement is unclear or conflicts with a source document, stop and ask one focused question or propose an ADR; do not silently decide.
2. MVP and the first 1,000 users are the planning horizon. Do not implement speculative enterprise-scale infrastructure, microservices, Kubernetes, multi-region systems, or advanced AI unless explicitly approved.
3. TutorGrid's three product engines are first-class: Lesson Studio, Whiteboard Engine, and Educational Activity/Game Engine. Live Classroom integrates them; it does not replace them.
4. Support Pre-K through Grade 12, all major subjects, and flexible curriculum. Avoid childish visual treatment for older learners.
5. Lessons can be created in TutorGrid and eventually through external APIs. Standalone and embedded distribution share the same underlying domain model.
6. Uploaded PDF/PowerPoint files remain attached reference materials; do not silently convert them into editable lesson content.
7. AI is future scope. Do not add AI-generated content or AI infrastructure to MVP without approval.
8. Teacher-prepared lesson content and live classroom session state must be separate. A classroom pins a published lesson version; live changes must not overwrite the source lesson.
9. Tenant boundaries and backend authorization are required from the first release. Never trust frontend-only permissions.
10. Never execute arbitrary teacher-uploaded code in a learner's browser/classroom. Activities use controlled components and configuration.

## Approved stack (do not substitute without an approved ADR — updated by ADR 0005)
- Frontend: React + Vite + `shadcn/ui`; responsive web in `apps/frontend` (Turborepo monorepo).
- Backend: Go + Echo, modular monolith in `apps/backend` (Clean Architecture from `sriniously/go-boilerplate`).
- Data: PostgreSQL, `pgx/v5` (`pgxpool`) for data access, `tern` migrations (per `ADR 0005`).
- Authentication: Limen (`github.com/thecodearcher/limen`); Google and GitHub OAuth; no email/password login (replaced Clerk).
- Authorization: RBAC plus resource-level permissions; tenant-aware backend checks and PostgreSQL RLS as defense in depth.
- Cache & Ephemeral Coordination: Redis (cache, rate limiting, ephemeral session coordination, Centrifugo broker).
- Durable Background Jobs & Events: NATS JetStream (`github.com/nats-io/nats.go`, per `ADR 0006`; supersedes Asynq from `ADR 0005`).
- Application realtime & collaboration: Centrifugo + reusable **Go-Authoritative Collaboration Core** (`internal/collab`) with Hybrid Op-CRDT and domain-specific educational command semantics (`ADR 0008`).
- Whiteboard & visual rendering (`ADR 0008`, 100% MIT): **Konva.js + `react-konva` v19** (+ `perfect-freehand`, `roughjs`, camera-synced React DOM overlay) as sole core Whiteboard renderer behind `whiteboard-core` (with conformance tests & benchmarks); **PixiJS v8** for animated Activity/Game Engine scenes; **Fabric.js v6** reserved strictly as a future specialist SVG/Image Studio; MIT educational companion stack (`compromise`, `microsoft/fluentui-emoji`, Web Speech API, KaTeX `trust: false`, Tiptap). No dual whiteboard adapters.
- Media: LiveKit (mandatory) — LiveKit Cloud initially; Hetzner Cloud self-hosting is a later evaluation, not MVP.
- Object storage: Backblaze B2 exclusively via S3-compatible abstraction (`aws-sdk-go-v2/service/s3`, per `ADR 0003` — no MinIO in local dev or CI; separate private dev & test buckets; non-HTTPS/localhost/MinIO endpoints rejected in all environments).
- Email: Resend (real `TUTORGRID_INTEGRATION.RESEND_API_KEY` required).
- API: REST + OpenAPI for external/public use; gRPC only where useful internally.
- Hosting & Edge: Pxxl App (React/Vite Static App + Linked Linux VPS Docker stack with Caddy auto-TLS, per `ADR 0009` — replaces Northflank), Cloudflare DNS/CDN, Docker, GitHub Actions, GHCR.
- Malware Scanning: Cloudmersive Virus Scan API via NATS JetStream worker (`TUTORGRID_SCANNER.CLOUDMERSIVE_API_KEY`, fail-closed learner download gate in staging/production, per `ADR 0009`).
- Observability: New Relic APM + Zerolog structured logging (per `ADR 0005`; real `TUTORGRID_OBSERVABILITY.NEW_RELIC.LICENSE_KEY` required).
- Search/analytics: PostgreSQL initially; Elasticsearch and ClickHouse are later growth choices, not required MVP services.

## Engineering behavior
- Work in small, reviewable vertical slices. Do not generate the whole application in one pass.
- First inspect repository state, docs, package scripts, existing patterns and tests. Do not overwrite existing work.
- Before coding, provide: scope, files/modules likely to change, data/API impact, risks, and verification plan. Wait for approval for architectural changes, broad refactors, new infrastructure, dependency changes, or scope expansion.
- Implement only the requested slice. Do not opportunistically refactor unrelated code.
- Prefer the simplest maintainable solution that satisfies documented acceptance criteria and the 1,000-user target.
- No placeholder buttons, fake success states, mock data in production paths, empty handlers, or TODO-only implementations presented as complete.
- Do not claim tests pass unless they were run and the result was observed. If unable to run, state why and give exact commands.
- Update tests, docs, and ADRs when behavior or contracts change.
- Preserve backward compatibility unless the task explicitly authorizes a breaking change.
- Use secure defaults, input validation, authorization checks, bounded resource usage, and clear error handling.
- Never silently confirm unresolved recommendations. Keep unapproved choices (e.g., guest learner access, learner media permission tiers, pilot concurrency targets, full Phase 5 starter activity catalog) explicitly labeled **Open** or **Recommended (Pending Approval)** until explicitly approved.
- Whiteboard & collaboration implementation follows `ADR 0008` (`whiteboard-core` canonical JSON schema, `whiteboard-konva` adapter with conformance tests & benchmarks, decoupled `activity-runtime` with PixiJS v8, reusable Go Collaboration Core, strict Prepared vs. Live Session vs. Learner Workspace isolation). Do not build dual whiteboard adapters or persist renderer-proprietary scene graphs.
- Always ask the engineer for real external inputs—never use dummy links, fake credentials, mock bypasses, or shortcuts. When a task requires a real repository URL, service/endpoint URL, secret link, OAuth callback URL, provider account, API key, or credential, stop and ask for the real input explicitly. Ask directly in chat for real links/URLs; for secrets/credentials, list the exact required environment variable names and ask the engineer to configure the real values in local gitignored `.env` or GitHub/platform secret storage and confirm before proceeding (never commit or print secrets).
- Use `Taskfile.yml` (go-task / `task`) for all local development, migration, test, lint, and build commands. Do not add a `Makefile` or a `scripts/` directory to this repository.
- **Database, Migration & Environment Safety (Non-Negotiable):**
  - Never run down-migrations (`cmd/migrate -to <lower>`), migration rollback/parity checks, `TRUNCATE`, `DROP`, bulk `DELETE`, Redis `FLUSHDB`/`FLUSHALL`, or destructive test suites against the development database (`tutorgrid` / `TUTORGRID_DATABASE_MIGRATION_URL` / `TUTORGRID_DATABASE_URL`), dev Backblaze B2 bucket, or shared dev user state.
  - All migration rollback/parity checks and integration tests MUST target the isolated test database (`tutorgrid_test` via `cmd/migrate -test` / `TUTORGRID_TEST_DATABASE_MIGRATION_URL` & `TUTORGRID_TEST_DATABASE_URL`) and test storage bucket (`TUTORGRID_TEST_STORAGE_*`). Always verify the target database/bucket name ends in `_test` before running any destructive operation.
  - Dev database migrations are strictly **forward-only** (`task migrate:up`). If a rollback or destructive schema/data change is ever needed on a non-`_test` database, stop, state the exact tables/rows affected, and wait for explicit engineer approval before passing `-allow-downgrade`.
  - Never drop, overwrite, or reset existing accounts, sessions, memberships, or workspace content in dev/staging/prod databases without explicit confirmation.
- Backend SQL convention: use `pgx.StrictNamedArgs` with `@snake_case` named parameters across `apps/backend/internal/repository/*` and `apps/backend/internal/database/rls.go` (avoid positional `$1`/`$2` placeholders in Go SQL queries).
- Frontend UI convention: **TutorGrid Graph & Backboard Dual-Theme Design System** (Light Mode default + Dark Mode toggle persisted in `localStorage` under `tg_theme`). Uses clean architectural graph-paper / chalkboard hairline grid surfaces (`.tg-grid-bg`) with **zero full-bleed background photos** behind workspaces or studios:
  - **Light Mode (Daylight Classroom default):** Warm alabaster paper canvas (`#FAFBF9`), crisp white cards (`#FFFFFF`) with `1px` borders (`#E2E7E2`), deep forest-ink text (`#101913`), readable muted ink (`#4F5E54`), confident Botanical Emerald primary accent (`#1B6B46` / `#FFFFFF` ink), and Warm Drafting Ochre secondary accent (`#B87B28`).
  - **Dark Mode (Evening Backboard / Chalkboard toggle):** Crisp obsidian-slate canvas (`#0B100D`), layered sidebar/card surfaces (`#121915` / `#17201B`), hairline borders (`rgba(243,246,244,0.10)`), crisp parchment-white text (`#F3F6F4`), muted sage-slate ink (`#98A79D`), Emerald primary accent (`#2FA36B`), and Warm Chalk Sand secondary accent (`#DFC492`).
  - **Strictly forbidden: never use the `Sparkles` (or `Sparkle`/magic-wand) icon anywhere in the codebase**, no heavy neon glows or fake placeholder controls, subtle `motion/react` micro-interactions, and `OverlayPortal` to `document.body` for all modals/drawers/previews.
  - **Shell & Navigation:** Public routes (`/`, `/product`, `/pricing`, `/about`, `/security`, `/contact`, `/privacy`, `/terms`, `/sign-in`, `/sign-out`, `/invite`) render a clean full-width sticky editorial `PublicHeader` + `PublicFooter`. Authenticated workspace routes (`/dashboard`, `/lessons`, `/boards`, `/activities`, `/resources`, `/settings`, `/admin`) use `AppShell` with a fixed `248px` **Pro Left Sidebar** on desktop (`lg+`, exposing Workspace Switcher, 1-click links to all engines, Live Credits, Theme Toggle, Account menu, and conditional `Admin Portal` for `is_platform_admin === true`) and a compact top bar + mobile-only bottom bar (`< lg`). Signed-in `/` redirects directly to `/dashboard`. Full-viewport studio routes (`/lessons/:id`, `/boards/:id`, `/activities/:id`, `/activities/runs/:runId`) hide the sidebar in favor of a compact semantic Light+Dark studio micro-bar while preserving isolated Whiteboard canvas themes (`Warm Paper`, `Dark Slate`, `Chalkboard`).
  - **Typography:** `Plus Jakarta Sans` (600–700, `--font-display`, tight display tracking) for brand wordmark and headings, `Inter` (400–600, `--font-sans`) for workspace UI, forms, tables, and body copy, and `JetBrains Mono` (`--font-mono`) for join codes, slugs, and metrics.

## Definition of done for every task
1. Acceptance criteria are satisfied.
2. Relevant tests are added/updated and run.
3. Lint/typecheck/build (where applicable) are run.
4. No unrelated files or dependencies changed.
5. API/schema/config/docs changes are documented.
6. A concise report lists files changed, behavior delivered, checks run/results, known limitations, and next step.

## Stop conditions
Stop and ask before: changing approved technologies; adding a new service; changing tenancy/authentication; changing lesson or whiteboard document formats; changing media provider; expanding MVP; deleting user data; destructive migrations; proceeding without real external links, accounts, or credentials required by the task; or making a decision that materially affects product UX, licensing, cost, or security.
