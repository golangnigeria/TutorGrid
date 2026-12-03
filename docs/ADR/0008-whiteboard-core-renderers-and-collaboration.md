# ADR 0008: Educational Whiteboard Document Model (`whiteboard-core`), MIT Rendering Architecture (`OD-01`/`OD-02`) & Reusable Go Collaboration Core (`OD-03`)

- **Status:** Accepted
- **Date:** 2026-11-30
- **Supersedes / Resolves:**
  - Resolves **`OD-01`** (MVP & Long-Term Whiteboard Renderer).
  - Closes / Retires **`OD-02`** (Commercial `tldraw` SDK Licensing) — **removes `tldraw` from TutorGrid documentation and architecture**.
  - Resolves **`OD-03`** (CRDT & Server-Authoritative Collaboration Architecture).
  - Supersedes the whiteboard hybrid Konva/tldraw sentence in `docs/ADR/0001-approved-stack-and-mvp.md`.
- **Related Documents:** `docs/MASTER_BLUEPRINT.md` (§4.2, §23–24), `docs/ROADMAP.md` (Phase 3 / Slices 5a–5d), `docs/TECHNOLOGY_DECISIONS.md`, `docs/PRODUCT_CAPABILITY_MAP.md`, `docs/ARCHITECTURE.md`, `docs/MVP_SCOPE.md`, `docs/ADR/0007-lesson-studio-document-model-tiptap-katex.md`.

---

## Context

TutorGrid's **Educational Whiteboard Engine** is a core Pre-K–12 instructional engine spanning visual teaching, typed educational manipulatives across subjects (STEM, English/literacy, visual/cartoon storytelling), first-class Activity Engine integration, classroom collaboration modes, and strict isolation between prepared lesson boards and live classroom sessions.

Before writing Phase 3 whiteboard code, the mandatory Pre-Slice Gate required:
1. Defining the TutorGrid-owned renderer-independent document schema (`whiteboard-core`).
2. Reviewing renderer licensing and technical fit (`OD-01`, `OD-02`) for multi-tenant SaaS, embedding, redistribution, and white-label use.
3. Selecting the CRDT and server-authoritative collaboration architecture (`OD-03`) compatible with TutorGrid's Go + Echo modular monolith, PostgreSQL `FORCE ROW LEVEL SECURITY`, Redis, and Centrifugo.

Commercial evaluation confirmed that the `tldraw` SDK is source-available commercial software requiring a runtime-enforced paid license key in production and written sales clearance for multi-tenant SaaS, embedding, and white-label distribution, while imposing its own internal `TLStore`. Similarly, adopting Yjs as the primary server authority would either break object-level backend permission enforcement in Go or require a separate Node.js authority sidecar duplicating RBAC/tenancy logic.

---

## Decisions

### 1. Remove `tldraw` Completely; Adopt 100% MIT Open-Source Multi-Engine Rendering Architecture (`OD-01`, `OD-02`)
TutorGrid permanently removes `tldraw` from its architecture and documentation. All visual engines remain **100% MIT open-source** with clear, non-overlapping responsibilities isolated behind TutorGrid-owned canonical JSON schemas and adapter contracts:

| Engine (MIT) | Long-Term Responsibility | Adapter Boundary |
|---|---|---|
| **Konva.js + `react-konva` v19** (+ `perfect-freehand`, `roughjs`, camera-synced React DOM overlay) | **Sole core Educational Whiteboard Engine renderer:** multi-page canvas, ink, shapes, lines/arrows, layers, grouping, alignment, typed math/geometry/graphing/diagram manipulatives, and live classroom board interaction. | `whiteboard-konva` over `whiteboard-core` |
| **PixiJS v8** | **Activity / Game Engine rendering runtime:** high-FPS 2D animated games, cartoon scenes, sprites, and interactive educational simulations (mounted inside whiteboard `activity_object` frames or standalone/live classrooms). | `activity-pixi` over decoupled `activity-runtime` |
| **Fabric.js v6** | **Reserved future specialist SVG / Image Asset Studio:** added only when TutorGrid requires dedicated SVG import/export, vector asset authoring, or advanced raster image manipulation — **never** wired as a duplicate core whiteboard renderer. | `asset-studio-fabric` (deferred post-Phase 3) |

**Non-negotiable rendering safeguards:**
- No library's internal scene graph is ever persisted as TutorGrid's source of truth; versioned TutorGrid JSON models (`whiteboard-core`, lesson blocks, activity definitions, resources) remain canonical.
- No dual Konva/Fabric whiteboard adapters are built.
- Add renderer conformance tests and performance benchmarks (large boards, high object counts, touch/stylus input, classroom collaboration) so `whiteboard-konva` stays empirically validated and replaceable if future scale ever justifies a different adapter.
- **Approved MIT Educational & Literacy/Cartoon Companion Stack (`whiteboard-education`):**
  - `roughjs` (MIT) for warm hand-drawn / cartoon-sketch visual style modes alongside crisp geometric rendering.
  - `perfect-freehand` (MIT) for smooth stylus/touch handwriting and early-learner letter tracing.
  - `compromise` + syllable splitting (MIT) for client-side English parts-of-speech and syllable manipulative tiles.
  - `microsoft/fluentui-emoji` (MIT) for Pre-K–Grade 5 illustrated vocabulary & sticker palettes.
  - Browser Web Speech API (`speechSynthesis`) for zero-dependency read-aloud / phonics audio.
  - Existing MIT `katex` (`trust: false`, `ADR 0007`) and `@tiptap/*` for structured equations and rich text boxes.

### 2. TutorGrid-Owned `whiteboard-core` Document Model & Prepared vs. Live Separation
- Canonical `schema_version: 1` JSON document shared across TypeScript and Go (`internal/model/whiteboard.go`):
  - Multi-page boards (`pages`, fractional-indexed `page_order`, isolated canvas surface themes `dark_slate` / `light_paper` / `chalkboard`, grids, templates).
  - Typed objects with stable UUIDs, transforms, fractional `z_index`, `group_id`, `locked`, `created_by`, per-object `ObjectPermissions` (`learner_editable`, `allowed_learner_ids`, `teacher_locked`), and CRDT field clocks.
  - Extensible object union: `stroke`, `shape`, `line_arrow`, `text`, `math_equation`, `number_line`, `coordinate_plane`, `geometry_tool`, `diagram_node`, `chart`, `resource_object` (Backblaze B2, respecting `ADR 0003` unscanned attachment rules and zero PDF/PPTX auto-conversion), `activity_object` (first-class decoupled Activity Engine host), and schema-reserved `assessment_ref`.
- **Strict Data Isolation (PostgreSQL `FORCE ROW LEVEL SECURITY`):**
  - **Prepared Boards** (`whiteboard_documents` + immutable `whiteboard_versions`) belong to Lesson Studio / teacher libraries.
  - **Live Session Boards** (`whiteboard_sessions` + main `whiteboard_workspaces`) deep-clone a prepared board or immutable version on launch; live mutations never touch `whiteboard_documents`.
  - **Learner Workspaces** (`whiteboard_workspaces` scoped `individual` or `group`) isolate learner copies while granting teachers server-authorized supervision and explicit **Save Copy Back** actions.

### 3. Reusable Go-Authoritative Collaboration Core & Domain-Specific Command Semantics (`OD-03`)
Collaboration is built as a **reusable Go subsystem** (`internal/collab` + shared frontend `collab-core` client)—serving whiteboards, activities, learner workspaces, and future shared classroom/lesson features—rather than whiteboard-only ad-hoc sync code:

- **Go-Authoritative Validation & Sequencing:** Every persistent typed command is validated in Go against verified `TenantContext`, session membership, active collaboration mode (`teacher_only`, `learner_view_only`, `learner_annotate`, `selected_objects`, `individual_workspaces`, `group_workspaces`), object locks, and allowlists before receiving a server-assigned monotonic workspace `seq`.
- **Domain-Specific Semantics (Never One-Size-Fits-All CRDT):**
  - *Whiteboard geometry, style & structure:* Hybrid operation-based CRDT — **Add-Wins Set** for object/page existence, **per-field deterministic HLC Last-Write-Wins** registers for object attributes, **Fractional Indexing** for z-order and page order, and **append-only** committed strokes.
  - *Learner activity responses:* **Idempotent, server-validated educational events** (never generic LWW).
  - *Permission changes:* **Authoritative server transitions** that immediately invalidate disallowed subsequent or replayed offline operations.
  - *Activity lifecycle:* **Validated server state-machine transitions** (`draft → active ↔ paused → ended → reviewing`).
- **Two-Phase Live Ink, Presence & Soft Text Focus:**
  - Local ink renders at 0 ms; in-progress stroke previews and cursors batch every ~40–50 ms as **ephemeral Centrifugo/Redis frames** (zero DB writes per pointer sample) and commit as a single simplified durable op on pen-up (or ~2 s chunks on long continuous strokes).
  - Text boxes broadcast an ephemeral soft-focus editing badge (`"Name is editing..."`) over Centrifugo/Redis to reduce same-box LWW collisions. An isolated, scoped rich-text CRDT (e.g., Yjs strictly for text sub-documents) remains a documented future option only if classroom evidence later demands simultaneous character-level co-typing inside one text box.
- **Persistence, Undo/Redo & Reconnect Recovery:**
  - Durable **PostgreSQL** `whiteboard_ops` (sequenced JSON ops) + periodic **compacted `whiteboard_snapshots`** (via NATS JetStream worker); **Centrifugo** handles backend-authorized short-lived JWT channel fan-out; **Redis** handles presence and ephemeral coalescing.
  - **Individual Undo/Redo by default** (actor-scoped inverse commands re-authorized in Go) + **Teacher Global Undo / Snapshot Restore**.
  - **Bounded offline queue:** Clients catch up on reconnect from latest snapshot + tail ops since `last_seq` and submit queued ops to Go; any op invalidated by a permission revocation while offline is rejected server-side and rolled back cleanly on the client with user feedback.

### 4. Phase 3 Vertical Sequencing (Slices 5a–5d)
- **Slice 5a:** `whiteboard-core` schema/commands, PostgreSQL prepared boards & immutable versions (`FORCE RLS`), `whiteboard-konva` adapter (multi-page, surface themes, grids/templates, `perfect-freehand`, `roughjs` sketch style, shapes, arrows, text, layers, groups, locks, alignment, copy/paste, local undo/redo), Lesson Studio + standalone `/boards` integration.
- **Slice 5b:** Typed educational primitives (`whiteboard-education`): KaTeX Math Equation, Interactive Number Line, Interactive Coordinate Plane & Graphing, Geometry Tools (ruler, protractor, polygon angles/sides, fraction bars), Diagram/Flowchart nodes & connectors, Bar/Line/Pie Charts, English Grammar/Syllable manipulative tiles + Web Speech read-aloud, and MIT Fluent sticker palette.
- **Slice 5c:** Backblaze B2 `resource_object` placement & decoupled `activity-runtime` contract with **2 real declarative starter activities** (*Quick Quiz / Multiple-Choice Check* and *PixiJS v8 Interactive Drag-and-Drop Sorting/Matching*) supporting full teacher configure/preview/launch/permission/monitor/pause/resume/end/review lifecycle.
- **Slice 5d:** Reusable Go Collaboration Core (`internal/collab`), Centrifugo + Redis infrastructure, prepared-to-live session cloning (`whiteboard_sessions` & `whiteboard_workspaces`), all 6 server-enforced collaboration modes, two-phase live ink, reconnect catch-up, multi-user undo/redo, explicit save-back, and full integration/exit-gate tests.

---

## Consequences

- **Positive:** 100% MIT open-source visual stack with zero commercial runtime-key/watermark risk for multi-tenant SaaS, embedding, or white-label; single Go modular monolith enforcing object-level RBAC and educational semantics without a Node.js sidecar; auditable, migratable JSON ops & snapshots; reusable collaboration and activity foundations that accelerate Phases 4 and 5 cleanly.
- **Trade-offs:** Building core drawing/selection ergonomics on Konva takes disciplined Slice 5a engineering compared to dropping in an opinionated commercial SDK, and simultaneous character-level co-typing inside the exact same text box uses soft-focus presence + LWW unless a scoped text CRDT is warranted later.

---

## Addendum (2026-12-01) — Board-Direct Live Mode & Integrated LiveKit Media

To eliminate duplicated whiteboard/classroom surfaces, separate `/classrooms` routes and `classrooms*` tables were removed in migration `016_remove_classrooms_and_add_board_livekit.sql`. Live teaching now runs directly inside `/boards/:id` (`WhiteboardStudioView`):

- **Direct Live Activation:** Clicking **Go Live** on `/boards/:id` provisions a `whiteboard_sessions` row with a `livekit_room_name` (`tg-board-<sessionId>`), ensures the LiveKit Cloud room via `internal/media`, connects `CollabClient` (Centrifugo), and mounts a compact draggable floating PiP strip (`BoardLiveKitStrip`) in the bottom-right corner.
- **Draft Sync with Immutable Snapshots:** Live edits made during a board session persist back onto the board's working draft (`whiteboard_documents`) when the teacher ends the session (`EndSession`), while published board snapshots (`whiteboard_versions`) and source lessons (`lesson_versions`) remain strictly immutable (`SELECT, INSERT` only) so teachers can always restore prior snapshots.
- **Workspace-Member LiveKit Grants:** Authenticated workspace teachers/admins receive LiveKit audio/video/screen publish grants (`CanPublish: true`); workspace learners join as audio/video-muted listeners (`CanPublish: false`) with read access to active live boards on `/boards` and `/boards/:id`.
