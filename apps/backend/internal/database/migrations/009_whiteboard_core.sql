-- ============================================================================
-- Migration 009: Educational Whiteboard Core (Prepared Boards & Immutable Versions)
-- ============================================================================

-- 1. Expand lesson_blocks.block_type allowlist to include first-class whiteboard references
ALTER TABLE public.lesson_blocks
    DROP CONSTRAINT IF EXISTS lesson_blocks_block_type_check;

ALTER TABLE public.lesson_blocks
    ADD CONSTRAINT lesson_blocks_block_type_check
    CHECK (block_type IN (
        'rich_text',
        'resource_attachment',
        'math_equation',
        'code_snippet',
        'table',
        'worked_example',
        'teacher_note',
        'whiteboard_ref'
    ));

-- 2. Prepared whiteboard documents (teacher-authored canonical whiteboard-core JSONB)
--    Strictly isolated from live classroom sessions and learner workspaces (ADR 0008).
CREATE TABLE IF NOT EXISTS public.whiteboard_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    created_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    updated_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    lesson_id UUID NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '',
    grade_band TEXT NOT NULL DEFAULT '',
    density_mode TEXT NOT NULL DEFAULT 'middle'
        CHECK (density_mode IN ('early_learners', 'primary', 'middle', 'high_school')),
    schema_version INT NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'archived')),
    draft_revision INT NOT NULL DEFAULT 1 CHECK (draft_revision >= 1),
    latest_published_version_number INT NOT NULL DEFAULT 0 CHECK (latest_published_version_number >= 0),
    latest_published_version_id UUID NULL,
    document_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT whiteboard_documents_id_tenant_unique UNIQUE (id, tenant_id),
    CONSTRAINT whiteboard_documents_lesson_fk
        FOREIGN KEY (lesson_id, tenant_id) REFERENCES public.lessons(id, tenant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_whiteboard_documents_tenant_updated
    ON public.whiteboard_documents(tenant_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_whiteboard_documents_tenant_status
    ON public.whiteboard_documents(tenant_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_whiteboard_documents_tenant_lesson
    ON public.whiteboard_documents(tenant_id, lesson_id)
    WHERE lesson_id IS NOT NULL;

ALTER TABLE public.whiteboard_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whiteboard_documents FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whiteboard_documents_tenant_isolation ON public.whiteboard_documents;

CREATE POLICY whiteboard_documents_tenant_isolation ON public.whiteboard_documents
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.whiteboard_documents FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.whiteboard_documents TO tutorgrid_app;
    END IF;
END
$$;

-- 3. Immutable published whiteboard_versions snapshots
CREATE TABLE IF NOT EXISTS public.whiteboard_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    board_id UUID NOT NULL,
    version_number INT NOT NULL CHECK (version_number >= 1),
    published_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    change_summary TEXT NOT NULL DEFAULT '',
    snapshot_schema_version INT NOT NULL DEFAULT 1 CHECK (snapshot_schema_version >= 1),
    snapshot JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT whiteboard_versions_board_fk
        FOREIGN KEY (board_id, tenant_id) REFERENCES public.whiteboard_documents(id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT whiteboard_versions_board_version_unique UNIQUE (board_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_whiteboard_versions_board_desc
    ON public.whiteboard_versions(tenant_id, board_id, version_number DESC);

-- Link latest_published_version_id on whiteboard_documents to whiteboard_versions
ALTER TABLE public.whiteboard_documents
    DROP CONSTRAINT IF EXISTS whiteboard_documents_latest_version_fk;

ALTER TABLE public.whiteboard_documents
    ADD CONSTRAINT whiteboard_documents_latest_version_fk
    FOREIGN KEY (latest_published_version_id) REFERENCES public.whiteboard_versions(id);

-- 4. Defense-in-depth immutability trigger on public.whiteboard_versions
CREATE OR REPLACE FUNCTION public.prevent_whiteboard_version_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    RAISE EXCEPTION 'published whiteboard_versions are immutable and cannot be updated or deleted'
        USING ERRCODE = 'restrict_violation';
END;
$$;

DROP TRIGGER IF EXISTS trg_whiteboard_versions_immutable ON public.whiteboard_versions;
CREATE TRIGGER trg_whiteboard_versions_immutable
    BEFORE UPDATE OR DELETE ON public.whiteboard_versions
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_whiteboard_version_mutation();

-- 5. Tenant-isolated FORCE ROW LEVEL SECURITY (SELECT and INSERT only for tutorgrid_app)
ALTER TABLE public.whiteboard_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whiteboard_versions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whiteboard_versions_select_policy ON public.whiteboard_versions;
DROP POLICY IF EXISTS whiteboard_versions_insert_policy ON public.whiteboard_versions;

CREATE POLICY whiteboard_versions_select_policy ON public.whiteboard_versions
    FOR SELECT
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY whiteboard_versions_insert_policy ON public.whiteboard_versions
    FOR INSERT
    TO tutorgrid_app
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.whiteboard_versions FROM tutorgrid_app;
        GRANT SELECT, INSERT ON public.whiteboard_versions TO tutorgrid_app;
    END IF;
END
$$;

---- create above / drop below ----

ALTER TABLE public.whiteboard_documents
    DROP CONSTRAINT IF EXISTS whiteboard_documents_latest_version_fk;

DROP POLICY IF EXISTS whiteboard_versions_insert_policy ON public.whiteboard_versions;
DROP POLICY IF EXISTS whiteboard_versions_select_policy ON public.whiteboard_versions;

DROP TRIGGER IF EXISTS trg_whiteboard_versions_immutable ON public.whiteboard_versions;
DROP FUNCTION IF EXISTS public.prevent_whiteboard_version_mutation();

DROP TABLE IF EXISTS public.whiteboard_versions;

DROP POLICY IF EXISTS whiteboard_documents_tenant_isolation ON public.whiteboard_documents;

DROP TABLE IF EXISTS public.whiteboard_documents;

DELETE FROM public.lesson_blocks
WHERE block_type = 'whiteboard_ref';

ALTER TABLE public.lesson_blocks
    DROP CONSTRAINT IF EXISTS lesson_blocks_block_type_check;

ALTER TABLE public.lesson_blocks
    ADD CONSTRAINT lesson_blocks_block_type_check
    CHECK (block_type IN (
        'rich_text',
        'resource_attachment',
        'math_equation',
        'code_snippet',
        'table',
        'worked_example',
        'teacher_note'
    ));
