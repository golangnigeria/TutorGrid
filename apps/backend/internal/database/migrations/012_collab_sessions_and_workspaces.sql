-- ============================================================================
-- Migration 012: Go Collaboration Core (Live Sessions, Workspaces, Ops, Snapshots)
-- Per ADR 0008: Strict separation between prepared boards/versions and live sessions.
-- ============================================================================

-- 0. Ensure composite tenant-safe unique constraint on whiteboard_versions
ALTER TABLE public.whiteboard_versions
    DROP CONSTRAINT IF EXISTS whiteboard_versions_id_tenant_unique;
ALTER TABLE public.whiteboard_versions
    ADD CONSTRAINT whiteboard_versions_id_tenant_unique UNIQUE (id, tenant_id);

-- 1. Live Collaborative Whiteboard Sessions
CREATE TABLE IF NOT EXISTS public.whiteboard_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    source_board_id UUID NOT NULL,
    source_version_id UUID NULL,
    source_version_number INT NULL CHECK (source_version_number IS NULL OR source_version_number >= 1),
    host_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    collaboration_mode TEXT NOT NULL DEFAULT 'teacher_only'
        CHECK (collaboration_mode IN (
            'teacher_only',
            'learner_view_only',
            'learner_annotate',
            'selected_objects',
            'individual_workspaces',
            'group_workspaces'
        )),
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'paused', 'ended')),
    active_page_id TEXT NOT NULL DEFAULT '',
    follow_teacher BOOLEAN NOT NULL DEFAULT true,
    main_workspace_id UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ NULL,
    CONSTRAINT whiteboard_sessions_id_tenant_unique UNIQUE (id, tenant_id),
    CONSTRAINT whiteboard_sessions_board_fk
        FOREIGN KEY (source_board_id, tenant_id) REFERENCES public.whiteboard_documents(id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT whiteboard_sessions_version_fk
        FOREIGN KEY (source_version_id, tenant_id) REFERENCES public.whiteboard_versions(id, tenant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_whiteboard_sessions_tenant_board
    ON public.whiteboard_sessions(tenant_id, source_board_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whiteboard_sessions_tenant_status
    ON public.whiteboard_sessions(tenant_id, status, updated_at DESC);

ALTER TABLE public.whiteboard_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whiteboard_sessions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whiteboard_sessions_tenant_isolation ON public.whiteboard_sessions;
CREATE POLICY whiteboard_sessions_tenant_isolation ON public.whiteboard_sessions
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.whiteboard_sessions FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.whiteboard_sessions TO tutorgrid_app;
    END IF;
END
$$;

-- 2. Isolated Live Workspaces ('main', 'individual', 'group')
CREATE TABLE IF NOT EXISTS public.whiteboard_workspaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    session_id UUID NOT NULL,
    workspace_kind TEXT NOT NULL CHECK (workspace_kind IN ('main', 'individual', 'group')),
    owner_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
    group_label TEXT NOT NULL DEFAULT '',
    member_user_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
    current_seq BIGINT NOT NULL DEFAULT 0 CHECK (current_seq >= 0),
    snapshot_seq BIGINT NOT NULL DEFAULT 0 CHECK (snapshot_seq >= 0),
    schema_version INT NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
    document_json JSONB NOT NULL,
    locked BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT whiteboard_workspaces_id_tenant_unique UNIQUE (id, tenant_id),
    CONSTRAINT whiteboard_workspaces_session_fk
        FOREIGN KEY (session_id, tenant_id) REFERENCES public.whiteboard_sessions(id, tenant_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wb_workspaces_one_main
    ON public.whiteboard_workspaces(session_id)
    WHERE workspace_kind = 'main';

CREATE UNIQUE INDEX IF NOT EXISTS idx_wb_workspaces_individual_owner
    ON public.whiteboard_workspaces(session_id, owner_user_id)
    WHERE workspace_kind = 'individual' AND owner_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wb_workspaces_tenant_session
    ON public.whiteboard_workspaces(tenant_id, session_id, workspace_kind);

ALTER TABLE public.whiteboard_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whiteboard_workspaces FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whiteboard_workspaces_tenant_isolation ON public.whiteboard_workspaces;
CREATE POLICY whiteboard_workspaces_tenant_isolation ON public.whiteboard_workspaces
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.whiteboard_workspaces FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.whiteboard_workspaces TO tutorgrid_app;
    END IF;
END
$$;

-- 3. Sequenced, Authoritative Collaboration Operation Log
CREATE TABLE IF NOT EXISTS public.whiteboard_ops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL,
    seq BIGINT NOT NULL CHECK (seq >= 1),
    actor_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    actor_role TEXT NOT NULL,
    command_id TEXT NOT NULL,
    command_type TEXT NOT NULL,
    page_id TEXT NOT NULL DEFAULT '',
    op_json JSONB NOT NULL,
    inverse_op_json JSONB NULL,
    hlc_ts TEXT NOT NULL,
    reverted_by_seq BIGINT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT whiteboard_ops_workspace_fk
        FOREIGN KEY (workspace_id, tenant_id) REFERENCES public.whiteboard_workspaces(id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT whiteboard_ops_workspace_seq_unique UNIQUE (workspace_id, seq),
    CONSTRAINT whiteboard_ops_idempotency_unique UNIQUE (workspace_id, actor_user_id, command_id)
);

CREATE INDEX IF NOT EXISTS idx_whiteboard_ops_workspace_seq
    ON public.whiteboard_ops(tenant_id, workspace_id, seq ASC);

CREATE INDEX IF NOT EXISTS idx_whiteboard_ops_actor_seq
    ON public.whiteboard_ops(tenant_id, workspace_id, actor_user_id, seq DESC);

ALTER TABLE public.whiteboard_ops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whiteboard_ops FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whiteboard_ops_tenant_isolation ON public.whiteboard_ops;
CREATE POLICY whiteboard_ops_tenant_isolation ON public.whiteboard_ops
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.whiteboard_ops FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE ON public.whiteboard_ops TO tutorgrid_app;
    END IF;
END
$$;

-- 4. Compacted Workspace Checkpoints (for fast reconnect catch-up + tail ops)
CREATE TABLE IF NOT EXISTS public.whiteboard_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL,
    snapshot_seq BIGINT NOT NULL CHECK (snapshot_seq >= 0),
    schema_version INT NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
    document_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT whiteboard_snapshots_workspace_fk
        FOREIGN KEY (workspace_id, tenant_id) REFERENCES public.whiteboard_workspaces(id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT whiteboard_snapshots_workspace_seq_unique UNIQUE (workspace_id, snapshot_seq)
);

CREATE INDEX IF NOT EXISTS idx_whiteboard_snapshots_workspace_desc
    ON public.whiteboard_snapshots(tenant_id, workspace_id, snapshot_seq DESC);

ALTER TABLE public.whiteboard_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whiteboard_snapshots FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whiteboard_snapshots_tenant_isolation ON public.whiteboard_snapshots;
CREATE POLICY whiteboard_snapshots_tenant_isolation ON public.whiteboard_snapshots
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.whiteboard_snapshots FROM tutorgrid_app;
        GRANT SELECT, INSERT, DELETE ON public.whiteboard_snapshots TO tutorgrid_app;
    END IF;
END
$$;

---- create above / drop below ----

DROP POLICY IF EXISTS whiteboard_snapshots_tenant_isolation ON public.whiteboard_snapshots;
DROP TABLE IF EXISTS public.whiteboard_snapshots;

DROP POLICY IF EXISTS whiteboard_ops_tenant_isolation ON public.whiteboard_ops;
DROP TABLE IF EXISTS public.whiteboard_ops;

DROP POLICY IF EXISTS whiteboard_workspaces_tenant_isolation ON public.whiteboard_workspaces;
DROP TABLE IF EXISTS public.whiteboard_workspaces;

DROP POLICY IF EXISTS whiteboard_sessions_tenant_isolation ON public.whiteboard_sessions;
DROP TABLE IF EXISTS public.whiteboard_sessions;

ALTER TABLE public.whiteboard_versions
    DROP CONSTRAINT IF EXISTS whiteboard_versions_id_tenant_unique;
