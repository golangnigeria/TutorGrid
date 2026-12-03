-- ============================================================================
-- Migration 013: Live Classroom Engine (Sessions, Participants, Scoped Invites, Events)
-- Resolves OD-04 (Scoped guest classroom invites + OAuth members) & OD-05 (Media-disabled defaults).
-- ============================================================================

-- 0. Ensure composite tenant-safe unique constraint on lesson_versions
ALTER TABLE public.lesson_versions
    DROP CONSTRAINT IF EXISTS lesson_versions_id_tenant_unique;
ALTER TABLE public.lesson_versions
    ADD CONSTRAINT lesson_versions_id_tenant_unique UNIQUE (id, tenant_id);

-- 1. Live Classroom Sessions (pinned to immutable lesson_version_id; isolated whiteboard_session_id)
CREATE TABLE IF NOT EXISTS public.classrooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    host_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    lesson_id UUID NOT NULL,
    lesson_version_id UUID NOT NULL,
    lesson_version_number INT NOT NULL CHECK (lesson_version_number >= 1),
    whiteboard_session_id UUID NULL,
    title TEXT NOT NULL,
    livekit_room_name TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'ready'
        CHECK (status IN ('ready', 'active', 'paused', 'ended')),
    stage_focus TEXT NOT NULL DEFAULT 'lesson'
        CHECK (stage_focus IN ('lesson', 'whiteboard', 'activity')),
    lesson_navigation_mode TEXT NOT NULL DEFAULT 'guided'
        CHECK (lesson_navigation_mode IN ('guided', 'flexible')),
    active_section_id UUID NULL,
    active_activity_run_id UUID NULL,
    default_learner_audio BOOLEAN NOT NULL DEFAULT false,
    default_learner_video BOOLEAN NOT NULL DEFAULT false,
    default_learner_screen BOOLEAN NOT NULL DEFAULT false,
    started_at TIMESTAMPTZ NULL,
    paused_at TIMESTAMPTZ NULL,
    ended_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT classrooms_id_tenant_unique UNIQUE (id, tenant_id),
    CONSTRAINT classrooms_lesson_fk
        FOREIGN KEY (lesson_id, tenant_id) REFERENCES public.lessons(id, tenant_id) ON DELETE RESTRICT,
    CONSTRAINT classrooms_lesson_version_fk
        FOREIGN KEY (lesson_version_id, tenant_id) REFERENCES public.lesson_versions(id, tenant_id) ON DELETE RESTRICT,
    CONSTRAINT classrooms_wb_session_fk
        FOREIGN KEY (whiteboard_session_id, tenant_id) REFERENCES public.whiteboard_sessions(id, tenant_id) ON DELETE SET NULL,
    CONSTRAINT classrooms_activity_run_fk
        FOREIGN KEY (active_activity_run_id, tenant_id) REFERENCES public.activity_runs(id, tenant_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_classrooms_tenant_updated
    ON public.classrooms(tenant_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_classrooms_tenant_status
    ON public.classrooms(tenant_id, status, updated_at DESC);

ALTER TABLE public.classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classrooms FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS classrooms_tenant_isolation ON public.classrooms;
CREATE POLICY classrooms_tenant_isolation ON public.classrooms
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.classrooms FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.classrooms TO tutorgrid_app;
    END IF;
END
$$;

-- 2. Scoped, Revocable Classroom Guest Invite Tokens (OD-04: stores SHA-256 hash ONLY)
CREATE TABLE IF NOT EXISTS public.classroom_invites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    classroom_id UUID NOT NULL,
    created_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    label TEXT NOT NULL DEFAULT '',
    token_hash BYTEA NOT NULL UNIQUE,
    max_uses INT NOT NULL DEFAULT 50 CHECK (max_uses >= 1),
    use_count INT NOT NULL DEFAULT 0 CHECK (use_count >= 0),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT classroom_invites_id_tenant_unique UNIQUE (id, tenant_id),
    CONSTRAINT classroom_invites_classroom_fk
        FOREIGN KEY (classroom_id, tenant_id) REFERENCES public.classrooms(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_classroom_invites_classroom
    ON public.classroom_invites(tenant_id, classroom_id, created_at DESC);

ALTER TABLE public.classroom_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classroom_invites FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS classroom_invites_tenant_isolation ON public.classroom_invites;
CREATE POLICY classroom_invites_tenant_isolation ON public.classroom_invites
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Dedicated non-login, non-superuser, NOBYPASSRLS role owning invite-hash pointer lookup
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_classroom_invite_definer') THEN
        CREATE ROLE tutorgrid_classroom_invite_definer
            NOLOGIN
            NOSUPERUSER
            NOCREATEDB
            NOCREATEROLE
            NOINHERIT
            NOREPLICATION
            NOBYPASSRLS;
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO tutorgrid_classroom_invite_definer;
REVOKE ALL ON TABLE public.classroom_invites FROM tutorgrid_classroom_invite_definer;
GRANT SELECT (id, tenant_id, classroom_id, token_hash, max_uses, use_count, expires_at, revoked_at)
    ON public.classroom_invites TO tutorgrid_classroom_invite_definer;

DROP POLICY IF EXISTS classroom_invites_lookup_pointer_select ON public.classroom_invites;
CREATE POLICY classroom_invites_lookup_pointer_select ON public.classroom_invites
    FOR SELECT
    TO tutorgrid_classroom_invite_definer
    USING (revoked_at IS NULL);

CREATE OR REPLACE FUNCTION public.classroom_lookup_invite_by_hash(p_token_hash BYTEA)
RETURNS TABLE (
    tenant_id UUID,
    classroom_id UUID,
    invite_id UUID
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT ci.tenant_id, ci.classroom_id, ci.id AS invite_id
    FROM public.classroom_invites ci
    WHERE ci.token_hash = p_token_hash
      AND ci.revoked_at IS NULL
      AND ci.expires_at > NOW()
      AND ci.use_count < ci.max_uses
    LIMIT 1;
$$;

ALTER FUNCTION public.classroom_lookup_invite_by_hash(BYTEA)
    OWNER TO tutorgrid_classroom_invite_definer;

REVOKE ALL ON FUNCTION public.classroom_lookup_invite_by_hash(BYTEA) FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.classroom_invites FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.classroom_invites TO tutorgrid_app;
        GRANT EXECUTE ON FUNCTION public.classroom_lookup_invite_by_hash(BYTEA) TO tutorgrid_app;
    END IF;
END
$$;

-- 3. Classroom Participants & Persisted Media Permissions (OD-05: learners start media-disabled)
CREATE TABLE IF NOT EXISTS public.classroom_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    classroom_id UUID NOT NULL,
    user_id UUID NULL REFERENCES public.users(id) ON DELETE CASCADE,
    is_guest BOOLEAN NOT NULL DEFAULT false,
    invite_id UUID NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('teacher', 'learner')),
    status TEXT NOT NULL DEFAULT 'joined'
        CHECK (status IN ('joined', 'left', 'revoked')),
    can_publish_audio BOOLEAN NOT NULL DEFAULT false,
    can_publish_video BOOLEAN NOT NULL DEFAULT false,
    can_publish_screen BOOLEAN NOT NULL DEFAULT false,
    hand_raised BOOLEAN NOT NULL DEFAULT false,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at TIMESTAMPTZ NULL,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT classroom_participants_id_tenant_unique UNIQUE (id, tenant_id),
    CONSTRAINT classroom_participants_classroom_fk
        FOREIGN KEY (classroom_id, tenant_id) REFERENCES public.classrooms(id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT classroom_participants_invite_fk
        FOREIGN KEY (invite_id, tenant_id) REFERENCES public.classroom_invites(id, tenant_id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_classroom_participants_user_unique
    ON public.classroom_participants(classroom_id, user_id)
    WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_classroom_participants_classroom
    ON public.classroom_participants(tenant_id, classroom_id, joined_at ASC);

ALTER TABLE public.classroom_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classroom_participants FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS classroom_participants_tenant_isolation ON public.classroom_participants;
CREATE POLICY classroom_participants_tenant_isolation ON public.classroom_participants
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.classroom_participants FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.classroom_participants TO tutorgrid_app;
    END IF;
END
$$;

-- 4. Meaningful Classroom Event Audit Trail
CREATE TABLE IF NOT EXISTS public.classroom_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    classroom_id UUID NOT NULL,
    actor_participant_id UUID NULL,
    actor_user_id UUID NULL,
    event_type TEXT NOT NULL,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT classroom_events_classroom_fk
        FOREIGN KEY (classroom_id, tenant_id) REFERENCES public.classrooms(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_classroom_events_classroom
    ON public.classroom_events(tenant_id, classroom_id, created_at DESC);

ALTER TABLE public.classroom_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classroom_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS classroom_events_tenant_isolation ON public.classroom_events;
CREATE POLICY classroom_events_tenant_isolation ON public.classroom_events
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.classroom_events FROM tutorgrid_app;
        GRANT SELECT, INSERT ON public.classroom_events TO tutorgrid_app;
    END IF;
END
$$;

-- 5. Allow verified guest classroom learners (OD-04) to submit idempotent classroom activity responses
ALTER TABLE public.activity_responses
    ALTER COLUMN participant_user_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS guest_participant_id UUID NULL,
    ADD COLUMN IF NOT EXISTS participant_display_name TEXT NOT NULL DEFAULT '';

ALTER TABLE public.activity_responses
    DROP CONSTRAINT IF EXISTS activity_responses_guest_fk;
ALTER TABLE public.activity_responses
    ADD CONSTRAINT activity_responses_guest_fk
        FOREIGN KEY (guest_participant_id, tenant_id)
        REFERENCES public.classroom_participants(id, tenant_id)
        ON DELETE CASCADE;

ALTER TABLE public.activity_responses
    DROP CONSTRAINT IF EXISTS activity_responses_actor_check;
ALTER TABLE public.activity_responses
    ADD CONSTRAINT activity_responses_actor_check CHECK (
        (participant_user_id IS NOT NULL AND guest_participant_id IS NULL) OR
        (participant_user_id IS NULL AND guest_participant_id IS NOT NULL)
    );

CREATE UNIQUE INDEX IF NOT EXISTS idx_activity_responses_guest_idempotency
    ON public.activity_responses(run_id, guest_participant_id, idempotency_key)
    WHERE guest_participant_id IS NOT NULL;

---- create above / drop below ----

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'activity_responses'
          AND column_name = 'guest_participant_id'
    ) THEN
        DELETE FROM public.activity_responses WHERE guest_participant_id IS NOT NULL;
    END IF;
END
$$;
DROP INDEX IF EXISTS public.idx_activity_responses_guest_idempotency;
ALTER TABLE public.activity_responses
    DROP CONSTRAINT IF EXISTS activity_responses_actor_check,
    DROP CONSTRAINT IF EXISTS activity_responses_guest_fk,
    DROP COLUMN IF EXISTS participant_display_name,
    DROP COLUMN IF EXISTS guest_participant_id,
    ALTER COLUMN participant_user_id SET NOT NULL;

DROP POLICY IF EXISTS classroom_events_tenant_isolation ON public.classroom_events;
DROP TABLE IF EXISTS public.classroom_events;

DROP POLICY IF EXISTS classroom_participants_tenant_isolation ON public.classroom_participants;
DROP TABLE IF EXISTS public.classroom_participants;

DROP FUNCTION IF EXISTS public.classroom_lookup_invite_by_hash(BYTEA);
DROP POLICY IF EXISTS classroom_invites_lookup_pointer_select ON public.classroom_invites;
DROP POLICY IF EXISTS classroom_invites_tenant_isolation ON public.classroom_invites;
DROP TABLE IF EXISTS public.classroom_invites;

DROP POLICY IF EXISTS classrooms_tenant_isolation ON public.classrooms;
DROP TABLE IF EXISTS public.classrooms;

ALTER TABLE public.lesson_versions
    DROP CONSTRAINT IF EXISTS lesson_versions_id_tenant_unique;
