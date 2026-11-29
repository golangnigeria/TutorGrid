package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tutorgrid/tutorgrid/internal/database"
	"github.com/tutorgrid/tutorgrid/internal/model"
)

var (
	ErrLessonNotFound        = errors.New("lesson: not found")
	ErrDraftRevisionConflict = errors.New("lesson: draft revision conflict")
)

type LessonRepository struct {
	pool *pgxpool.Pool
}

func NewLessonRepository(pool *pgxpool.Pool) *LessonRepository {
	return &LessonRepository{pool: pool}
}

func scanLesson(row pgx.Row) (model.Lesson, error) {
	var l model.Lesson
	var densityStr, statusStr string
	var metaRaw []byte
	var subtopics []string

	err := row.Scan(
		&l.ID,
		&l.TenantID,
		&l.CreatedByUserID,
		&l.UpdatedByUserID,
		&l.Title,
		&l.Description,
		&l.Subject,
		&l.GradeBand,
		&l.AgeRange,
		&l.Topic,
		&subtopics,
		&l.EstimatedDurationMinutes,
		&densityStr,
		&metaRaw,
		&statusStr,
		&l.DraftRevision,
		&l.LatestPublishedVersionNumber,
		&l.CreatedAt,
		&l.UpdatedAt,
	)
	if err != nil {
		return model.Lesson{}, err
	}
	if subtopics == nil {
		subtopics = []string{}
	}
	l.Subtopics = subtopics
	l.DensityMode = model.DensityMode(densityStr)
	l.Status = model.LessonStatus(statusStr)

	var meta model.InstructionalMeta
	if len(metaRaw) > 0 {
		_ = json.Unmarshal(metaRaw, &meta)
	}
	l.InstructionalMeta = meta.Normalized()
	return l, nil
}

func (r *LessonRepository) CreateLesson(
	ctx context.Context,
	tc model.TenantContext,
	lesson model.Lesson,
	initialSectionTitle string,
	initialStage model.StageTag,
	initialRichText json.RawMessage,
) (model.Lesson, []model.LessonSection, []model.LessonBlock, error) {
	metaBytes, err := json.Marshal(lesson.InstructionalMeta.Normalized())
	if err != nil {
		return model.Lesson{}, nil, nil, fmt.Errorf("repository: marshal instructional_meta: %w", err)
	}
	subtopics := lesson.Subtopics
	if subtopics == nil {
		subtopics = []string{}
	}

	var created model.Lesson
	var sections []model.LessonSection
	var blocks []model.LessonBlock

	err = database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		created, err = scanLesson(tx.QueryRow(ctx, `
			INSERT INTO public.lessons (
				id, tenant_id, created_by_user_id, updated_by_user_id,
				title, description, subject, grade_band, age_range, topic, subtopics,
				estimated_duration_minutes, density_mode, instructional_meta, status
			)
			VALUES (
				@id, @tenant_id, @created_by_user_id, @updated_by_user_id,
				@title, @description, @subject, @grade_band, @age_range, @topic, @subtopics,
				@estimated_duration_minutes, @density_mode, @instructional_meta, 'draft'
			)
			RETURNING id, tenant_id, created_by_user_id, updated_by_user_id,
			          title, description, subject, grade_band, age_range, topic, subtopics,
			          estimated_duration_minutes, density_mode, instructional_meta, status,
			          draft_revision, latest_published_version_number, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":                         lesson.ID,
			"tenant_id":                  tc.TenantID,
			"created_by_user_id":         tc.UserID,
			"updated_by_user_id":         tc.UserID,
			"title":                      lesson.Title,
			"description":                lesson.Description,
			"subject":                    lesson.Subject,
			"grade_band":                 lesson.GradeBand,
			"age_range":                  lesson.AgeRange,
			"topic":                      lesson.Topic,
			"subtopics":                  subtopics,
			"estimated_duration_minutes": lesson.EstimatedDurationMinutes,
			"density_mode":               string(lesson.DensityMode),
			"instructional_meta":         metaBytes,
		}))
		if err != nil {
			return err
		}

		sectionID := uuid.New()
		var sec model.LessonSection
		var stagePtr *string
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.lesson_sections (
				id, tenant_id, lesson_id, parent_section_id, title, stage_tag, position
			)
			VALUES (
				@id, @tenant_id, @lesson_id, NULL, @title, @stage_tag, 0
			)
			RETURNING id, tenant_id, lesson_id, parent_section_id, title, stage_tag, estimated_minutes, position, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":        sectionID,
			"tenant_id": tc.TenantID,
			"lesson_id": created.ID,
			"title":     initialSectionTitle,
			"stage_tag": string(initialStage),
		}).Scan(
			&sec.ID,
			&sec.TenantID,
			&sec.LessonID,
			&sec.ParentSectionID,
			&sec.Title,
			&stagePtr,
			&sec.EstimatedMinutes,
			&sec.Position,
			&sec.CreatedAt,
			&sec.UpdatedAt,
		); err != nil {
			return err
		}
		if stagePtr != nil {
			st := model.StageTag(*stagePtr)
			sec.StageTag = &st
		}
		sections = []model.LessonSection{sec}

		blockID := uuid.New()
		var blk model.LessonBlock
		var blockTypeStr string
		var payloadBytes []byte
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.lesson_blocks (
				id, tenant_id, lesson_id, section_id, block_type, schema_version, position, payload
			)
			VALUES (
				@id, @tenant_id, @lesson_id, @section_id, 'rich_text', 1, 0, @payload
			)
			RETURNING id, tenant_id, lesson_id, section_id, block_type, schema_version, position, payload, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":         blockID,
			"tenant_id":  tc.TenantID,
			"lesson_id":  created.ID,
			"section_id": sec.ID,
			"payload":    []byte(initialRichText),
		}).Scan(
			&blk.ID,
			&blk.TenantID,
			&blk.LessonID,
			&blk.SectionID,
			&blockTypeStr,
			&blk.SchemaVersion,
			&blk.Position,
			&payloadBytes,
			&blk.CreatedAt,
			&blk.UpdatedAt,
		); err != nil {
			return err
		}
		blk.BlockType = model.BlockType(blockTypeStr)
		blk.Payload = json.RawMessage(payloadBytes)
		blocks = []model.LessonBlock{blk}

		return nil
	})
	if err != nil {
		return model.Lesson{}, nil, nil, fmt.Errorf("repository: create lesson: %w", err)
	}
	return created, sections, blocks, nil
}

func (r *LessonRepository) ListLessons(
	ctx context.Context,
	tc model.TenantContext,
	filter model.ListLessonsFilter,
	isAdmin bool,
) ([]model.Lesson, error) {
	limit := filter.Limit
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	searchPattern := "%"
	if s := strings.TrimSpace(filter.Search); s != "" {
		searchPattern = "%" + s + "%"
	}
	subjectFilter := strings.TrimSpace(filter.Subject)
	gradeFilter := strings.TrimSpace(filter.GradeBand)
	statusFilter := strings.TrimSpace(strings.ToLower(filter.Status))

	items := make([]model.Lesson, 0)
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT id, tenant_id, created_by_user_id, updated_by_user_id,
			       title, description, subject, grade_band, age_range, topic, subtopics,
			       estimated_duration_minutes, density_mode, instructional_meta, status,
			       draft_revision, latest_published_version_number, created_at, updated_at
			FROM public.lessons
			WHERE (
				@is_admin
				OR created_by_user_id = @user_id
				OR (latest_published_version_number > 0 AND status <> 'archived')
			)
			  AND (
				title ILIKE @search
				OR subject ILIKE @search
				OR topic ILIKE @search
			  )
			  AND (@subject = '' OR subject ILIKE @subject)
			  AND (@grade_band = '' OR grade_band ILIKE @grade_band)
			  AND (
				(@status = '' AND status <> 'archived')
				OR (@status = 'all')
				OR (@status <> '' AND @status <> 'all' AND status = @status)
			  )
			ORDER BY updated_at DESC, id DESC
			LIMIT @limit OFFSET @offset
		`, pgx.StrictNamedArgs{
			"is_admin":   isAdmin,
			"user_id":    tc.UserID,
			"search":     searchPattern,
			"subject":    subjectFilter,
			"grade_band": gradeFilter,
			"status":     statusFilter,
			"limit":      limit,
			"offset":     offset,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			l, err := scanLesson(rows)
			if err != nil {
				return err
			}
			items = append(items, l)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list lessons: %w", err)
	}
	return items, nil
}

func (r *LessonRepository) GetLesson(
	ctx context.Context,
	tenantID, lessonID uuid.UUID,
) (model.Lesson, error) {
	var l model.Lesson
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		l, err = scanLesson(tx.QueryRow(ctx, `
			SELECT id, tenant_id, created_by_user_id, updated_by_user_id,
			       title, description, subject, grade_band, age_range, topic, subtopics,
			       estimated_duration_minutes, density_mode, instructional_meta, status,
			       draft_revision, latest_published_version_number, created_at, updated_at
			FROM public.lessons
			WHERE id = @id
		`, pgx.StrictNamedArgs{
			"id": lessonID,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrLessonNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.Lesson{}, err
	}
	return l, nil
}

func (r *LessonRepository) GetLessonWithDraft(
	ctx context.Context,
	tenantID, lessonID uuid.UUID,
) (model.Lesson, []model.LessonSection, []model.LessonBlock, error) {
	var l model.Lesson
	sections := make([]model.LessonSection, 0)
	blocks := make([]model.LessonBlock, 0)

	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		l, err = scanLesson(tx.QueryRow(ctx, `
			SELECT id, tenant_id, created_by_user_id, updated_by_user_id,
			       title, description, subject, grade_band, age_range, topic, subtopics,
			       estimated_duration_minutes, density_mode, instructional_meta, status,
			       draft_revision, latest_published_version_number, created_at, updated_at
			FROM public.lessons
			WHERE id = @id
		`, pgx.StrictNamedArgs{
			"id": lessonID,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrLessonNotFound
			}
			return err
		}

		sections, err = fetchSectionsTx(ctx, tx, lessonID)
		if err != nil {
			return err
		}
		blocks, err = fetchBlocksTx(ctx, tx, lessonID)
		return err
	})
	if err != nil {
		return model.Lesson{}, nil, nil, err
	}
	return l, sections, blocks, nil
}

func fetchSectionsTx(ctx context.Context, tx pgx.Tx, lessonID uuid.UUID) ([]model.LessonSection, error) {
	rows, err := tx.Query(ctx, `
		SELECT id, tenant_id, lesson_id, parent_section_id, title, stage_tag, estimated_minutes, position, created_at, updated_at
		FROM public.lesson_sections
		WHERE lesson_id = @lesson_id
		ORDER BY (parent_section_id IS NOT NULL) ASC, position ASC, created_at ASC, id ASC
	`, pgx.StrictNamedArgs{
		"lesson_id": lessonID,
	})
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	sections := make([]model.LessonSection, 0)
	for rows.Next() {
		var sec model.LessonSection
		var stagePtr *string
		if err := rows.Scan(
			&sec.ID,
			&sec.TenantID,
			&sec.LessonID,
			&sec.ParentSectionID,
			&sec.Title,
			&stagePtr,
			&sec.EstimatedMinutes,
			&sec.Position,
			&sec.CreatedAt,
			&sec.UpdatedAt,
		); err != nil {
			return nil, err
		}
		if stagePtr != nil {
			st := model.StageTag(*stagePtr)
			sec.StageTag = &st
		}
		sections = append(sections, sec)
	}
	return sections, rows.Err()
}

func fetchBlocksTx(ctx context.Context, tx pgx.Tx, lessonID uuid.UUID) ([]model.LessonBlock, error) {
	rows, err := tx.Query(ctx, `
		SELECT id, tenant_id, lesson_id, section_id, block_type, schema_version, position, payload, created_at, updated_at
		FROM public.lesson_blocks
		WHERE lesson_id = @lesson_id
		ORDER BY section_id ASC, position ASC, created_at ASC, id ASC
	`, pgx.StrictNamedArgs{
		"lesson_id": lessonID,
	})
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	blocks := make([]model.LessonBlock, 0)
	for rows.Next() {
		var blk model.LessonBlock
		var blockTypeStr string
		var payloadBytes []byte
		if err := rows.Scan(
			&blk.ID,
			&blk.TenantID,
			&blk.LessonID,
			&blk.SectionID,
			&blockTypeStr,
			&blk.SchemaVersion,
			&blk.Position,
			&payloadBytes,
			&blk.CreatedAt,
			&blk.UpdatedAt,
		); err != nil {
			return nil, err
		}
		blk.BlockType = model.BlockType(blockTypeStr)
		blk.Payload = json.RawMessage(payloadBytes)
		blocks = append(blocks, blk)
	}
	return blocks, rows.Err()
}

// SaveDraft atomically updates metadata, 2-level sections, and typed blocks under
// optimistic concurrency control (expected_draft_revision -> ErrDraftRevisionConflict).
func (r *LessonRepository) SaveDraft(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
	expectedRevision int,
	lesson model.Lesson,
	sections []model.DraftSectionInput,
	blocks []model.DraftBlockInput,
) (model.Lesson, []model.LessonSection, []model.LessonBlock, error) {
	metaBytes, err := json.Marshal(lesson.InstructionalMeta.Normalized())
	if err != nil {
		return model.Lesson{}, nil, nil, fmt.Errorf("repository: marshal instructional_meta: %w", err)
	}
	subtopics := lesson.Subtopics
	if subtopics == nil {
		subtopics = []string{}
	}

	var updated model.Lesson
	var outSections []model.LessonSection
	var outBlocks []model.LessonBlock

	err = database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		updated, err = scanLesson(tx.QueryRow(ctx, `
			UPDATE public.lessons
			SET updated_by_user_id = @updated_by_user_id,
			    title = @title,
			    description = @description,
			    subject = @subject,
			    grade_band = @grade_band,
			    age_range = @age_range,
			    topic = @topic,
			    subtopics = @subtopics,
			    estimated_duration_minutes = @estimated_duration_minutes,
			    density_mode = @density_mode,
			    instructional_meta = @instructional_meta,
			    draft_revision = draft_revision + 1,
			    updated_at = NOW()
			WHERE id = @id AND draft_revision = @expected_revision
			RETURNING id, tenant_id, created_by_user_id, updated_by_user_id,
			          title, description, subject, grade_band, age_range, topic, subtopics,
			          estimated_duration_minutes, density_mode, instructional_meta, status,
			          draft_revision, latest_published_version_number, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":                         lessonID,
			"expected_revision":          expectedRevision,
			"updated_by_user_id":         tc.UserID,
			"title":                      lesson.Title,
			"description":                lesson.Description,
			"subject":                    lesson.Subject,
			"grade_band":                 lesson.GradeBand,
			"age_range":                  lesson.AgeRange,
			"topic":                      lesson.Topic,
			"subtopics":                  subtopics,
			"estimated_duration_minutes": lesson.EstimatedDurationMinutes,
			"density_mode":               string(lesson.DensityMode),
			"instructional_meta":         metaBytes,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				var exists bool
				if chkErr := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM public.lessons WHERE id = @id)`, pgx.StrictNamedArgs{
					"id": lessonID,
				}).Scan(&exists); chkErr != nil {
					return chkErr
				}
				if exists {
					return ErrDraftRevisionConflict
				}
				return ErrLessonNotFound
			}
			return err
		}

		// Sync sections while preserving stable UUIDs and honoring the 2-level depth trigger:
		// 1. Delete removed sections (cascade removes their blocks).
		keepSectionIDs := make([]uuid.UUID, 0, len(sections))
		for _, s := range sections {
			keepSectionIDs = append(keepSectionIDs, s.ID)
		}
		if len(keepSectionIDs) == 0 {
			if _, err := tx.Exec(ctx, `
				DELETE FROM public.lesson_sections WHERE lesson_id = @lesson_id
			`, pgx.StrictNamedArgs{
				"lesson_id": lessonID,
			}); err != nil {
				return err
			}
		} else {
			if _, err := tx.Exec(ctx, `
				DELETE FROM public.lesson_sections
				WHERE lesson_id = @lesson_id AND NOT (id = ANY(@keep_ids))
			`, pgx.StrictNamedArgs{
				"lesson_id": lessonID,
				"keep_ids":  keepSectionIDs,
			}); err != nil {
				return err
			}
		}

		// 2. Temporarily detach existing parent_section_id on remaining rows so arbitrary
		// root <-> child re-parenting never trips the max-depth trigger mid-update.
		if _, err := tx.Exec(ctx, `
			UPDATE public.lesson_sections
			SET parent_section_id = NULL
			WHERE lesson_id = @lesson_id AND parent_section_id IS NOT NULL
		`, pgx.StrictNamedArgs{
			"lesson_id": lessonID,
		}); err != nil {
			return err
		}

		// 3. Upsert root sections first, then child subsections.
		for pass := 0; pass < 2; pass++ {
			wantChild := pass == 1
			for _, s := range sections {
				isChild := s.ParentSectionID != nil
				if isChild != wantChild {
					continue
				}
				var stageVal *string
				if s.StageTag != nil {
					str := string(*s.StageTag)
					stageVal = &str
				}
				if _, err := tx.Exec(ctx, `
					INSERT INTO public.lesson_sections (
						id, tenant_id, lesson_id, parent_section_id, title, stage_tag, estimated_minutes, position
					)
					VALUES (
						@id, @tenant_id, @lesson_id, @parent_section_id, @title, @stage_tag, @estimated_minutes, @position
					)
					ON CONFLICT (id) DO UPDATE SET
						parent_section_id = EXCLUDED.parent_section_id,
						title = EXCLUDED.title,
						stage_tag = EXCLUDED.stage_tag,
						estimated_minutes = EXCLUDED.estimated_minutes,
						position = EXCLUDED.position,
						updated_at = NOW()
					WHERE public.lesson_sections.lesson_id = @lesson_id
					  AND public.lesson_sections.tenant_id = @tenant_id
				`, pgx.StrictNamedArgs{
					"id":                s.ID,
					"tenant_id":         tc.TenantID,
					"lesson_id":         lessonID,
					"parent_section_id": s.ParentSectionID,
					"title":             s.Title,
					"stage_tag":         stageVal,
					"estimated_minutes": s.EstimatedMinutes,
					"position":          s.Position,
				}); err != nil {
					return err
				}
			}
		}

		// 4. Delete removed blocks and upsert kept/new blocks preserving stable IDs.
		keepBlockIDs := make([]uuid.UUID, 0, len(blocks))
		for _, b := range blocks {
			keepBlockIDs = append(keepBlockIDs, b.ID)
		}
		if len(keepBlockIDs) == 0 {
			if _, err := tx.Exec(ctx, `
				DELETE FROM public.lesson_blocks WHERE lesson_id = @lesson_id
			`, pgx.StrictNamedArgs{
				"lesson_id": lessonID,
			}); err != nil {
				return err
			}
		} else {
			if _, err := tx.Exec(ctx, `
				DELETE FROM public.lesson_blocks
				WHERE lesson_id = @lesson_id AND NOT (id = ANY(@keep_ids))
			`, pgx.StrictNamedArgs{
				"lesson_id": lessonID,
				"keep_ids":  keepBlockIDs,
			}); err != nil {
				return err
			}
		}

		for _, b := range blocks {
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.lesson_blocks (
					id, tenant_id, lesson_id, section_id, block_type, schema_version, position, payload
				)
				VALUES (
					@id, @tenant_id, @lesson_id, @section_id, @block_type, @schema_version, @position, @payload
				)
				ON CONFLICT (id) DO UPDATE SET
					section_id = EXCLUDED.section_id,
					block_type = EXCLUDED.block_type,
					schema_version = EXCLUDED.schema_version,
					position = EXCLUDED.position,
					payload = EXCLUDED.payload,
					updated_at = NOW()
				WHERE public.lesson_blocks.lesson_id = @lesson_id
				  AND public.lesson_blocks.tenant_id = @tenant_id
			`, pgx.StrictNamedArgs{
				"id":             b.ID,
				"tenant_id":      tc.TenantID,
				"lesson_id":      lessonID,
				"section_id":     b.SectionID,
				"block_type":     string(b.BlockType),
				"schema_version": b.SchemaVersion,
				"position":       b.Position,
				"payload":        []byte(b.Payload),
			}); err != nil {
				return err
			}
		}

		outSections, err = fetchSectionsTx(ctx, tx, lessonID)
		if err != nil {
			return err
		}
		outBlocks, err = fetchBlocksTx(ctx, tx, lessonID)
		return err
	})
	if err != nil {
		return model.Lesson{}, nil, nil, err
	}
	return updated, outSections, outBlocks, nil
}

// DuplicateLesson deep-copies a lesson, all 2-level sections, and all typed blocks
// with fresh UUIDs into a new draft owned by tc.UserID.
func (r *LessonRepository) DuplicateLesson(
	ctx context.Context,
	tc model.TenantContext,
	srcLesson model.Lesson,
	srcSections []model.LessonSection,
	srcBlocks []model.LessonBlock,
	newTitle string,
) (model.Lesson, []model.LessonSection, []model.LessonBlock, error) {
	metaBytes, err := json.Marshal(srcLesson.InstructionalMeta.Normalized())
	if err != nil {
		return model.Lesson{}, nil, nil, fmt.Errorf("repository: marshal instructional_meta: %w", err)
	}
	subtopics := srcLesson.Subtopics
	if subtopics == nil {
		subtopics = []string{}
	}

	newLessonID := uuid.New()
	var created model.Lesson
	var outSections []model.LessonSection
	var outBlocks []model.LessonBlock

	err = database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		created, err = scanLesson(tx.QueryRow(ctx, `
			INSERT INTO public.lessons (
				id, tenant_id, created_by_user_id, updated_by_user_id,
				title, description, subject, grade_band, age_range, topic, subtopics,
				estimated_duration_minutes, density_mode, instructional_meta, status
			)
			VALUES (
				@id, @tenant_id, @created_by_user_id, @updated_by_user_id,
				@title, @description, @subject, @grade_band, @age_range, @topic, @subtopics,
				@estimated_duration_minutes, @density_mode, @instructional_meta, 'draft'
			)
			RETURNING id, tenant_id, created_by_user_id, updated_by_user_id,
			          title, description, subject, grade_band, age_range, topic, subtopics,
			          estimated_duration_minutes, density_mode, instructional_meta, status,
			          draft_revision, latest_published_version_number, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":                         newLessonID,
			"tenant_id":                  tc.TenantID,
			"created_by_user_id":         tc.UserID,
			"updated_by_user_id":         tc.UserID,
			"title":                      newTitle,
			"description":                srcLesson.Description,
			"subject":                    srcLesson.Subject,
			"grade_band":                 srcLesson.GradeBand,
			"age_range":                  srcLesson.AgeRange,
			"topic":                      srcLesson.Topic,
			"subtopics":                  subtopics,
			"estimated_duration_minutes": srcLesson.EstimatedDurationMinutes,
			"density_mode":               string(srcLesson.DensityMode),
			"instructional_meta":         metaBytes,
		}))
		if err != nil {
			return err
		}

		sectionIDMap := make(map[uuid.UUID]uuid.UUID, len(srcSections))
		for _, s := range srcSections {
			sectionIDMap[s.ID] = uuid.New()
		}

		// Insert root sections before child subsections.
		for pass := 0; pass < 2; pass++ {
			wantChild := pass == 1
			for _, s := range srcSections {
				isChild := s.ParentSectionID != nil
				if isChild != wantChild {
					continue
				}
				var newParent *uuid.UUID
				if s.ParentSectionID != nil {
					mapped := sectionIDMap[*s.ParentSectionID]
					newParent = &mapped
				}
				var stageVal *string
				if s.StageTag != nil {
					str := string(*s.StageTag)
					stageVal = &str
				}
				if _, err := tx.Exec(ctx, `
					INSERT INTO public.lesson_sections (
						id, tenant_id, lesson_id, parent_section_id, title, stage_tag, estimated_minutes, position
					)
					VALUES (
						@id, @tenant_id, @lesson_id, @parent_section_id, @title, @stage_tag, @estimated_minutes, @position
					)
				`, pgx.StrictNamedArgs{
					"id":                sectionIDMap[s.ID],
					"tenant_id":         tc.TenantID,
					"lesson_id":         newLessonID,
					"parent_section_id": newParent,
					"title":             s.Title,
					"stage_tag":         stageVal,
					"estimated_minutes": s.EstimatedMinutes,
					"position":          s.Position,
				}); err != nil {
					return err
				}
			}
		}

		for _, b := range srcBlocks {
			newSecID, ok := sectionIDMap[b.SectionID]
			if !ok {
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO public.lesson_blocks (
					id, tenant_id, lesson_id, section_id, block_type, schema_version, position, payload
				)
				VALUES (
					@id, @tenant_id, @lesson_id, @section_id, @block_type, @schema_version, @position, @payload
				)
			`, pgx.StrictNamedArgs{
				"id":             uuid.New(),
				"tenant_id":      tc.TenantID,
				"lesson_id":      newLessonID,
				"section_id":     newSecID,
				"block_type":     string(b.BlockType),
				"schema_version": b.SchemaVersion,
				"position":       b.Position,
				"payload":        []byte(b.Payload),
			}); err != nil {
				return err
			}
		}

		outSections, err = fetchSectionsTx(ctx, tx, newLessonID)
		if err != nil {
			return err
		}
		outBlocks, err = fetchBlocksTx(ctx, tx, newLessonID)
		return err
	})
	if err != nil {
		return model.Lesson{}, nil, nil, fmt.Errorf("repository: duplicate lesson: %w", err)
	}
	return created, outSections, outBlocks, nil
}

func (r *LessonRepository) SetLessonStatus(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
	status model.LessonStatus,
) (model.Lesson, error) {
	var updated model.Lesson
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		updated, err = scanLesson(tx.QueryRow(ctx, `
			UPDATE public.lessons
			SET status = @status,
			    updated_by_user_id = @updated_by_user_id,
			    updated_at = NOW()
			WHERE id = @id
			RETURNING id, tenant_id, created_by_user_id, updated_by_user_id,
			          title, description, subject, grade_band, age_range, topic, subtopics,
			          estimated_duration_minutes, density_mode, instructional_meta, status,
			          draft_revision, latest_published_version_number, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":                 lessonID,
			"status":             string(status),
			"updated_by_user_id": tc.UserID,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrLessonNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.Lesson{}, err
	}
	return updated, nil
}

func (r *LessonRepository) DeleteUnpublishedLesson(
	ctx context.Context,
	tenantID, lessonID uuid.UUID,
) (bool, error) {
	var affected int64
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			DELETE FROM public.lessons
			WHERE id = @id AND latest_published_version_number = 0
		`, pgx.StrictNamedArgs{
			"id": lessonID,
		})
		if err != nil {
			return err
		}
		affected = tag.RowsAffected()
		return nil
	})
	if err != nil {
		return false, fmt.Errorf("repository: delete unpublished lesson: %w", err)
	}
	return affected > 0, nil
}
