-- ============================================================================
-- Migration 014: Whiteboard-First Live Classrooms (Standalone Blank Live Boards)
-- Forward-only on dev/prod; allows isolated classroom whiteboard_sessions without
-- requiring a pre-existing prepared whiteboard_documents row.
-- ============================================================================

ALTER TABLE public.whiteboard_sessions
    ALTER COLUMN source_board_id DROP NOT NULL;

ALTER TABLE public.classrooms
    ALTER COLUMN stage_focus SET DEFAULT 'whiteboard';

---- create above / drop below ----

DELETE FROM public.whiteboard_sessions WHERE source_board_id IS NULL;

ALTER TABLE public.whiteboard_sessions
    ALTER COLUMN source_board_id SET NOT NULL;

ALTER TABLE public.classrooms
    ALTER COLUMN stage_focus SET DEFAULT 'lesson';
