# ADR 0007: Lesson Studio Document Model, Tiptap ProseMirror JSON & KaTeX (OD-06)

- **Status:** Accepted
- **Date:** 2026-11-28
- **Supersedes / Resolves:** Resolves Open Decision **`OD-06`** (Math / Equation Renderer) in `docs/TECHNOLOGY_DECISIONS.md`.
- **Related Documents:** `docs/MASTER_BLUEPRINT.md` (§4.1), `docs/PRODUCT_SPEC.md`, `docs/ROADMAP.md`, `docs/ADR/0003-direct-s3-b2-presigned-storage.md`, `docs/ADR/0004-frontend-ui-and-toolchain.md`.

## Context

Phase 2 elevates **Lesson Studio** into a Pre-K–12 instructional design studio across three vertical slices (Slices 4a, 4b, and 4c). Per `docs/MASTER_BLUEPRINT.md` §4.1.3 and `docs/PRODUCT_SPEC.md`:
- Lessons must use **structured content blocks** rather than one opaque HTML blob.
- Lesson domain concepts (metadata, 2-level outline hierarchy, typed content blocks, attached resources, and immutable published versions) must be owned by TutorGrid so both standalone UI and future external APIs share one schema.
- Phase 2 must remain lean for the 1,000-user MVP horizon without introducing extra containers or third-party scanning vendors.

## Decisions

### 1. TutorGrid-Owned Structured Document Model (PostgreSQL + Selective JSONB)
- Lessons are stored across tenant-scoped `FORCE ROW LEVEL SECURITY` tables:
  - `public.lessons` — extensible instructional design metadata (`subject`, `grade_band`, `age_range`, `topic`, `subtopics`, `estimated_duration_minutes`, `density_mode`, validated `instructional_meta` JSONB including flexible `curriculum_mappings`, `draft_revision` optimistic concurrency).
  - `public.lesson_sections` — ordered 2-level outline hierarchy (`parent_section_id` constrained to depth ≤ 2 by DB trigger and service checks), optional instructional `stage_tag`, and optional `estimated_minutes`.
  - `public.lesson_blocks` — ordered typed content blocks (`block_type`, `schema_version`, `payload JSONB`) with stable UUIDs preserved across reorders and autosaves.
  - `public.lesson_versions` — immutable published snapshots (`SELECT, INSERT` privileges only for `tutorgrid_app`, reinforced by a `BEFORE UPDATE OR DELETE` immutability trigger).
  - `public.lesson_reusable_items` — personal and opt-in workspace-shared reusable templates, sections, and blocks, always deep-copied with new UUIDs on insert so originals are never mutated.
- `block_type` starts with `rich_text` and `resource_attachment` (Slice 4a), expands in Slice 4b to `math_equation`, `code_snippet`, `table`, `worked_example`, and `teacher_note`, and reserves clean extensibility for Phase 3 (`whiteboard_ref`) and Phase 5 (`activity_ref`).

### 2. Rich-Text & STEM Rendering Libraries (MIT-Licensed Frontend Dependencies)
- **Rich-Text Editor:** **Tiptap** (`@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/pm`, `@tiptap/extension-placeholder`, `@tiptap/extension-underline`, `@tiptap/extension-link`), persisting **ProseMirror JSON** validated server-side in Go against an explicit node, mark, and safe URL-protocol (`https://`, `http://`, `mailto:`) allowlist.
- **Math / Equation Renderer (`OD-06` Resolved):** **KaTeX** (`katex`), configured strictly with `trust: false` and `throwOnError: false` so untrusted LaTeX commands (`\href`, `\htmlClass`, etc.) cannot execute scripts or inject arbitrary HTML.
- **Syntax-Highlighted Code:** **`prism-react-renderer`** (MIT, lightweight, zero WASM).

### 3. Lean Attachment Security Posture & Non-Blocking Resource Deletion
- No ClamAV sidecar container or third-party malware-scanning vendor is added in Phase 2; `MalwareScanEnqueuer` remains the NATS JetStream seam for a real scanning gate before Phase 4 learner-facing delivery.
- **All** attached Backblaze B2 files (PDF, PPT, PPTX, PNG, JPEG, WebP) render strictly as structured attachment download cards (`Content-Disposition: attachment`, `Unscanned` badge, caption, teacher presentation cue) with zero inline rendering of unscanned bytes.
- Resource Library files may be deleted at any time; `lesson_versions` preserve file metadata snapshots and display a graceful `Resource Unavailable` indicator when the backing object has been removed.

### 4. RBAC & Multi-Teacher Privacy
- `learner` receives `403 Forbidden` on all Lesson Studio and Reusable Library endpoints.
- Authors (`created_by_user_id == user_id`) and workspace admins (`org_admin`, `platform_admin`) may edit, publish, restore, archive, and delete unpublished lessons.
- Other `teacher`s in the same workspace may view and deep-copy (duplicate) **published** lessons from their latest immutable version; unpublished private drafts are never exposed to peer teachers.

## Consequences

- **Positive:** Clean separation of Lesson Studio domain schema from frontend editor widgets; zero raw HTML blob persistence; strong XSS and cross-tenant isolation guarantees; zero new backend services or infrastructure cost in Phase 2.
- **Trade-offs:** Tiptap and KaTeX add moderate frontend bundle weight (lazy-loadable in future optimizations); visual inline image display inside lessons waits until real malware scanning lands before learner delivery.
