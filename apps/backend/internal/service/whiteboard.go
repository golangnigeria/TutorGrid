package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/rs/zerolog"

	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/repository"
)

type WhiteboardService struct {
	repo       *repository.WhiteboardRepository
	lessonRepo *repository.LessonRepository
	logger     *zerolog.Logger
}

func NewWhiteboardService(
	repo *repository.WhiteboardRepository,
	lessonRepo *repository.LessonRepository,
	logger *zerolog.Logger,
) *WhiteboardService {
	return &WhiteboardService{
		repo:       repo,
		lessonRepo: lessonRepo,
		logger:     logger,
	}
}

func canEditWhiteboard(tc model.TenantContext, b model.WhiteboardBoard) bool {
	return isWorkspaceAdmin(tc.Role) || b.CreatedByUserID == tc.UserID
}

func canViewWhiteboard(tc model.TenantContext, b model.WhiteboardBoard) bool {
	if canEditWhiteboard(tc, b) {
		return true
	}
	return b.LatestPublishedVersionNumber > 0 && b.Status != model.WhiteboardStatusArchived
}

func applySnapshotToBoard(base model.WhiteboardBoard, snap model.WhiteboardSnapshot) model.WhiteboardBoard {
	out := base
	out.Title = snap.Title
	out.Description = snap.Description
	out.Subject = snap.Subject
	out.GradeBand = snap.GradeBand
	out.DensityMode = snap.DensityMode
	out.PageCount = len(snap.Document.Pages)
	out.ObjectCount = snap.Document.ObjectCount()
	return out
}

func (s *WhiteboardService) verifyLinkedLesson(
	ctx context.Context,
	tenantID uuid.UUID,
	lessonID *uuid.UUID,
) (*uuid.UUID, error) {
	if lessonID == nil || *lessonID == uuid.Nil {
		return nil, nil
	}
	if s.lessonRepo == nil {
		return nil, ErrLinkedLessonInvalid
	}
	if _, err := s.lessonRepo.GetLesson(ctx, tenantID, *lessonID); err != nil {
		if errors.Is(err, repository.ErrLessonNotFound) {
			return nil, ErrLinkedLessonInvalid
		}
		return nil, err
	}
	id := *lessonID
	return &id, nil
}

func (s *WhiteboardService) CreateBoard(
	ctx context.Context,
	tc model.TenantContext,
	in model.CreateWhiteboardInput,
) (model.WhiteboardBoardDetail, error) {
	title, desc, subject, gradeBand, density, err := ValidateAndNormalizeWhiteboardMetadata(
		in.Title, in.Description, in.Subject, in.GradeBand, in.DensityMode,
	)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	lessonID, err := s.verifyLinkedLesson(ctx, tc.TenantID, in.LessonID)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	var doc model.WhiteboardDocument
	if in.Document != nil {
		doc, err = ValidateWhiteboardDocument(*in.Document)
		if err != nil {
			return model.WhiteboardBoardDetail{}, err
		}
	} else {
		doc = DefaultWhiteboardDocument(in.Theme, in.Template)
	}

	board := model.WhiteboardBoard{
		ID:            uuid.New(),
		LessonID:      lessonID,
		Title:         title,
		Description:   desc,
		Subject:       subject,
		GradeBand:     gradeBand,
		DensityMode:   density,
		SchemaVersion: doc.SchemaVersion,
	}

	created, createdDoc, err := s.repo.CreateBoard(ctx, tc, board, doc)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	return model.WhiteboardBoardDetail{
		Board:    created,
		Document: createdDoc,
		CanEdit:  true,
	}, nil
}

func (s *WhiteboardService) ListBoards(
	ctx context.Context,
	tc model.TenantContext,
	filter model.ListWhiteboardsFilter,
) ([]model.WhiteboardListItem, error) {
	isAdmin := isWorkspaceAdmin(tc.Role)
	boards, err := s.repo.ListBoards(ctx, tc, filter, isAdmin)
	if err != nil {
		return nil, err
	}

	out := make([]model.WhiteboardListItem, 0, len(boards))
	for _, b := range boards {
		editable := canEditWhiteboard(tc, b)
		if !editable && b.LatestPublishedVersionID != nil {
			if _, snap, snapErr := s.repo.GetVersionByID(ctx, tc.TenantID, *b.LatestPublishedVersionID); snapErr == nil {
				b = applySnapshotToBoard(b, snap)
			}
		}
		out = append(out, model.WhiteboardListItem{
			Board:   b,
			CanEdit: editable,
		})
	}
	return out, nil
}

func (s *WhiteboardService) GetBoard(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
) (model.WhiteboardBoardDetail, error) {
	board, doc, err := s.repo.GetBoardWithDraft(ctx, tc.TenantID, boardID)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}
	if !canViewWhiteboard(tc, board) {
		return model.WhiteboardBoardDetail{}, repository.ErrWhiteboardNotFound
	}

	editable := canEditWhiteboard(tc, board)
	// Peer teachers viewing another teacher's published board read strictly from the latest
	// immutable published snapshot so unpublished draft edits are never exposed.
	if !editable {
		if board.LatestPublishedVersionID == nil {
			return model.WhiteboardBoardDetail{}, repository.ErrWhiteboardNotFound
		}
		_, snap, err := s.repo.GetVersionByID(ctx, tc.TenantID, *board.LatestPublishedVersionID)
		if err != nil {
			return model.WhiteboardBoardDetail{}, err
		}
		board = applySnapshotToBoard(board, snap)
		doc = snap.Document
	}

	return model.WhiteboardBoardDetail{
		Board:    board,
		Document: doc,
		CanEdit:  editable,
	}, nil
}

func (s *WhiteboardService) SaveDraft(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
	in model.SaveWhiteboardDraftInput,
) (model.WhiteboardBoardDetail, error) {
	if in.ExpectedDraftRevision < 1 {
		return model.WhiteboardBoardDetail{}, fmt.Errorf("%w: expected_draft_revision must be >= 1", ErrInvalidWhiteboardInput)
	}

	existing, err := s.repo.GetBoardSummary(ctx, tc.TenantID, boardID)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}
	if !canEditWhiteboard(tc, existing) {
		return model.WhiteboardBoardDetail{}, ErrWhiteboardForbidden
	}

	title, desc, subject, gradeBand, density, err := ValidateAndNormalizeWhiteboardMetadata(
		in.Title, in.Description, in.Subject, in.GradeBand, in.DensityMode,
	)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	lessonID := existing.LessonID
	if in.LessonID != nil {
		lessonID, err = s.verifyLinkedLesson(ctx, tc.TenantID, in.LessonID)
		if err != nil {
			return model.WhiteboardBoardDetail{}, err
		}
	}

	cleanDoc, err := ValidateWhiteboardDocument(in.Document)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	updated, updatedDoc, err := s.repo.SaveDraft(
		ctx,
		tc,
		boardID,
		in.ExpectedDraftRevision,
		model.WhiteboardBoard{
			Title:       title,
			Description: desc,
			Subject:     subject,
			GradeBand:   gradeBand,
			DensityMode: density,
			LessonID:    lessonID,
		},
		cleanDoc,
	)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	return model.WhiteboardBoardDetail{
		Board:    updated,
		Document: updatedDoc,
		CanEdit:  true,
	}, nil
}

func (s *WhiteboardService) PublishBoard(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
	in model.PublishWhiteboardInput,
) (model.WhiteboardBoard, model.WhiteboardVersionSummary, error) {
	changeSummary, err := ValidateChangeSummary(in.ChangeSummary)
	if err != nil {
		return model.WhiteboardBoard{}, model.WhiteboardVersionSummary{}, fmt.Errorf("%w: %v", ErrInvalidWhiteboardInput, err)
	}

	board, doc, err := s.repo.GetBoardWithDraft(ctx, tc.TenantID, boardID)
	if err != nil {
		return model.WhiteboardBoard{}, model.WhiteboardVersionSummary{}, err
	}
	if !canEditWhiteboard(tc, board) {
		return model.WhiteboardBoard{}, model.WhiteboardVersionSummary{}, ErrWhiteboardForbidden
	}
	if in.ExpectedDraftRevision > 0 && board.DraftRevision != in.ExpectedDraftRevision {
		return model.WhiteboardBoard{}, model.WhiteboardVersionSummary{}, repository.ErrDraftRevisionConflict
	}

	cleanDoc, err := ValidateWhiteboardDocument(doc)
	if err != nil {
		return model.WhiteboardBoard{}, model.WhiteboardVersionSummary{}, err
	}

	snapshot := model.WhiteboardSnapshot{
		Title:       board.Title,
		Description: board.Description,
		Subject:     board.Subject,
		GradeBand:   board.GradeBand,
		DensityMode: board.DensityMode,
		Document:    cleanDoc,
	}

	return s.repo.PublishVersion(ctx, tc, boardID, in.ExpectedDraftRevision, changeSummary, snapshot)
}

func (s *WhiteboardService) ListVersions(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
) ([]model.WhiteboardVersionSummary, error) {
	board, err := s.repo.GetBoardSummary(ctx, tc.TenantID, boardID)
	if err != nil {
		return nil, err
	}
	if !canViewWhiteboard(tc, board) {
		return nil, repository.ErrWhiteboardNotFound
	}
	return s.repo.ListVersions(ctx, tc.TenantID, boardID)
}

func (s *WhiteboardService) GetVersion(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
	versionNumber int,
) (model.WhiteboardVersionDetail, error) {
	if versionNumber < 1 {
		return model.WhiteboardVersionDetail{}, repository.ErrWhiteboardVersionNotFound
	}
	board, err := s.repo.GetBoardSummary(ctx, tc.TenantID, boardID)
	if err != nil {
		return model.WhiteboardVersionDetail{}, err
	}
	if !canViewWhiteboard(tc, board) {
		return model.WhiteboardVersionDetail{}, repository.ErrWhiteboardNotFound
	}

	ver, snap, err := s.repo.GetVersionByNumber(ctx, tc.TenantID, boardID, versionNumber)
	if err != nil {
		return model.WhiteboardVersionDetail{}, err
	}
	return model.WhiteboardVersionDetail{
		Version:  ver,
		Snapshot: snap,
	}, nil
}

func (s *WhiteboardService) RestoreVersionToDraft(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
	versionNumber int,
	expectedDraftRevision int,
) (model.WhiteboardBoardDetail, error) {
	if versionNumber < 1 {
		return model.WhiteboardBoardDetail{}, repository.ErrWhiteboardVersionNotFound
	}
	if expectedDraftRevision < 1 {
		return model.WhiteboardBoardDetail{}, fmt.Errorf("%w: expected_draft_revision must be >= 1", ErrInvalidWhiteboardInput)
	}

	board, err := s.repo.GetBoardSummary(ctx, tc.TenantID, boardID)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}
	if !canEditWhiteboard(tc, board) {
		return model.WhiteboardBoardDetail{}, ErrWhiteboardForbidden
	}

	_, snap, err := s.repo.GetVersionByNumber(ctx, tc.TenantID, boardID, versionNumber)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	updated, updatedDoc, err := s.repo.SaveDraft(
		ctx,
		tc,
		boardID,
		expectedDraftRevision,
		model.WhiteboardBoard{
			Title:       snap.Title,
			Description: snap.Description,
			Subject:     snap.Subject,
			GradeBand:   snap.GradeBand,
			DensityMode: snap.DensityMode,
			LessonID:    board.LessonID,
		},
		snap.Document,
	)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	return model.WhiteboardBoardDetail{
		Board:    updated,
		Document: updatedDoc,
		CanEdit:  true,
	}, nil
}

func (s *WhiteboardService) DuplicateBoard(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
) (model.WhiteboardBoardDetail, error) {
	board, doc, err := s.repo.GetBoardWithDraft(ctx, tc.TenantID, boardID)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}
	if !canViewWhiteboard(tc, board) {
		return model.WhiteboardBoardDetail{}, repository.ErrWhiteboardNotFound
	}

	// Peer teachers duplicate strictly from the latest published snapshot.
	if !canEditWhiteboard(tc, board) {
		if board.LatestPublishedVersionID == nil {
			return model.WhiteboardBoardDetail{}, repository.ErrWhiteboardNotFound
		}
		_, snap, err := s.repo.GetVersionByID(ctx, tc.TenantID, *board.LatestPublishedVersionID)
		if err != nil {
			return model.WhiteboardBoardDetail{}, err
		}
		board = applySnapshotToBoard(board, snap)
		doc = snap.Document
	}

	newTitle := strings.TrimSpace(board.Title) + " (Copy)"
	if utf8.RuneCountInString(newTitle) > MaxWhiteboardTitleLen {
		runes := []rune(board.Title)
		newTitle = string(runes[:MaxWhiteboardTitleLen-7]) + " (Copy)"
	}

	clonedDoc := CloneWhiteboardDocumentWithFreshIDs(doc)
	newBoard := model.WhiteboardBoard{
		ID:            uuid.New(),
		LessonID:      board.LessonID,
		Title:         newTitle,
		Description:   board.Description,
		Subject:       board.Subject,
		GradeBand:     board.GradeBand,
		DensityMode:   board.DensityMode,
		SchemaVersion: clonedDoc.SchemaVersion,
	}

	created, createdDoc, err := s.repo.CreateBoard(ctx, tc, newBoard, clonedDoc)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	return model.WhiteboardBoardDetail{
		Board:    created,
		Document: createdDoc,
		CanEdit:  true,
	}, nil
}

func (s *WhiteboardService) ArchiveBoard(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
) (model.WhiteboardBoard, error) {
	board, err := s.repo.GetBoardSummary(ctx, tc.TenantID, boardID)
	if err != nil {
		return model.WhiteboardBoard{}, err
	}
	if !canEditWhiteboard(tc, board) {
		return model.WhiteboardBoard{}, ErrWhiteboardForbidden
	}
	return s.repo.SetStatus(ctx, tc, boardID, model.WhiteboardStatusArchived)
}

func (s *WhiteboardService) UnarchiveBoard(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
) (model.WhiteboardBoard, error) {
	board, err := s.repo.GetBoardSummary(ctx, tc.TenantID, boardID)
	if err != nil {
		return model.WhiteboardBoard{}, err
	}
	if !canEditWhiteboard(tc, board) {
		return model.WhiteboardBoard{}, ErrWhiteboardForbidden
	}
	nextStatus := model.WhiteboardStatusDraft
	if board.LatestPublishedVersionNumber > 0 {
		nextStatus = model.WhiteboardStatusPublished
	}
	return s.repo.SetStatus(ctx, tc, boardID, nextStatus)
}

func (s *WhiteboardService) DeleteBoard(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
) error {
	board, err := s.repo.GetBoardSummary(ctx, tc.TenantID, boardID)
	if err != nil {
		return err
	}
	if !canEditWhiteboard(tc, board) {
		return ErrWhiteboardForbidden
	}
	if board.LatestPublishedVersionNumber > 0 {
		return ErrWhiteboardPublishedDel
	}
	return s.repo.DeleteUnpublishedBoard(ctx, tc.TenantID, boardID)
}
