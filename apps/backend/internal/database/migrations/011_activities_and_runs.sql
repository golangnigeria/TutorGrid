-- ============================================================================
-- Migration 011: Decoupled Educational Activity Engine (Definitions, Versions, Runs, Responses)
-- ============================================================================

-- 1. Prepared Activity Definitions (teacher-authored, strictly declarative JSON config)
CREATE TABLE IF NOT EXISTS public.activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    created_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    updated_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    activity_type TEXT NOT NULL CHECK (activity_type IN ('quick_quiz', 'sort_match')),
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
    config_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT activities_id_tenant_unique UNIQUE (id, tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_activities_tenant_updated
    ON public.activities(tenant_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_activities_tenant_type_status
    ON public.activities(tenant_id, activity_type, status);

ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS activities_tenant_isolation ON public.activities;
CREATE POLICY activities_tenant_isolation ON public.activities
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.activities FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.activities TO tutorgrid_app;
    END IF;
END
$$;

-- 2. Immutable Published Activity Versions
CREATE TABLE IF NOT EXISTS public.activity_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    activity_id UUID NOT NULL,
    version_number INT NOT NULL CHECK (version_number >= 1),
    published_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    change_summary TEXT NOT NULL DEFAULT '',
    snapshot_schema_version INT NOT NULL DEFAULT 1 CHECK (snapshot_schema_version >= 1),
    snapshot JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT activity_versions_id_tenant_unique UNIQUE (id, tenant_id),
    CONSTRAINT activity_versions_activity_fk
        FOREIGN KEY (activity_id, tenant_id) REFERENCES public.activities(id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT activity_versions_activity_version_unique UNIQUE (activity_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_activity_versions_activity_desc
    ON public.activity_versions(tenant_id, activity_id, version_number DESC);

ALTER TABLE public.activities
    DROP CONSTRAINT IF EXISTS activities_latest_version_fk;

ALTER TABLE public.activities
    ADD CONSTRAINT activities_latest_version_fk
    FOREIGN KEY (latest_published_version_id) REFERENCES public.activity_versions(id);

CREATE OR REPLACE FUNCTION public.prevent_activity_version_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    RAISE EXCEPTION 'published activity_versions are immutable and cannot be updated or deleted'
        USING ERRCODE = 'restrict_violation';
END;
$$;

DROP TRIGGER IF EXISTS trg_activity_versions_immutable ON public.activity_versions;
CREATE TRIGGER trg_activity_versions_immutable
    BEFORE UPDATE OR DELETE ON public.activity_versions
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_activity_version_mutation();

ALTER TABLE public.activity_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_versions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS activity_versions_select_policy ON public.activity_versions;
DROP POLICY IF EXISTS activity_versions_insert_policy ON public.activity_versions;

CREATE POLICY activity_versions_select_policy ON public.activity_versions
    FOR SELECT
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE POLICY activity_versions_insert_policy ON public.activity_versions
    FOR INSERT
    TO tutorgrid_app
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.activity_versions FROM tutorgrid_app;
        GRANT SELECT, INSERT ON public.activity_versions TO tutorgrid_app;
    END IF;
END
$$;

-- 3. Isolated Activity Runs (live/preview execution decoupled from prepared boards & activities)
CREATE TABLE IF NOT EXISTS public.activity_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    activity_id UUID NOT NULL,
    activity_version_id UUID NULL,
    launched_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    host_type TEXT NOT NULL CHECK (host_type IN ('whiteboard', 'standalone', 'classroom')),
    host_id UUID NULL,
    host_object_id UUID NULL,
    activity_type TEXT NOT NULL CHECK (activity_type IN ('quick_quiz', 'sort_match')),
    title TEXT NOT NULL,
    density_mode TEXT NOT NULL DEFAULT 'middle'
        CHECK (density_mode IN ('early_learners', 'primary', 'middle', 'high_school')),
    state TEXT NOT NULL DEFAULT 'ready'
        CHECK (state IN ('ready', 'active', 'paused', 'ended', 'reviewing')),
    interaction_mode TEXT NOT NULL DEFAULT 'all_learners'
        CHECK (interaction_mode IN ('teacher_only', 'selected_learners', 'all_learners')),
    allowed_participant_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
    config_snapshot JSONB NOT NULL,
    started_at TIMESTAMPTZ NULL,
    paused_at TIMESTAMPTZ NULL,
    ended_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT activity_runs_id_tenant_unique UNIQUE (id, tenant_id),
    CONSTRAINT activity_runs_activity_fk
        FOREIGN KEY (activity_id, tenant_id) REFERENCES public.activities(id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT activity_runs_version_fk
        FOREIGN KEY (activity_version_id, tenant_id) REFERENCES public.activity_versions(id, tenant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_runs_tenant_host
    ON public.activity_runs(tenant_id, host_type, host_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_runs_tenant_activity
    ON public.activity_runs(tenant_id, activity_id, created_at DESC);

ALTER TABLE public.activity_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_runs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS activity_runs_tenant_isolation ON public.activity_runs;
CREATE POLICY activity_runs_tenant_isolation ON public.activity_runs
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.activity_runs FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_runs TO tutorgrid_app;
    END IF;
END
$$;

-- 4. Server-Validated, Idempotent Learner Activity Responses
CREATE TABLE IF NOT EXISTS public.activity_responses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    run_id UUID NOT NULL,
    participant_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    idempotency_key TEXT NOT NULL,
    attempt_number INT NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
    response_json JSONB NOT NULL,
    score INT NOT NULL DEFAULT 0 CHECK (score >= 0),
    max_score INT NOT NULL DEFAULT 0 CHECK (max_score >= 0),
    is_correct BOOLEAN NOT NULL DEFAULT false,
    duration_ms INT NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT activity_responses_run_fk
        FOREIGN KEY (run_id, tenant_id) REFERENCES public.activity_runs(id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT activity_responses_idempotency_unique UNIQUE (run_id, participant_user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_activity_responses_run_submitted
    ON public.activity_responses(tenant_id, run_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_responses_participant
    ON public.activity_responses(tenant_id, run_id, participant_user_id, attempt_number DESC);

ALTER TABLE public.activity_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_responses FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS activity_responses_tenant_isolation ON public.activity_responses;
CREATE POLICY activity_responses_tenant_isolation ON public.activity_responses
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.activity_responses FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_responses TO tutorgrid_app;
    END IF;
END
$$;

---- create above / drop below ----

DROP POLICY IF EXISTS activity_responses_tenant_isolation ON public.activity_responses;
DROP TABLE IF EXISTS public.activity_responses;

DROP POLICY IF EXISTS activity_runs_tenant_isolation ON public.activity_runs;
DROP TABLE IF EXISTS public.activity_runs;

ALTER TABLE public.activities
    DROP CONSTRAINT IF EXISTS activities_latest_version_fk;

DROP POLICY IF EXISTS activity_versions_insert_policy ON public.activity_versions;
DROP POLICY IF EXISTS activity_versions_select_policy ON public.activity_versions;
DROP TRIGGER IF EXISTS trg_activity_versions_immutable ON public.activity_versions;
DROP FUNCTION IF EXISTS public.prevent_activity_version_mutation();
DROP TABLE IF EXISTS public.activity_versions;

DROP POLICY IF EXISTS activities_tenant_isolation ON public.activities;
DROP TABLE IF EXISTS public.activities;
