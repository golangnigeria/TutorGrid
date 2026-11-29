-- ============================================================================
-- Migration 006: Lesson Studio Core (Lessons, 2-Level Sections, Typed Blocks)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.lessons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    created_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    updated_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '',
    grade_band TEXT NOT NULL DEFAULT '',
    age_range TEXT NOT NULL DEFAULT '',
    topic TEXT NOT NULL DEFAULT '',
    subtopics TEXT[] NOT NULL DEFAULT '{}',
    estimated_duration_minutes INT NULL CHECK (estimated_duration_minutes >= 0 AND estimated_duration_minutes <= 1440),
    density_mode TEXT NOT NULL DEFAULT 'middle'
        CHECK (density_mode IN ('early_learners', 'primary', 'middle', 'high_school')),
    instructional_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    draft_revision INT NOT NULL DEFAULT 1 CHECK (draft_revision >= 1),
    latest_published_version_number INT NOT NULL DEFAULT 0 CHECK (latest_published_version_number >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT lessons_id_tenant_unique UNIQUE (id, tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_lessons_tenant_status_updated
    ON public.lessons(tenant_id, status, updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_lessons_tenant_creator
    ON public.lessons(tenant_id, created_by_user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.lesson_sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL,
    parent_section_id UUID NULL REFERENCES public.lesson_sections(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    stage_tag TEXT NULL CHECK (stage_tag IN (
        'introduction',
        'explanation',
        'demonstration',
        'guided_practice',
        'independent_practice',
        'assessment',
        'conclusion'
    )),
    estimated_minutes INT NULL CHECK (estimated_minutes >= 0 AND estimated_minutes <= 600),
    position INT NOT NULL CHECK (position >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT lesson_sections_lesson_fk
        FOREIGN KEY (lesson_id, tenant_id) REFERENCES public.lessons(id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT lesson_sections_id_tenant_lesson_unique UNIQUE (id, tenant_id, lesson_id)
);

CREATE INDEX IF NOT EXISTS idx_lesson_sections_lesson_order
    ON public.lesson_sections(tenant_id, lesson_id, parent_section_id, position ASC, id ASC);

CREATE TABLE IF NOT EXISTS public.lesson_blocks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL,
    section_id UUID NOT NULL,
    block_type TEXT NOT NULL CHECK (block_type IN ('rich_text', 'resource_attachment')),
    schema_version INT NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
    position INT NOT NULL CHECK (position >= 0),
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT lesson_blocks_section_fk
        FOREIGN KEY (section_id, tenant_id, lesson_id)
        REFERENCES public.lesson_sections(id, tenant_id, lesson_id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lesson_blocks_section_order
    ON public.lesson_blocks(tenant_id, lesson_id, section_id, position ASC, id ASC);

-- Enforce strict 2-level outline nesting (Sections -> optional Subsections) within same tenant & lesson
CREATE OR REPLACE FUNCTION public.enforce_lesson_section_max_depth()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_parent_tenant UUID;
    v_parent_lesson UUID;
    v_parent_parent UUID;
BEGIN
    IF NEW.parent_section_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.parent_section_id = NEW.id THEN
        RAISE EXCEPTION 'lesson section cannot reference itself as parent'
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT tenant_id, lesson_id, parent_section_id
    INTO v_parent_tenant, v_parent_lesson, v_parent_parent
    FROM public.lesson_sections
    WHERE id = NEW.parent_section_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'parent section does not exist'
            USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF v_parent_tenant <> NEW.tenant_id OR v_parent_lesson <> NEW.lesson_id THEN
        RAISE EXCEPTION 'parent section must belong to the same tenant and lesson'
            USING ERRCODE = 'check_violation';
    END IF;

    IF v_parent_parent IS NOT NULL THEN
        RAISE EXCEPTION 'lesson outline supports a maximum nesting depth of 2 levels'
            USING ERRCODE = 'check_violation';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.lesson_sections
        WHERE parent_section_id = NEW.id
    ) THEN
        RAISE EXCEPTION 'section with subsections cannot be nested under another section'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lesson_sections_max_depth ON public.lesson_sections;
CREATE TRIGGER trg_lesson_sections_max_depth
    BEFORE INSERT OR UPDATE OF parent_section_id, lesson_id, tenant_id
    ON public.lesson_sections
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_lesson_section_max_depth();

-- Enable & force tenant-isolated Row-Level Security for tutorgrid_app
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons FORCE ROW LEVEL SECURITY;

ALTER TABLE public.lesson_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_sections FORCE ROW LEVEL SECURITY;

ALTER TABLE public.lesson_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_blocks FORCE ROW LEVEL SECURITY;

-- lessons RLS policies
DROP POLICY IF EXISTS lessons_select_policy ON public.lessons;
DROP POLICY IF EXISTS lessons_insert_policy ON public.lessons;
DROP POLICY IF EXISTS lessons_update_policy ON public.lessons;
DROP POLICY IF EXISTS lessons_delete_policy ON public.lessons;

CREATE POLICY lessons_select_policy ON public.lessons
    FOR SELECT
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY lessons_insert_policy ON public.lessons
    FOR INSERT
    TO tutorgrid_app
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY lessons_update_policy ON public.lessons
    FOR UPDATE
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY lessons_delete_policy ON public.lessons
    FOR DELETE
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- lesson_sections RLS policies
DROP POLICY IF EXISTS lesson_sections_select_policy ON public.lesson_sections;
DROP POLICY IF EXISTS lesson_sections_insert_policy ON public.lesson_sections;
DROP POLICY IF EXISTS lesson_sections_update_policy ON public.lesson_sections;
DROP POLICY IF EXISTS lesson_sections_delete_policy ON public.lesson_sections;

CREATE POLICY lesson_sections_select_policy ON public.lesson_sections
    FOR SELECT
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY lesson_sections_insert_policy ON public.lesson_sections
    FOR INSERT
    TO tutorgrid_app
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY lesson_sections_update_policy ON public.lesson_sections
    FOR UPDATE
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY lesson_sections_delete_policy ON public.lesson_sections
    FOR DELETE
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- lesson_blocks RLS policies
DROP POLICY IF EXISTS lesson_blocks_select_policy ON public.lesson_blocks;
DROP POLICY IF EXISTS lesson_blocks_insert_policy ON public.lesson_blocks;
DROP POLICY IF EXISTS lesson_blocks_update_policy ON public.lesson_blocks;
DROP POLICY IF EXISTS lesson_blocks_delete_policy ON public.lesson_blocks;

CREATE POLICY lesson_blocks_select_policy ON public.lesson_blocks
    FOR SELECT
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY lesson_blocks_insert_policy ON public.lesson_blocks
    FOR INSERT
    TO tutorgrid_app
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY lesson_blocks_update_policy ON public.lesson_blocks
    FOR UPDATE
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY lesson_blocks_delete_policy ON public.lesson_blocks
    FOR DELETE
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.lessons TO tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.lesson_sections TO tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.lesson_blocks TO tutorgrid_app;
    END IF;
END
$$;

---- create above / drop below ----

DROP POLICY IF EXISTS lesson_blocks_delete_policy ON public.lesson_blocks;
DROP POLICY IF EXISTS lesson_blocks_update_policy ON public.lesson_blocks;
DROP POLICY IF EXISTS lesson_blocks_insert_policy ON public.lesson_blocks;
DROP POLICY IF EXISTS lesson_blocks_select_policy ON public.lesson_blocks;

DROP POLICY IF EXISTS lesson_sections_delete_policy ON public.lesson_sections;
DROP POLICY IF EXISTS lesson_sections_update_policy ON public.lesson_sections;
DROP POLICY IF EXISTS lesson_sections_insert_policy ON public.lesson_sections;
DROP POLICY IF EXISTS lesson_sections_select_policy ON public.lesson_sections;

DROP POLICY IF EXISTS lessons_delete_policy ON public.lessons;
DROP POLICY IF EXISTS lessons_update_policy ON public.lessons;
DROP POLICY IF EXISTS lessons_insert_policy ON public.lessons;
DROP POLICY IF EXISTS lessons_select_policy ON public.lessons;

DROP TRIGGER IF EXISTS trg_lesson_sections_max_depth ON public.lesson_sections;
DROP FUNCTION IF EXISTS public.enforce_lesson_section_max_depth();

DROP TABLE IF EXISTS public.lesson_blocks;
DROP TABLE IF EXISTS public.lesson_sections;
DROP TABLE IF EXISTS public.lessons;
