-- ============================================================================
-- Migration 007: Rich STEM/Pedagogical Blocks & Immutable Lesson Versions
-- ============================================================================

-- 1. Expand lesson_blocks.block_type allowlist for Slice 4b STEM & pedagogical blocks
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

-- 2. Immutable published lesson_versions snapshots
CREATE TABLE IF NOT EXISTS public.lesson_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL,
    version_number INT NOT NULL CHECK (version_number >= 1),
    published_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    change_summary TEXT NOT NULL DEFAULT '',
    snapshot_schema_version INT NOT NULL DEFAULT 1 CHECK (snapshot_schema_version >= 1),
    snapshot JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT lesson_versions_lesson_fk
        FOREIGN KEY (lesson_id, tenant_id) REFERENCES public.lessons(id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT lesson_versions_lesson_version_unique UNIQUE (lesson_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_lesson_versions_lesson_desc
    ON public.lesson_versions(tenant_id, lesson_id, version_number DESC);

-- Track latest published version pointer on public.lessons
ALTER TABLE public.lessons
    ADD COLUMN IF NOT EXISTS latest_published_version_id UUID NULL
    REFERENCES public.lesson_versions(id);

-- 3. Defense-in-depth immutability trigger on public.lesson_versions
CREATE OR REPLACE FUNCTION public.prevent_lesson_version_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    RAISE EXCEPTION 'published lesson_versions are immutable and cannot be updated or deleted'
        USING ERRCODE = 'restrict_violation';
END;
$$;

DROP TRIGGER IF EXISTS trg_lesson_versions_immutable ON public.lesson_versions;
CREATE TRIGGER trg_lesson_versions_immutable
    BEFORE UPDATE OR DELETE ON public.lesson_versions
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_lesson_version_mutation();

-- 4. Tenant-isolated FORCE ROW LEVEL SECURITY (SELECT and INSERT only for tutorgrid_app)
ALTER TABLE public.lesson_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_versions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lesson_versions_select_policy ON public.lesson_versions;
DROP POLICY IF EXISTS lesson_versions_insert_policy ON public.lesson_versions;

CREATE POLICY lesson_versions_select_policy ON public.lesson_versions
    FOR SELECT
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY lesson_versions_insert_policy ON public.lesson_versions
    FOR INSERT
    TO tutorgrid_app
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.lesson_versions FROM tutorgrid_app;
        GRANT SELECT, INSERT ON public.lesson_versions TO tutorgrid_app;
    END IF;
END
$$;

---- create above / drop below ----

ALTER TABLE public.lessons
    DROP COLUMN IF EXISTS latest_published_version_id;

DROP POLICY IF EXISTS lesson_versions_insert_policy ON public.lesson_versions;
DROP POLICY IF EXISTS lesson_versions_select_policy ON public.lesson_versions;

DROP TRIGGER IF EXISTS trg_lesson_versions_immutable ON public.lesson_versions;
DROP FUNCTION IF EXISTS public.prevent_lesson_version_mutation();

DROP TABLE IF EXISTS public.lesson_versions;

DELETE FROM public.lesson_blocks
WHERE block_type NOT IN ('rich_text', 'resource_attachment');

ALTER TABLE public.lesson_blocks
    DROP CONSTRAINT IF EXISTS lesson_blocks_block_type_check;

ALTER TABLE public.lesson_blocks
    ADD CONSTRAINT lesson_blocks_block_type_check
    CHECK (block_type IN ('rich_text', 'resource_attachment'));
