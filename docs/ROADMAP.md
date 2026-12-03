# TutorGrid Strategic Roadmap — MVP to First 1,000 Users

**Long-Term Vision Reference:** [`docs/MASTER_BLUEPRINT.md`](./MASTER_BLUEPRINT.md) · [`docs/PRODUCT_CAPABILITY_MAP.md`](./PRODUCT_CAPABILITY_MAP.md) · [`docs/TECHNOLOGY_DECISIONS.md`](./TECHNOLOGY_DECISIONS.md)  
**Planning Rule — Long-Term Architecture; Phased Delivery:** The first 1,000 registered users are a rollout and capacity target (defined by measured active classroom concurrency, not raw account count), **never a license to shrink the platform's core domain models, engine contracts, collaboration semantics, or integration boundaries**. We stage advanced UI, activity templates, and infrastructure activation across vertical slices, while every slice builds directly toward TutorGrid's full long-term platform preserved in [`docs/PRODUCT_CAPABILITY_MAP.md`](./PRODUCT_CAPABILITY_MAP.md).

---

## Phase 0 — Product & Repository Foundation *(Completed — `slice/01-foundation`)*
- [x] Establish `AGENTS.md`, constitution, master blueprint, capability map, technology decision register, and ADR process.
- [x] Initialize Go + Echo + Bun + Goose backend skeleton, React + Vite responsive web shell, `Taskfile.yml` (no `Makefile` or `scripts/`), and GitHub Actions CI.
- [x] Establish local PostgreSQL (`deployments/docker-compose.dev.yml`) with non-superuser `tutorgrid_app` (`NOSUPERUSER NOBYPASSRLS`) and `tutorgrid_test`.
- [x] Prove fail-closed `FORCE ROW LEVEL SECURITY` and pooled-connection tenant isolation via real PostgreSQL integration tests.

**Exit gate:** Repo is reproducible via `Taskfile.yml`, rules/docs are reconciled, CI runs real PostgreSQL RLS tests, and architecture boundaries are documented.

---

## Phase 1 — Secure Platform Skeleton *(Completed — Slices 2b & 3)*
- [x] **Slice 2 / 2b (Accepted — `ADR 0002`):** Embedded Limen (`github.com/thecodearcher/limen`) Google & GitHub OAuth (no email/password), `limen_*` schema coexistence, PostgreSQL Dual RLS (zero `SECURITY DEFINER`), server-bound active workspace switching (`user_active_tenants`), RBAC (`platform_admin`, `org_admin`, `teacher`, `learner`), atomic email-restricted invitations with transactional outbox + Resend, in-app pending invitation discovery, and TutorGrid Circle dark-only React shell.
- [x] **Slice 3 (Stage 1: `ADR 0006` NATS JetStream; Stage 2: `ADR 0003` Backblaze B2-Only Resource Library):**
  - Restore **NATS JetStream** as the single durable job/event system (removing Asynq and migrating Slice 2b invitation emails onto JetStream).
  - Single S3-compatible Go storage adapter (`aws-sdk-go-v2/service/s3`) targeting **Backblaze B2 exclusively** across dev, test/CI, staging, and production (no MinIO; separate private dev & test buckets; opt-in live B2 tests that never fall back to dev bucket).
  - Two-step direct presigned PUT upload (`pending` → `HeadObject` untrusted-size check + magic-byte + deep OOXML PPTX validation → idempotent `ready`), 25 MB cap, MIME allowlist (PNG, JPEG, WebP, PDF, PPT, PPTX; no raw SVG), 5-min `Content-Disposition: attachment` presigned GET (zero inline rendering), durable partial-failure reconciliation (`deleting` state + JetStream retries + bounded periodic reconciler via non-login/`NOBYPASSRLS` pointer function), and `malware_scan_status = 'pending'` extension point (**mandatory real malware-scanning gate required before broader learner-facing resource delivery**).
  - Dedicated `/resources` Resource Library route in TutorGrid Circle's dark-only shell (teachers/admins only; uploader-or-admin delete).

**Exit gate:** NATS JetStream is the sole durable job system, authenticated users access only authorized tenant resources, direct B2 presigned uploads, magic-byte + PPTX OOXML validation, partial-failure reconciliation, tenant RLS isolation, and CI checks pass.

---

## Phase 2 — Lesson Studio Vertical Slices *(Slices 4a, 4b & 4c — `ADR 0007`)*
- [x] **Slice 4a — Core Lesson Studio, `FORCE RLS`, 2-Level Outline, Rich Text & Resource Attachments:**
  - Create, edit, save, duplicate, archive/unarchive, and delete (unpublished-only) lessons with full extensible instructional metadata (title, description, subject, grade/age band, topic/subtopics, objectives, expected outcomes, prerequisites, teaching methodology, assessment criteria, teacher prep notes, flexible JSONB curriculum mappings, duration, and Pre-K–12 density mode).
  - Focused 2-panel Studio workspace (`/lessons` library + `/lessons/:id` editor with Left 2-level outline supporting Sections + optional Subsections/Steps with stage tags & durations, Center Document editor, collapsible Metadata drawer, explicit `Unsaved / Saving / Saved / Error` autosave with `draft_revision` optimistic concurrency, and 50-step client Undo/Redo).
  - TutorGrid-owned typed JSON content blocks starting with **Tiptap (ProseMirror JSON)** rich text (server-validated node/mark/URL allowlist) and **Resource Library attachment cards** (all unscanned B2 files remain attachment-only downloads with captions, presentation cues, and `Unscanned` badges; zero inline rendering and no PDF/PPTX auto-conversion).
  - Author/admin edit RBAC, peer-teacher read/duplicate on published lessons only (private drafts protected), and `403 Forbidden` for learners enforced server-side + PostgreSQL `FORCE ROW LEVEL SECURITY`.
- [x] **Slice 4b — Rich STEM & Pedagogical Blocks (`OD-06` KaTeX) & Immutable Versioning / Restore:**
  - Expand typed block palette to **KaTeX math equations** (`OD-06` confirmed, `trust: false`), **syntax-highlighted code snippets** (`prism-react-renderer`), **structured tables**, **worked examples** (step-by-step with optional math), and **teacher-only prep notes** (strictly hidden from learner views).
  - Immutable `lesson_versions` publishing (`v1`, `v2`, ...) with optional release notes, DB-enforced immutability (`SELECT, INSERT` only + trigger), Version History drawer (inspect any snapshot read-only), **Restore-to-Draft**, and graceful `Resource Unavailable` status if an attached Resource Library file was later deleted.
- [x] **Slice 4c — Templates, Reusable Libraries & Interactive Multi-Mode Preview:**
  - Curated Pre-K–12 starter templates (*Blank Studio*, *5E Science Inquiry*, *Guided Math Workshop*, *Early Reading & Phonics*, *STEM Coding Lab*), **Save-as-Template**, and **Personal + opt-in Workspace-shared** reusable templates, sections, and blocks library (always deep-copied on insert so originals are never mutated).
  - Full Interactive Preview Mode: **Teacher View** vs. **Learner View** (strips teacher-only notes & prep metadata), **Document Mode** vs. keyboard-navigable **Slide Deck Mode**, **Pre-K–12 density rendering**, and **Desktop / Tablet / Mobile** viewport preview frames.

**Exit gate:** Teacher completes template/create → 2-level outline & STEM/pedagogical authoring → resource attachment → multi-mode preview → immutable publish & restore → reusable section deep-copy; immutability, optimistic concurrency, RBAC, and cross-tenant `FORCE RLS` tests pass.

---

## Phase 3 — Educational Whiteboard Engine Vertical Slices *(Slices 5a, 5b, 5c & 5d — `ADR 0008`)*
- [x] **Pre-Slice Gate Resolved (`ADR 0008`):**
  1. Defined the TutorGrid-owned renderer-independent schema and command model (`whiteboard-core`) plus strict Prepared Board vs. Live Session Board vs. Learner Workspace isolation.
  2. Removed `tldraw` completely (`OD-02` retired) and confirmed the 100% MIT open-source rendering architecture (`OD-01`): **Konva.js + `react-konva` v19** (+ `perfect-freehand`, `roughjs`, camera-synced DOM overlay) as the sole core Whiteboard renderer (with conformance tests & performance benchmarks), **PixiJS v8** as the Activity/Game rendering engine, and **Fabric.js v6** reserved strictly as a future specialist SVG/Image Asset Studio.
  3. Confirmed **`OD-03`**: reusable **Go-Authoritative Collaboration Core** (`internal/collab`) with domain-specific command semantics (Hybrid Op-CRDT for board geometry/style, idempotent events for learner answers, authoritative permission transitions, validated activity state machines), two-phase live ink over Centrifugo + Redis, PostgreSQL ops + compacted snapshots, actor-scoped individual undo + teacher global undo, and bounded offline reconnect recovery.
- [x] **Slice 5a — `whiteboard-core` Schema, Prepared Multi-Page Boards & Core Editing Tools:**
  - PostgreSQL `whiteboard_documents` & immutable `whiteboard_versions` (`FORCE RLS`), Go schema validation & command applier, standalone `/boards` + Lesson Studio prepared-board integration.
  - `whiteboard-konva` adapter: multi-page navigation (create, rename, reorder, duplicate, delete, save/restore), expandable pan/zoom/fit-to-page canvas, isolated surface themes (`dark_slate`, `light_paper`, `chalkboard`), grids & templates, smooth pen/highlighter (`perfect-freehand`), `roughjs` cartoon-sketch style option, eraser, shapes, lines/arrows, structured text boxes, layers/z-order, grouping, locking, alignment, copy/paste, and local undo/redo.
- [x] **Slice 5b — Typed Educational Primitives (`whiteboard-education`):**
  - First-class structured educational objects (editable in place, never flattened drawings): **KaTeX math equations**, **interactive number lines** (integers/fractions/decimals, jumps), **coordinate planes & graphing**, **geometry tools & manipulatives** (ruler, protractor, draggable polygon angle/side readouts, fraction bars), **diagrams/flowcharts/mind maps** with snap-bound connectors, **structured bar/line/pie charts**, **English grammar & syllable manipulative tiles** (`compromise` + Web Speech read-aloud), and **MIT Fluent illustrated sticker pack**.
- [x] **Slice 5c — Resource Objects & First-Class Activity Engine Integration:**
  - Backblaze B2 `resource_object` placement on boards (respecting `ADR 0003` unscanned-file security rules and zero PDF/PPTX auto-conversion, graceful `Resource Unavailable` handling).
  - Decoupled `internal/activities` + frontend `activity-runtime` contract (declarative JSON only; zero arbitrary teacher code) with **2 real starter board activities**: *Quick Quiz / Multiple-Choice Check* and *PixiJS v8 Interactive Drag-and-Drop Sorting/Matching* — full teacher configure, preview, launch, learner permission assignment, live response monitoring, pause/resume, end, and idempotent result review right on the board.
- [x] **Slice 5d — Reusable Go Collaboration Core, Isolated Live Sessions & Classroom Permissions:**
  - Add Centrifugo + Redis broker wiring with backend-minted short-lived channel JWTs (`docker-compose.dev.yml` + CI).
  - Prepared board cloning into isolated `whiteboard_sessions` & `whiteboard_workspaces` (`main`, `individual`, `group`), explicit teacher Save-Copy-Back without mutating source prepared boards.
  - Server-enforced Go authorization across all 6 collaboration modes (`teacher_only`, `learner_view_only`, `learner_annotate`, `selected_objects`, `individual_workspaces`, `group_workspaces`) with live teacher grant/revoke, two-phase coalesced ink & soft text-focus presence, individual + teacher global undo, snapshot compaction, and reconnect catch-up.

**Exit gate:** A teacher prepares a multi-page board with typed educational objects, a reference resource, and an interactive activity, clones it into an isolated live session, grants and revokes controlled learner interaction (annotation, selected objects, individual/group workspaces), launches/pauses/resumes/ends the activity while observing live responses, reconnects cleanly after network interruption, and confirms the prepared lesson board remains completely unchanged (verified with real PostgreSQL `FORCE RLS`, Redis, and Centrifugo integration tests).

---

## Phase 4 — Board-Direct Live Teaching & LiveKit Cloud Media *(Slice 6 — Complete, Unified via Migration 016)*
Integrate **LiveKit Cloud** audio/video/screen sharing and real-time Centrifugo collaboration directly inside `/boards/:id` (`WhiteboardStudioView`)—eliminating separate `/classrooms` routes and duplicate whiteboard shells while keeping all three TutorGrid engines unified:
- [x] **Single Direct Teaching Surface (`/boards/:id`):** Teachers author and click **Go Live** right inside `/boards/:id`, activating `whiteboard_sessions` + Centrifugo real-time sync (live cursors, ink previews, 6 collaboration modes, individual & global undo, Lesson Companion Drawer, and interactive activities) without leaving the board.
- [x] **Mandatory LiveKit Cloud Media Adapter (`internal/media/livekit.go`):** `CollabService.LaunchSession` provisions `tg-board-<sessionId>` on LiveKit Cloud, `POST /api/v1/collab/sessions/:id/tokens` mints scoped LiveKit JWTs alongside Centrifugo channel JWTs, and `EndSession` tears down the LiveKit room cleanly.
- [x] **Floating Draggable PiP Media Strip (`BoardLiveKitStrip`):** Anchored bottom-right over `/boards/:id` with single-flight guarded LiveKit `Room` lifecycle (zero React StrictMode reconnect loops), compact video/screen tiles, Mic/Cam/Screen toggles for teachers, muted listener mode for workspace learners, live participant count, and End Live confirmation.
- [x] **Draft Sync & Snapshot Immutability (`ADR 0008` Addendum):** Ending a live session persists the main workspace back onto `whiteboard_documents` (the working draft), while published `whiteboard_versions` and source `lesson_versions` remain strictly immutable (`SELECT, INSERT` only).
- [x] **Workspace-Member RBAC & Learner Live Access:** `GET /api/v1/whiteboards` and `GET /api/v1/whiteboards/:id` allow workspace learners (`PermissionClassroomJoin`) to view published or actively live boards (`can_edit: false`), while authoring (`POST/PUT/DELETE`) stays strictly `PermissionLessonAuthor` (`403` for learners). Teachers/admins publish audio/video/screen on LiveKit (`CanPublish: true`); learners join as muted listeners (`CanPublish: false`).

**Exit gate:** Verified with `TestLiveKitTokenGrantsAndPermissionUpdates`, `TestCollabCoreSixModesIsolationUndoCatchupAndRLS` (real PostgreSQL `FORCE RLS` + LiveKit SDK grants + EndSession draft sync + immutable `whiteboard_versions` v1 + Centrifugo event fan-out), migration parity `15 → 2 → 16` on `tutorgrid_test`, frontend `bun test`, ESLint, and Vite production build.

---

## Phase 5 — Educational Activity & Game Engine Expansion *(Slices 7a & 7b — Complete)*
Expanded the decoupled, reusable educational runtime introduced in Slice 5c into TutorGrid's full Wayground-style Pre-K–12 Activity & Game Engine (`OD-08` resolved):
- [x] **Declarative 5-Type Activity Engine (`OD-08` Confirmed):** `quick_quiz` (DOM + KaTeX `trust: false`), `sort_match` (PixiJS v8 drag-and-drop), `fill_blank` (DOM cloze passage with `{{blank_id}}`, case/numeric tolerance, word bank), `memory_match` (PixiJS v8 card-flip with opaque SHA-256 card IDs on learner redaction), and `diagram_label` (5 SVG STEM presets + workspace Backblaze B2 `custom_image` hotspot pins) — zero arbitrary teacher-uploaded code execution.
- [x] **Wayground-Style 3-Mode Authoritative Go Game Server:** `classic_focus` (calm practice), `live_arena` (streaks, speed bonus, live leaderboard, synchronized `current_step_index`), and `mastery_summit` (PixiJS v8 animated alpine dusk mountain climb `PixiMasterySummitStage`, spaced-repetition `redemption_queue`, and server-validated Power-Ups `fifty_fifty`, `double_points`, `streak_shield`, `time_freeze` earned on streak milestones, keeping competitive `game_points` strictly separate from academic `accuracy_percent`).
- [x] **Multi-Surface Delivery (One Runtime Contract):** Dedicated `/activities` Library (with 1-click **"Live Games Now"** + 6-character workspace Join Code + 5 curated templates), `/activities/:id` full-viewport Game Builder Studio (visual editors + click-to-place diagram hotspot placer + live Preview & Test + Publish/Version History/Restore), `/activities/runs/:runId` full-screen Live Game Arena & Teacher Live Command Dashboard (`collab:activity_run.<runId>` via Centrifugo), Lesson Studio `activity_ref` block (authoring, preview, Lesson-to-Whiteboard import), and Whiteboard 5-type `activity_object` upgrade + 1-click "Open Full-Screen Arena" pop-out.
- [x] **PostgreSQL `017_activity_game_engine_expansion.sql` & `FORCE RLS`:** Added `activity_run_participants` (atomic `FOR UPDATE` row-locked idempotent step & power-up state), extended `activity_runs` (join codes, gameplay/pacing modes, mastery goal, power-up/leaderboard flags), and expanded `lesson_blocks` for `activity_ref`.

**Exit gate:** Verified with Go unit tests (`service/activity_validation_test.go`), real PostgreSQL `FORCE RLS` + Centrifugo integration tests (`TestActivityEngineLifecycleRedactionIdempotencyAndRLS` and `TestWaygroundGameEngineMasterySummitPowerUpsAndRLS`), migration parity `17 → 2 → 17` on `tutorgrid_test`, dev forward-only migration `16 → 17`, frontend `bun test`, ESLint, and Vite production build.

---

## Phase 6 — Pilot Hardening & Operational Readiness *(Slices 8a & 8b — Code & Local Rehearsals Complete)*
Validated the **actual integrated TutorGrid educational platform** for Early Pilot rollout on **Pxxl App** (`ADR 0009`, superseding Northflank):
- [x] **Pxxl App Production Packaging & Hardening (`ADR 0009` / `OD-10` Resolved):** React/Vite Pxxl Static App config (`apps/frontend/pxxl.toml`, `_redirects`), multi-stage Go `apps/backend/Dockerfile`, hardened VPS `deployments/docker-compose.prod.yml` (private Postgres 16 `init-roles.prod.sh`, Redis 7 auth, NATS JetStream auth/volumes, Centrifugo v5 origin allowlist, Caddy v2 auto-TLS blocking external `/api*`), `.env.production.example`, Limen cross-subdomain HttpOnly cookies, strict security headers, and `/healthz` + `/readyz` probes.
- [x] **Cloudmersive Malware Scanning Gate (`ADR 0003` / `ADR 0007` / `ADR 0009`):** Implemented `internal/lib/scanner/cloudmersive.go`, bounded Backblaze B2 `GetObjectStream`, NATS JetStream `resource.scan` worker, fail-closed learner download blocking (`403` on `pending`/`failed`/`infected`, universal `403` quarantine on `infected`), teacher `POST /api/v1/resources/:id/rescan`, and frontend scan status badges.
- [x] **Security, RLS, Resilience & `OD-07` Concurrency Verification:** Automated `TestPhase6MalwareGateFailClosedAndRescan` and `TestPhase6OD07PilotConcurrencyResilienceAndIdempotency` (15 concurrent live boards × op bursts + dropped-sequence reconnect catch-up + 15 concurrent duplicate activity step replays under PostgreSQL `FORCE RLS`).
- [x] **Operations, Backup & Rollback Runbook:** Documented in [`docs/OPERATIONS_RUNBOOK.md`](./OPERATIONS_RUNBOOK.md) with verified `task db:backup:test` & `task db:restore:test` rehearsal against isolated `tutorgrid_test` (24h RPO / 24h RTO baseline) and New Relic APM + Zerolog alert conditions.
- [ ] **Live External Staging Cutover Gates (Pending Real Staging Credentials):** Run live Cloudmersive scan smoke test (`TUTORGRID_SCANNER.CLOUDMERSIVE_API_KEY`), live Backblaze B2 staging CORS check (`OD-11`), and live Pxxl App + linked VPS DNS/TLS cutover once staging domain & keys are supplied.

---

## Phase 7 — First 1,000 Users Rollout & Long-Term Platform Evolution
Treat the first 1,000 registered users as a **rollout and capacity milestone—not the architectural ceiling**—scaling managed infrastructure strictly from measured active classroom concurrency, media minutes, collaboration traffic, storage, and cost per active classroom hour:
- Gradually onboard pilot cohorts while tracking activation, classroom reliability, learner join success, whiteboard reconnect recovery, activity completion, error rates, and unit economics per active classroom hour.
- Deliver long-term capabilities preserved in [`docs/PRODUCT_CAPABILITY_MAP.md`](./PRODUCT_CAPABILITY_MAP.md) on top of the Phase 1–5 engine contracts:
  - Advanced visual (Level 3) no-code activity/game authoring and rich interactive STEM/science simulations.
  - Deeper Whiteboard Engine & Activity Engine integration and specialist visual asset tools (**Fabric.js v6** SVG/Image Studio per `ADR 0008` only when justified by real authoring demand).
  - External partner APIs/SDKs, embedded delivery, and tenant-aware customized/white-label capabilities.
  - Managed-to-self-hosted **LiveKit** evaluation (Hetzner Cloud candidate) when measured media spend justifies operational overhead.
  - Async media processing (FFmpeg, LibreOffice, Go libraries via NATS JetStream), **Elasticsearch** search, **ClickHouse** analytics, and teacher-reviewed draft-only **AI co-pilot**.

---

## Scope-Change Process  
Any proposed scope change must state: user value, architectural integrity ("long-term architecture; phased delivery"), dependencies, estimate/risk, security/privacy impact, cost/operational impact, and what is deferred if added. Product owner approves all scope changes.
