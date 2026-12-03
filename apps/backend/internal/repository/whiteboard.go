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
	ErrWhiteboardNotFound        = errors.New("whiteboard: not found")
	ErrWhiteboardVersionNotFound = errors.New("whiteboard: version not found")
)

const whiteboardSummarySelectColumns = `
	id, tenant_id, created_by_user_id, updated_by_user_id, lesson_id,
	source_lesson_version_id, source_lesson_version_number,
	title, description, subject, grade_band, density_mode,
	schema_version, status, draft_revision,
	latest_published_version_number, latest_published_version_id,
	COALESCE(jsonb_array_length(document_json->'pages'), 0) AS page_count,
	COALESCE((
		SELECT SUM(jsonb_array_length(p->'objects'))::int
		FROM jsonb_array_elements(document_json->'pages') AS p
	), 0) AS object_count,
	created_at, updated_at
`

const whiteboardDetailSelectColumns = `
	id, tenant_id, created_by_user_id, updated_by_user_id, lesson_id,
	source_lesson_version_id, source_lesson_version_number,
	title, description, subject, grade_band, density_mode,
	schema_version, status, draft_revision,
	latest_published_version_number, latest_published_version_id,
	document_json, created_at, updated_at
`

type WhiteboardRepository struct {
	pool *pgxpool.Pool
}

func NewWhiteboardRepository(pool *pgxpool.Pool) *WhiteboardRepository {
	return &WhiteboardRepository{pool: pool}
}

func scanWhiteboardSummary(row pgx.Row) (model.WhiteboardBoard, error) {
	var b model.WhiteboardBoard
	var densityStr, statusStr string
	err := row.Scan(
		&b.ID,
		&b.TenantID,
		&b.CreatedByUserID,
		&b.UpdatedByUserID,
		&b.LessonID,
		&b.SourceLessonVersionID,
		&b.SourceLessonVersionNumber,
		&b.Title,
		&b.Description,
		&b.Subject,
		&b.GradeBand,
		&densityStr,
		&b.SchemaVersion,
		&statusStr,
		&b.DraftRevision,
		&b.LatestPublishedVersionNumber,
		&b.LatestPublishedVersionID,
		&b.PageCount,
		&b.ObjectCount,
		&b.CreatedAt,
		&b.UpdatedAt,
	)
	if err != nil {
		return model.WhiteboardBoard{}, err
	}
	b.DensityMode = model.DensityMode(densityStr)
	b.Status = model.WhiteboardStatus(statusStr)
	return b, nil
}

func scanWhiteboardDetail(row pgx.Row) (model.WhiteboardBoard, model.WhiteboardDocument, error) {
	var b model.WhiteboardBoard
	var densityStr, statusStr string
	var docRaw []byte
	err := row.Scan(
		&b.ID,
		&b.TenantID,
		&b.CreatedByUserID,
		&b.UpdatedByUserID,
		&b.LessonID,
		&b.SourceLessonVersionID,
		&b.SourceLessonVersionNumber,
		&b.Title,
		&b.Description,
		&b.Subject,
		&b.GradeBand,
		&densityStr,
		&b.SchemaVersion,
		&statusStr,
		&b.DraftRevision,
		&b.LatestPublishedVersionNumber,
		&b.LatestPublishedVersionID,
		&docRaw,
		&b.CreatedAt,
		&b.UpdatedAt,
	)
	if err != nil {
		return model.WhiteboardBoard{}, model.WhiteboardDocument{}, err
	}
	b.DensityMode = model.DensityMode(densityStr)
	b.Status = model.WhiteboardStatus(statusStr)

	var doc model.WhiteboardDocument
	if len(docRaw) > 0 {
		if uErr := json.Unmarshal(docRaw, &doc); uErr != nil {
			return model.WhiteboardBoard{}, model.WhiteboardDocument{}, fmt.Errorf("repository: unmarshal whiteboard document: %w", uErr)
		}
	}
	if doc.Pages == nil {
		doc.Pages = []model.WhiteboardPage{}
	}
	b.PageCount = len(doc.Pages)
	b.ObjectCount = doc.ObjectCount()
	return b, doc, nil
}

func (r *WhiteboardRepository) CreateBoard(
	ctx context.Context,
	tc model.TenantContext,
	board model.WhiteboardBoard,
	doc model.WhiteboardDocument,
) (model.WhiteboardBoard, model.WhiteboardDocument, error) {
	docBytes, err := json.Marshal(doc)
	if err != nil {
		return model.WhiteboardBoard{}, model.WhiteboardDocument{}, fmt.Errorf("repository: marshal whiteboard document: %w", err)
	}

	var created model.WhiteboardBoard
	var createdDoc model.WhiteboardDocument
	err = database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		created, createdDoc, err = scanWhiteboardDetail(tx.QueryRow(ctx, `
			INSERT INTO public.whiteboard_documents (
				id, tenant_id, created_by_user_id, updated_by_user_id, lesson_id,
				source_lesson_version_id, source_lesson_version_number,
				title, description, subject, grade_band, density_mode,
				schema_version, status, document_json
			)
			VALUES (
				@id, @tenant_id, @created_by_user_id, @updated_by_user_id, @lesson_id,
				@source_lesson_version_id, @source_lesson_version_number,
				@title, @description, @subject, @grade_band, @density_mode,
				@schema_version, 'draft', @document_json
			)
			RETURNING `+whiteboardDetailSelectColumns, pgx.StrictNamedArgs{
			"id":                           board.ID,
			"tenant_id":                    tc.TenantID,
			"created_by_user_id":           tc.UserID,
			"updated_by_user_id":           tc.UserID,
			"lesson_id":                    board.LessonID,
			"source_lesson_version_id":     board.SourceLessonVersionID,
			"source_lesson_version_number": board.SourceLessonVersionNumber,
			"title":                        board.Title,
			"description":                  board.Description,
			"subject":                      board.Subject,
			"grade_band":                   board.GradeBand,
			"density_mode":                 string(board.DensityMode),
			"schema_version":               doc.SchemaVersion,
			"document_json":                docBytes,
		}))
		return err
	})
	if err != nil {
		return model.WhiteboardBoard{}, model.WhiteboardDocument{}, fmt.Errorf("repository: create whiteboard: %w", err)
	}
	return created, createdDoc, nil
}

func (r *WhiteboardRepository) ListBoards(
	ctx context.Context,
	tc model.TenantContext,
	filter model.ListWhiteboardsFilter,
	isAdmin bool,
) ([]model.WhiteboardBoard, error) {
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

	items := make([]model.WhiteboardBoard, 0)
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT `+whiteboardSummarySelectColumns+`
			FROM public.whiteboard_documents
			WHERE (
				@is_admin
				OR created_by_user_id = @user_id
				OR (latest_published_version_number > 0 AND status <> 'archived')
				OR EXISTS (
					SELECT 1
					FROM public.whiteboard_sessions ws
					WHERE ws.source_board_id = public.whiteboard_documents.id
					  AND ws.status = 'active'
				)
			)
			  AND (
				title ILIKE @search
				OR subject ILIKE @search
				OR description ILIKE @search
			  )
			  AND (@subject = '' OR subject ILIKE @subject)
			  AND (@grade_band = '' OR grade_band ILIKE @grade_band)
			  AND (@lesson_id::uuid IS NULL OR lesson_id = @lesson_id::uuid)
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
			"lesson_id":  filter.LessonID,
			"status":     statusFilter,
			"limit":      limit,
			"offset":     offset,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			b, err := scanWhiteboardSummary(rows)
			if err != nil {
				return err
			}
			items = append(items, b)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list whiteboards: %w", err)
	}
	return items, nil
}

func (r *WhiteboardRepository) GetBoardSummary(
	ctx context.Context,
	tenantID, boardID uuid.UUID,
) (model.WhiteboardBoard, error) {
	var b model.WhiteboardBoard
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		b, err = scanWhiteboardSummary(tx.QueryRow(ctx, `
			SELECT `+whiteboardSummarySelectColumns+`
			FROM public.whiteboard_documents
			WHERE id = @id
		`, pgx.StrictNamedArgs{
			"id": boardID,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrWhiteboardNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.WhiteboardBoard{}, err
	}
	return b, nil
}

func (r *WhiteboardRepository) GetBoardsSummaryByIDs(
	ctx context.Context,
	tenantID uuid.UUID,
	ids []uuid.UUID,
) (map[uuid.UUID]model.WhiteboardBoard, error) {
	result := make(map[uuid.UUID]model.WhiteboardBoard, len(ids))
	if len(ids) == 0 {
		return result, nil
	}

	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT `+whiteboardSummarySelectColumns+`
			FROM public.whiteboard_documents
			WHERE id = ANY(@ids)
		`, pgx.StrictNamedArgs{
			"ids": ids,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			b, err := scanWhiteboardSummary(rows)
			if err != nil {
				return err
			}
			result[b.ID] = b
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: get whiteboards by ids: %w", err)
	}
	return result, nil
}

func (r *WhiteboardRepository) GetBoardWithDraft(
	ctx context.Context,
	tenantID, boardID uuid.UUID,
) (model.WhiteboardBoard, model.WhiteboardDocument, error) {
	var b model.WhiteboardBoard
	var doc model.WhiteboardDocument
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		b, doc, err = scanWhiteboardDetail(tx.QueryRow(ctx, `
			SELECT `+whiteboardDetailSelectColumns+`
			FROM public.whiteboard_documents
			WHERE id = @id
		`, pgx.StrictNamedArgs{
			"id": boardID,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrWhiteboardNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.WhiteboardBoard{}, model.WhiteboardDocument{}, err
	}
	return b, doc, nil
}

func (r *WhiteboardRepository) SaveDraft(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
	expectedRevision int,
	update model.WhiteboardBoard,
	doc model.WhiteboardDocument,
) (model.WhiteboardBoard, model.WhiteboardDocument, error) {
	docBytes, err := json.Marshal(doc)
	if err != nil {
		return model.WhiteboardBoard{}, model.WhiteboardDocument{}, fmt.Errorf("repository: marshal whiteboard document: %w", err)
	}

	var updated model.WhiteboardBoard
	var updatedDoc model.WhiteboardDocument

	err = database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var currentRev int
		if err := tx.QueryRow(ctx, `
			SELECT draft_revision
			FROM public.whiteboard_documents
			WHERE id = @id
			FOR UPDATE
		`, pgx.StrictNamedArgs{
			"id": boardID,
		}).Scan(&currentRev); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrWhiteboardNotFound
			}
			return err
		}
		if currentRev != expectedRevision {
			return ErrDraftRevisionConflict
		}

		var err error
		updated, updatedDoc, err = scanWhiteboardDetail(tx.QueryRow(ctx, `
			UPDATE public.whiteboard_documents
			SET title = @title,
				description = @description,
				subject = @subject,
				grade_band = @grade_band,
				density_mode = @density_mode,
				lesson_id = @lesson_id,
				source_lesson_version_id = @source_lesson_version_id,
				source_lesson_version_number = @source_lesson_version_number,
				schema_version = @schema_version,
				document_json = @document_json,
				draft_revision = draft_revision + 1,
				updated_by_user_id = @updated_by_user_id,
				updated_at = NOW()
			WHERE id = @id
			RETURNING `+whiteboardDetailSelectColumns, pgx.StrictNamedArgs{
			"id":                           boardID,
			"title":                        update.Title,
			"description":                  update.Description,
			"subject":                      update.Subject,
			"grade_band":                   update.GradeBand,
			"density_mode":                 string(update.DensityMode),
			"lesson_id":                    update.LessonID,
			"source_lesson_version_id":     update.SourceLessonVersionID,
			"source_lesson_version_number": update.SourceLessonVersionNumber,
			"schema_version":               doc.SchemaVersion,
			"document_json":                docBytes,
			"updated_by_user_id":           tc.UserID,
		}))
		return err
	})
	if err != nil {
		return model.WhiteboardBoard{}, model.WhiteboardDocument{}, err
	}
	return updated, updatedDoc, nil
}

func (r *WhiteboardRepository) PublishVersion(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
	expectedDraftRevision int,
	changeSummary string,
	snapshot model.WhiteboardSnapshot,
) (model.WhiteboardBoard, model.WhiteboardVersionSummary, error) {
	snapBytes, err := json.Marshal(snapshot)
	if err != nil {
		return model.WhiteboardBoard{}, model.WhiteboardVersionSummary{}, fmt.Errorf("repository: marshal whiteboard snapshot: %w", err)
	}

	var updatedBoard model.WhiteboardBoard
	var version model.WhiteboardVersionSummary

	err = database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var currentRev, latestVerNum int
		if err := tx.QueryRow(ctx, `
			SELECT draft_revision, latest_published_version_number
			FROM public.whiteboard_documents
			WHERE id = @id
			FOR UPDATE
		`, pgx.StrictNamedArgs{
			"id": boardID,
		}).Scan(&currentRev, &latestVerNum); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrWhiteboardNotFound
			}
			return err
		}
		if expectedDraftRevision > 0 && currentRev != expectedDraftRevision {
			return ErrDraftRevisionConflict
		}

		nextVerNum := latestVerNum + 1
		versionID := uuid.New()
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.whiteboard_versions (
				id, tenant_id, board_id, version_number, published_by_user_id,
				change_summary, snapshot_schema_version, snapshot
			)
			VALUES (
				@id, @tenant_id, @board_id, @version_number, @published_by_user_id,
				@change_summary, @snapshot_schema_version, @snapshot
			)
			RETURNING id, tenant_id, board_id, version_number, published_by_user_id,
				change_summary, snapshot_schema_version, created_at
		`, pgx.StrictNamedArgs{
			"id":                      versionID,
			"tenant_id":               tc.TenantID,
			"board_id":                boardID,
			"version_number":          nextVerNum,
			"published_by_user_id":    tc.UserID,
			"change_summary":          changeSummary,
			"snapshot_schema_version": snapshot.Document.SchemaVersion,
			"snapshot":                snapBytes,
		}).Scan(
			&version.ID,
			&version.TenantID,
			&version.BoardID,
			&version.VersionNumber,
			&version.PublishedByUserID,
			&version.ChangeSummary,
			&version.SnapshotSchemaVersion,
			&version.CreatedAt,
		); err != nil {
			return err
		}

		updatedBoard, err = scanWhiteboardSummary(tx.QueryRow(ctx, `
			UPDATE public.whiteboard_documents
			SET status = 'published',
				latest_published_version_number = @version_number,
				latest_published_version_id = @version_id,
				updated_by_user_id = @updated_by_user_id,
				updated_at = NOW()
			WHERE id = @id
			RETURNING `+whiteboardSummarySelectColumns, pgx.StrictNamedArgs{
			"id":                 boardID,
			"version_number":     nextVerNum,
			"version_id":         versionID,
			"updated_by_user_id": tc.UserID,
		}))
		return err
	})
	if err != nil {
		return model.WhiteboardBoard{}, model.WhiteboardVersionSummary{}, err
	}
	return updatedBoard, version, nil
}

func (r *WhiteboardRepository) ListVersions(
	ctx context.Context,
	tenantID, boardID uuid.UUID,
) ([]model.WhiteboardVersionSummary, error) {
	versions := make([]model.WhiteboardVersionSummary, 0)
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT id, tenant_id, board_id, version_number, published_by_user_id,
				change_summary, snapshot_schema_version, created_at
			FROM public.whiteboard_versions
			WHERE board_id = @board_id
			ORDER BY version_number DESC
		`, pgx.StrictNamedArgs{
			"board_id": boardID,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var v model.WhiteboardVersionSummary
			if err := rows.Scan(
				&v.ID,
				&v.TenantID,
				&v.BoardID,
				&v.VersionNumber,
				&v.PublishedByUserID,
				&v.ChangeSummary,
				&v.SnapshotSchemaVersion,
				&v.CreatedAt,
			); err != nil {
				return err
			}
			versions = append(versions, v)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list whiteboard versions: %w", err)
	}
	return versions, nil
}

func (r *WhiteboardRepository) GetVersionByNumber(
	ctx context.Context,
	tenantID, boardID uuid.UUID,
	versionNumber int,
) (model.WhiteboardVersionSummary, model.WhiteboardSnapshot, error) {
	var v model.WhiteboardVersionSummary
	var snapRaw []byte
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT id, tenant_id, board_id, version_number, published_by_user_id,
				change_summary, snapshot_schema_version, snapshot, created_at
			FROM public.whiteboard_versions
			WHERE board_id = @board_id AND version_number = @version_number
		`, pgx.StrictNamedArgs{
			"board_id":       boardID,
			"version_number": versionNumber,
		}).Scan(
			&v.ID,
			&v.TenantID,
			&v.BoardID,
			&v.VersionNumber,
			&v.PublishedByUserID,
			&v.ChangeSummary,
			&v.SnapshotSchemaVersion,
			&snapRaw,
			&v.CreatedAt,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrWhiteboardVersionNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.WhiteboardVersionSummary{}, model.WhiteboardSnapshot{}, err
	}

	var snap model.WhiteboardSnapshot
	if err := json.Unmarshal(snapRaw, &snap); err != nil {
		return model.WhiteboardVersionSummary{}, model.WhiteboardSnapshot{}, fmt.Errorf("repository: unmarshal whiteboard snapshot: %w", err)
	}
	return v, snap, nil
}

func (r *WhiteboardRepository) GetVersionByID(
	ctx context.Context,
	tenantID, versionID uuid.UUID,
) (model.WhiteboardVersionSummary, model.WhiteboardSnapshot, error) {
	var v model.WhiteboardVersionSummary
	var snapRaw []byte
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT id, tenant_id, board_id, version_number, published_by_user_id,
				change_summary, snapshot_schema_version, snapshot, created_at
			FROM public.whiteboard_versions
			WHERE id = @id
		`, pgx.StrictNamedArgs{
			"id": versionID,
		}).Scan(
			&v.ID,
			&v.TenantID,
			&v.BoardID,
			&v.VersionNumber,
			&v.PublishedByUserID,
			&v.ChangeSummary,
			&v.SnapshotSchemaVersion,
			&snapRaw,
			&v.CreatedAt,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrWhiteboardVersionNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.WhiteboardVersionSummary{}, model.WhiteboardSnapshot{}, err
	}

	var snap model.WhiteboardSnapshot
	if err := json.Unmarshal(snapRaw, &snap); err != nil {
		return model.WhiteboardVersionSummary{}, model.WhiteboardSnapshot{}, fmt.Errorf("repository: unmarshal whiteboard snapshot: %w", err)
	}
	return v, snap, nil
}

func (r *WhiteboardRepository) SetStatus(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
	status model.WhiteboardStatus,
) (model.WhiteboardBoard, error) {
	var updated model.WhiteboardBoard
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		updated, err = scanWhiteboardSummary(tx.QueryRow(ctx, `
			UPDATE public.whiteboard_documents
			SET status = @status,
				updated_by_user_id = @updated_by_user_id,
				updated_at = NOW()
			WHERE id = @id
			RETURNING `+whiteboardSummarySelectColumns, pgx.StrictNamedArgs{
			"id":                 boardID,
			"status":             string(status),
			"updated_by_user_id": tc.UserID,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrWhiteboardNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.WhiteboardBoard{}, err
	}
	return updated, nil
}

func (r *WhiteboardRepository) DeleteUnpublishedBoard(
	ctx context.Context,
	tenantID, boardID uuid.UUID,
) error {
	return database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			DELETE FROM public.whiteboard_documents
			WHERE id = @id
			  AND latest_published_version_number = 0
		`, pgx.StrictNamedArgs{
			"id": boardID,
		})
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrWhiteboardNotFound
		}
		return nil
	})
}

func (r *WhiteboardRepository) HasActiveSession(
	ctx context.Context,
	tenantID, boardID uuid.UUID,
) (bool, error) {
	var exists bool
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		return tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1
				FROM public.whiteboard_sessions
				WHERE source_board_id = @board_id
				  AND status = 'active'
			)
		`, pgx.StrictNamedArgs{
			"board_id": boardID,
		}).Scan(&exists)
	})
	return exists, err
}
