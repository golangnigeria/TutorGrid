-- ============================================================================
-- Migration 008: Lesson Templates & Reusable Sections/Blocks Library
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.lesson_reusable_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    created_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    item_type TEXT NOT NULL CHECK (item_type IN ('lesson_template', 'section', 'block')),
    scope TEXT NOT NULL DEFAULT 'personal' CHECK (scope IN ('personal', 'workspace')),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '',
    grade_band TEXT NOT NULL DEFAULT '',
    tags TEXT[] NOT NULL DEFAULT '{}',
    schema_version INT NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reusable_items_tenant_type_scope
    ON public.lesson_reusable_items(tenant_id, item_type, scope, updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_reusable_items_tenant_creator
    ON public.lesson_reusable_items(tenant_id, created_by_user_id, updated_at DESC);

ALTER TABLE public.lesson_reusable_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_reusable_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reusable_items_select_policy ON public.lesson_reusable_items;
DROP POLICY IF EXISTS reusable_items_insert_policy ON public.lesson_reusable_items;
DROP POLICY IF EXISTS reusable_items_update_policy ON public.lesson_reusable_items;
DROP POLICY IF EXISTS reusable_items_delete_policy ON public.lesson_reusable_items;

CREATE POLICY reusable_items_select_policy ON public.lesson_reusable_items
    FOR SELECT
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY reusable_items_insert_policy ON public.lesson_reusable_items
    FOR INSERT
    TO tutorgrid_app
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY reusable_items_update_policy ON public.lesson_reusable_items
    FOR UPDATE
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY reusable_items_delete_policy ON public.lesson_reusable_items
    FOR DELETE
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.lesson_reusable_items TO tutorgrid_app;
    END IF;
END
$$;

---- create above / drop below ----

DROP POLICY IF EXISTS reusable_items_delete_policy ON public.lesson_reusable_items;
DROP POLICY IF EXISTS reusable_items_update_policy ON public.lesson_reusable_items;
DROP POLICY IF EXISTS reusable_items_insert_policy ON public.lesson_reusable_items;
DROP POLICY IF EXISTS reusable_items_select_policy ON public.lesson_reusable_items;

DROP TABLE IF EXISTS public.lesson_reusable_items;
