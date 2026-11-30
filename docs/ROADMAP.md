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
- [ ] **Slice 5b — Typed Educational Primitives (`whiteboard-education`):**
  - First-class structured educational objects (editable in place, never flattened drawings): **KaTeX math equations**, **interactive number lines** (integers/fractions/decimals, jumps), **coordinate planes & graphing**, **geometry tools & manipulatives** (ruler, protractor, draggable polygon angle/side readouts, fraction bars), **diagrams/flowcharts/mind maps** with snap-bound connectors, **structured bar/line/pie charts**, **English grammar & syllable manipulative tiles** (`compromise` + Web Speech read-aloud), and **MIT Fluent illustrated sticker pack**.
- [ ] **Slice 5c — Resource Objects & First-Class Activity Engine Integration:**
  - Backblaze B2 `resource_object` placement on boards (respecting `ADR 0003` unscanned-file security rules and zero PDF/PPTX auto-conversion, graceful `Resource Unavailable` handling).
  - Decoupled `internal/activities` + frontend `activity-runtime` contract (declarative JSON only; zero arbitrary teacher code) with **2 real starter board activities**: *Quick Quiz / Multiple-Choice Check* and *PixiJS v8 Interactive Drag-and-Drop Sorting/Matching* — full teacher configure, preview, launch, learner permission assignment, live response monitoring, pause/resume, end, and idempotent result review right on the board.
- [ ] **Slice 5d — Reusable Go Collaboration Core, Isolated Live Sessions & Classroom Permissions:**
  - Add Centrifugo + Redis broker wiring with backend-minted short-lived channel JWTs (`docker-compose.dev.yml` + CI).
  - Prepared board cloning into isolated `whiteboard_sessions` & `whiteboard_workspaces` (`main`, `individual`, `group`), explicit teacher Save-Copy-Back without mutating source prepared boards.
  - Server-enforced Go authorization across all 6 collaboration modes (`teacher_only`, `learner_view_only`, `learner_annotate`, `selected_objects`, `individual_workspaces`, `group_workspaces`) with live teacher grant/revoke, two-phase coalesced ink & soft text-focus presence, individual + teacher global undo, snapshot compaction, and reconnect catch-up.

**Exit gate:** A teacher prepares a multi-page board with typed educational objects, a reference resource, and an interactive activity, clones it into an isolated live session, grants and revokes controlled learner interaction (annotation, selected objects, individual/group workspaces), launches/pauses/resumes/ends the activity while observing live responses, reconnects cleanly after network interruption, and confirms the prepared lesson board remains completely unchanged (verified with real PostgreSQL `FORCE RLS`, Redis, and Centrifugo integration tests).

---

## Phase 4 — Live Classroom Engine Vertical Slices *(Slice 6)*
Build the durable classroom orchestration foundation—not merely a video call wrapper—coordinating all three TutorGrid educational engines under server-authoritative security:
- **Lesson Studio Orchestration:** Pin every live session to an immutable published `lesson_version_id`; support both teacher-guided and flexible learner lesson navigation with live mode switching.
- **Whiteboard Engine Orchestration:** Clone prepared board versions into isolated live session workspaces (`whiteboard_sessions` / `whiteboard_workspaces`) with typed educational objects, live teacher controls, and all 6 collaboration modes (`ADR 0008`).
- **Activity Engine Orchestration:** Surface activities embedded in lessons or launched directly into the classroom across individual and teacher-led shared gameplay modes.
- **Mandatory LiveKit Media Adapter:** Integrate **LiveKit Cloud** audio/video/screen sharing behind a TutorGrid-owned Go media adapter issuing short-lived scoped tokens (Hetzner Cloud self-hosting evaluated post-MVP only when justified).
- **Classroom Session Model:** Full session lifecycle (create, schedule/ready, start, pause/resume, end), participant registry, roles, presence, teacher controls, resilient reconnect/recovery, and persisted participation records (`FORCE RLS`).
- **Centrifugo Realtime Control Plane:** Deliver classroom presence and real-time application events via Centrifugo + the reusable Go Collaboration Core, strictly separated from LiveKit media transport.
- **Server-Authoritative Classroom Security:** Backend validates session joins, classroom actions, whiteboard permission transitions, and LiveKit media publish grants. Policy decisions remain visibly open within this unified classroom permission model:
  - *Open decision `OD-04`:* guest learner access policy (short-lived scoped invite tokens vs. full accounts).
  - *Recommended, Pending Approval `OD-05`:* learner media defaults (join media-disabled by default; teacher grants/revokes mic/camera/screen share server-side).

**Exit gate:** A teacher runs an integrated live classroom session combining a pinned published lesson, an isolated collaborative whiteboard, LiveKit audio/video, and a live activity; unauthorized join, classroom action, whiteboard mutation, and LiveKit media publish attempts are rejected server-side; mid-session reconnect, permission grant/revoke, and end-session persistence pass real integration tests.

---

## Phase 5 — Educational Activity & Game Engine Expansion *(Slice 7)*
Expand the decoupled, reusable educational runtime introduced in Slice 5c into TutorGrid's full Pre-K–12 Activity & Game Engine—never hard-coding the platform around a handful of quiz templates:
- **Declarative, Versioned Runtime Architecture:** Versioned activity definitions, extensible configuration schemas, and a strict sandboxed runtime contract (**zero arbitrary teacher-uploaded code execution**), supporting DOM/React UI runtimes alongside **PixiJS v8** (`ADR 0008`) for animated games and interactive simulations.
- **Full Activity Lifecycle:** Draft, configure, preview, publish, launch, pause, resume, complete, and review—strictly separating prepared lesson/whiteboard references & configuration snapshots from live `activity_runs` session state.
- **Gameplay & Delivery Modes:** Individual learner play and teacher-led shared/collaborative activities working seamlessly across Lesson Studio, Whiteboard Engine (`activity_object`), Live Classroom, and standalone/embedded delivery through stable contracts.
- **Server-Validated Events & Durable Results:** Typed interaction and response events validated server-side in Go through the reusable Collaboration Core (`ADR 0008`) with idempotent result persistence, attempts, completion, progress, and teacher review.
- **Extensible Activity Catalog:** Deliver a polished MVP starter set over this general engine (*Open decision `OD-08`: finalize exact starter catalog spanning quiz, matching, sorting, fill-in-the-blank, interactive diagrams, and simulations*) while ensuring new activity types plug in without rewriting Lesson Studio, Whiteboard, or Live Classroom.

**Exit gate:** Teachers author, configure, preview, and publish multiple activity types (including DOM and PixiJS-backed interactive activities), launch them both inside Lesson Studio/Whiteboard and Live Classroom across individual and teacher-led modes, and verify server-validated state transitions, zero duplicate submissions under concurrent replay, and complete teacher result review.

---

## Phase 6 — Pilot Hardening & Operational Readiness
Validate the **actual integrated TutorGrid educational platform** end-to-end before broader pilot rollout:
- **Integrated End-to-End Flows:** Verify complete `Lesson Studio → Prepared Board & Activity → Published Version → Live Classroom → Collaborative Whiteboard & LiveKit Media → Activity Run & Results → Review` workflows across desktop, tablet, and mobile browsers with real teacher/learner usability sessions.
- **Security, Tenancy & Media Audit:** End-to-end verification of PostgreSQL `FORCE RLS`, workspace/session isolation, role & object-level permissions, LiveKit token & unauthorized media publish rejection, signed Backblaze B2 URLs + **mandatory real malware-scanning gate** before broader learner-facing resource delivery (`ADR 0003` / `ADR 0007`), XSS/Tiptap/KaTeX validation, and security audit trail coverage.
- **Collaboration & Activity Resilience:** Verify whiteboard multi-user collaboration, network drop/reconnect operation recovery, prepared-board immutability, activity state-machine enforcement, server-side response validation, and idempotent duplicate-submission handling.
- **Infrastructure, Observability & Recovery:** Real **Backblaze B2** staging CORS & presigned URL verification (`OD-11`), **Northflank** capability validation (`OD-10`), pilot load testing against an explicit measured concurrency profile (`OD-07`), backup/restore rehearsal against pilot RPO/RTO targets (24h/24h initial), deployment rollback rehearsal, and **New Relic APM + Zerolog** (`ADR 0005`) dashboards and alerts.

**Exit gate:** Integrated educational platform flows, security/isolation audits, pilot load profile benchmarks, and backup/rollback rehearsals pass; known limitations are documented and operational runbooks exist.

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
