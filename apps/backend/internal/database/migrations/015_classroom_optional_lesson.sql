-- ============================================================================
-- Migration 015: Optional Pinned Lesson on Live Classrooms
-- Enables board-only and instant blank whiteboard Live Classrooms plus
-- mid-session immutable lesson pinning. Forward-only on dev/prod.
-- ============================================================================

ALTER TABLE public.classrooms
    ALTER COLUMN lesson_id DROP NOT NULL,
    ALTER COLUMN lesson_version_id DROP NOT NULL,
    ALTER COLUMN lesson_version_number DROP NOT NULL;

ALTER TABLE public.classrooms
    DROP CONSTRAINT IF EXISTS classrooms_lesson_triplet_check;
ALTER TABLE public.classrooms
    ADD CONSTRAINT classrooms_lesson_triplet_check CHECK (
        (lesson_id IS NULL AND lesson_version_id IS NULL AND lesson_version_number IS NULL) OR
        (lesson_id IS NOT NULL AND lesson_version_id IS NOT NULL AND lesson_version_number IS NOT NULL)
    );

---- create above / drop below ----

DELETE FROM public.classrooms WHERE lesson_id IS NULL OR lesson_version_id IS NULL OR lesson_version_number IS NULL;

ALTER TABLE public.classrooms
    DROP CONSTRAINT IF EXISTS classrooms_lesson_triplet_check;

ALTER TABLE public.classrooms
    ALTER COLUMN lesson_id SET NOT NULL,
    ALTER COLUMN lesson_version_id SET NOT NULL,
    ALTER COLUMN lesson_version_number SET NOT NULL;
