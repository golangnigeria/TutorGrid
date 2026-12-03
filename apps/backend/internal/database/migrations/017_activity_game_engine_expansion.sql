-- ============================================================================
-- Migration 017: Phase 5 Educational Activity & Wayground-Style Game Engine
-- Expands activity catalog to 5 declarative types, adds 3 gameplay modes,
-- join codes, live participant state (streaks, points, mastery summit, power-ups,
-- spaced redemption), and Lesson Studio activity_ref blocks.
-- Forward-only on dev/prod; down-migration exists strictly for tutorgrid_test parity.
-- ============================================================================

-- 1. Expand activities.activity_type & activity_runs.activity_type to 5 declarative types
ALTER TABLE public.activities
    DROP CONSTRAINT IF EXISTS activities_activity_type_check;
ALTER TABLE public.activities
    ADD CONSTRAINT activities_activity_type_check
    CHECK (activity_type IN ('quick_quiz', 'sort_match', 'fill_blank', 'memory_match', 'diagram_label'));

ALTER TABLE public.activity_runs
    DROP CONSTRAINT IF EXISTS activity_runs_activity_type_check;
ALTER TABLE public.activity_runs
    ADD CONSTRAINT activity_runs_activity_type_check
    CHECK (activity_type IN ('quick_quiz', 'sort_match', 'fill_blank', 'memory_match', 'diagram_label'));

-- 2. Expand lesson_blocks.block_type to include first-class activity_ref blocks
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
        'whiteboard_ref',
        'activity_ref'
    ));

-- 3. Add Wayground-style game engine configuration & live pacing columns on activity_runs
ALTER TABLE public.activity_runs
    ADD COLUMN IF NOT EXISTS gameplay_mode TEXT NOT NULL DEFAULT 'classic_focus'
        CHECK (gameplay_mode IN ('classic_focus', 'live_arena', 'mastery_summit')),
    ADD COLUMN IF NOT EXISTS pacing_mode TEXT NOT NULL DEFAULT 'self_paced'
        CHECK (pacing_mode IN ('self_paced', 'teacher_paced')),
    ADD COLUMN IF NOT EXISTS mastery_goal_percent INT NOT NULL DEFAULT 80
        CHECK (mastery_goal_percent BETWEEN 50 AND 100),
    ADD COLUMN IF NOT EXISTS powerups_enabled BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS show_leaderboard BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS time_limit_seconds INT NOT NULL DEFAULT 0
        CHECK (time_limit_seconds BETWEEN 0 AND 3600),
    ADD COLUMN IF NOT EXISTS current_step_index INT NOT NULL DEFAULT 0
        CHECK (current_step_index >= 0),
    ADD COLUMN IF NOT EXISTS join_code TEXT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_activity_runs_tenant_active_join_code
    ON public.activity_runs(tenant_id, join_code)
    WHERE join_code IS NOT NULL AND state <> 'ended';

CREATE INDEX IF NOT EXISTS idx_activity_runs_tenant_state
    ON public.activity_runs(tenant_id, state, updated_at DESC);

-- 4. Server-authoritative live game participant state (streaks, points, true accuracy,
--    Mastery Summit climb tier, Power-Up inventory & spaced-repetition redemption queue)
CREATE TABLE IF NOT EXISTS public.activity_run_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    run_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL DEFAULT '',
    game_points INT NOT NULL DEFAULT 0 CHECK (game_points >= 0),
    raw_score INT NOT NULL DEFAULT 0 CHECK (raw_score >= 0),
    max_raw_score INT NOT NULL DEFAULT 0 CHECK (max_raw_score >= 0),
    accuracy_percent INT NOT NULL DEFAULT 0 CHECK (accuracy_percent BETWEEN 0 AND 100),
    current_streak INT NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
    best_streak INT NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
    summit_tier INT NOT NULL DEFAULT 0 CHECK (summit_tier BETWEEN 0 AND 100),
    completed_step_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    step_outcomes JSONB NOT NULL DEFAULT '{}'::jsonb,
    redemption_queue JSONB NOT NULL DEFAULT '[]'::jsonb,
    powerups_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    active_powerup TEXT NOT NULL DEFAULT '',
    idempotency_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
    finished_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT activity_run_participants_run_user_unique UNIQUE (run_id, user_id),
    CONSTRAINT activity_run_participants_run_fk
        FOREIGN KEY (run_id, tenant_id) REFERENCES public.activity_runs(id, tenant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_activity_run_participants_leaderboard
    ON public.activity_run_participants(tenant_id, run_id, game_points DESC, accuracy_percent DESC, updated_at ASC);

ALTER TABLE public.activity_run_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_run_participants FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS activity_run_participants_tenant_isolation ON public.activity_run_participants;
CREATE POLICY activity_run_participants_tenant_isolation ON public.activity_run_participants
    FOR ALL
    TO tutorgrid_app
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
    WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.activity_run_participants FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_run_participants TO tutorgrid_app;
    END IF;
END
$$;

---- create above / drop below ----

DROP POLICY IF EXISTS activity_run_participants_tenant_isolation ON public.activity_run_participants;
DROP TABLE IF EXISTS public.activity_run_participants;

DROP INDEX IF EXISTS public.idx_activity_runs_tenant_state;
DROP INDEX IF EXISTS public.idx_activity_runs_tenant_active_join_code;

ALTER TABLE public.activity_runs
    DROP COLUMN IF EXISTS join_code,
    DROP COLUMN IF EXISTS current_step_index,
    DROP COLUMN IF EXISTS time_limit_seconds,
    DROP COLUMN IF EXISTS show_leaderboard,
    DROP COLUMN IF EXISTS powerups_enabled,
    DROP COLUMN IF EXISTS mastery_goal_percent,
    DROP COLUMN IF EXISTS pacing_mode,
    DROP COLUMN IF EXISTS gameplay_mode;

DELETE FROM public.lesson_blocks WHERE block_type = 'activity_ref';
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

DELETE FROM public.activity_runs WHERE activity_type NOT IN ('quick_quiz', 'sort_match');
ALTER TABLE public.activity_runs
    DROP CONSTRAINT IF EXISTS activity_runs_activity_type_check;
ALTER TABLE public.activity_runs
    ADD CONSTRAINT activity_runs_activity_type_check
    CHECK (activity_type IN ('quick_quiz', 'sort_match'));

DELETE FROM public.activities WHERE activity_type NOT IN ('quick_quiz', 'sort_match');
ALTER TABLE public.activities
    DROP CONSTRAINT IF EXISTS activities_activity_type_check;
ALTER TABLE public.activities
    ADD CONSTRAINT activities_activity_type_check
    CHECK (activity_type IN ('quick_quiz', 'sort_match'));
