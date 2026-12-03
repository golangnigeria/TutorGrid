-- ============================================================================
-- Migration 010: Whiteboard Source Lesson Version Pinning (Immutable Snapshot)
-- ============================================================================

ALTER TABLE public.whiteboard_documents
    ADD COLUMN IF NOT EXISTS source_lesson_version_id UUID NULL
        REFERENCES public.lesson_versions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS source_lesson_version_number INT NULL
        CHECK (source_lesson_version_number IS NULL OR source_lesson_version_number >= 1);

CREATE INDEX IF NOT EXISTS idx_whiteboard_documents_source_lesson_version
    ON public.whiteboard_documents(tenant_id, source_lesson_version_id)
    WHERE source_lesson_version_id IS NOT NULL;

---- create above / drop below ----

DROP INDEX IF EXISTS public.idx_whiteboard_documents_source_lesson_version;

ALTER TABLE public.whiteboard_documents
    DROP COLUMN IF EXISTS source_lesson_version_number,
    DROP COLUMN IF EXISTS source_lesson_version_id;
