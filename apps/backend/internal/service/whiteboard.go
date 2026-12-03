package service

import (
	"context"
	"encoding/json"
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
	repo         *repository.WhiteboardRepository
	lessonRepo   *repository.LessonRepository
	resourceRepo *repository.ResourceRepository
	logger       *zerolog.Logger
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

func (s *WhiteboardService) SetResourceRepository(repo *repository.ResourceRepository) {
	s.resourceRepo = repo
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

func (s *WhiteboardService) verifyLinkedLessonVersion(
	ctx context.Context,
	tenantID uuid.UUID,
	lessonID *uuid.UUID,
	versionID *uuid.UUID,
	versionNumber *int,
) (*uuid.UUID, *int, error) {
	if (versionID == nil || *versionID == uuid.Nil) && (versionNumber == nil || *versionNumber < 1) {
		return nil, nil, nil
	}
	if lessonID == nil || *lessonID == uuid.Nil {
		return nil, nil, fmt.Errorf("%w: source_lesson_version requires a linked lesson_id", ErrLinkedLessonInvalid)
	}
	if s.lessonRepo == nil {
		return nil, nil, ErrLinkedLessonInvalid
	}

	var resolved model.LessonVersionSummary
	var err error
	if versionID != nil && *versionID != uuid.Nil {
		resolved, _, err = s.lessonRepo.GetVersionByID(ctx, tenantID, *versionID)
		if err != nil {
			if errors.Is(err, repository.ErrLessonVersionNotFound) {
				return nil, nil, ErrLinkedLessonInvalid
			}
			return nil, nil, err
		}
		if resolved.LessonID != *lessonID {
			return nil, nil, fmt.Errorf("%w: source_lesson_version does not belong to lesson", ErrLinkedLessonInvalid)
		}
	} else {
		resolved, _, err = s.lessonRepo.GetVersionByNumber(ctx, tenantID, *lessonID, *versionNumber)
		if err != nil {
			if errors.Is(err, repository.ErrLessonVersionNotFound) {
				return nil, nil, ErrLinkedLessonInvalid
			}
			return nil, nil, err
		}
	}

	idCopy := resolved.ID
	numCopy := resolved.VersionNumber
	return &idCopy, &numCopy, nil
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
	srcVerID, srcVerNum, err := s.verifyLinkedLessonVersion(ctx, tc.TenantID, lessonID, in.SourceLessonVersionID, in.SourceLessonVersionNumber)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	var doc model.WhiteboardDocument
	if in.Document != nil {
		doc, err = ValidateWhiteboardDocument(*in.Document)
		if err != nil {
			return model.WhiteboardBoardDetail{}, err
		}
		doc, err = s.verifyAndHydrateResourceObjects(ctx, tc.TenantID, doc, nil)
		if err != nil {
			return model.WhiteboardBoardDetail{}, err
		}
	} else {
		doc = DefaultWhiteboardDocument(in.Theme, in.Template)
	}

	board := model.WhiteboardBoard{
		ID:                        uuid.New(),
		LessonID:                  lessonID,
		SourceLessonVersionID:     srcVerID,
		SourceLessonVersionNumber: srcVerNum,
		Title:                     title,
		Description:               desc,
		Subject:                   subject,
		GradeBand:                 gradeBand,
		DensityMode:               density,
		SchemaVersion:             doc.SchemaVersion,
	}

	created, createdDoc, err := s.repo.CreateBoard(ctx, tc, board, doc)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}
	avail, err := s.resolveBoardResourceAvailability(ctx, tc.TenantID, createdDoc)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	return model.WhiteboardBoardDetail{
		Board:                created,
		Document:             createdDoc,
		ResourceAvailability: avail,
		CanEdit:              true,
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

	editable := canEditWhiteboard(tc, board)
	if !canViewWhiteboard(tc, board) {
		hasActive, activeErr := s.repo.HasActiveSession(ctx, tc.TenantID, boardID)
		if activeErr != nil || !hasActive || board.Status == model.WhiteboardStatusArchived {
			return model.WhiteboardBoardDetail{}, repository.ErrWhiteboardNotFound
		}
		// Non-author joining an active live session on an unpublished draft board:
		// read-only shell (live canvas state streams from the collab session workspace).
	} else if !editable {
		// Peer teachers or learners viewing another teacher's published board read strictly from the latest
		// immutable published snapshot so unpublished draft edits are never exposed offline.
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
	avail, err := s.resolveBoardResourceAvailability(ctx, tc.TenantID, doc)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	return model.WhiteboardBoardDetail{
		Board:                board,
		Document:             doc,
		ResourceAvailability: avail,
		CanEdit:              editable,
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

	existing, existingDoc, err := s.repo.GetBoardWithDraft(ctx, tc.TenantID, boardID)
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
	srcVerID := existing.SourceLessonVersionID
	srcVerNum := existing.SourceLessonVersionNumber
	if in.LessonID != nil {
		lessonID, err = s.verifyLinkedLesson(ctx, tc.TenantID, in.LessonID)
		if err != nil {
			return model.WhiteboardBoardDetail{}, err
		}
	}
	if in.SourceLessonVersionID != nil || in.SourceLessonVersionNumber != nil {
		srcVerID, srcVerNum, err = s.verifyLinkedLessonVersion(ctx, tc.TenantID, lessonID, in.SourceLessonVersionID, in.SourceLessonVersionNumber)
		if err != nil {
			return model.WhiteboardBoardDetail{}, err
		}
	}

	cleanDoc, err := ValidateWhiteboardDocument(in.Document)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}
	cleanDoc, err = s.verifyAndHydrateResourceObjects(ctx, tc.TenantID, cleanDoc, &existingDoc)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	updated, updatedDoc, err := s.repo.SaveDraft(
		ctx,
		tc,
		boardID,
		in.ExpectedDraftRevision,
		model.WhiteboardBoard{
			Title:                     title,
			Description:               desc,
			Subject:                   subject,
			GradeBand:                 gradeBand,
			DensityMode:               density,
			LessonID:                  lessonID,
			SourceLessonVersionID:     srcVerID,
			SourceLessonVersionNumber: srcVerNum,
		},
		cleanDoc,
	)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}
	avail, err := s.resolveBoardResourceAvailability(ctx, tc.TenantID, updatedDoc)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	return model.WhiteboardBoardDetail{
		Board:                updated,
		Document:             updatedDoc,
		ResourceAvailability: avail,
		CanEdit:              true,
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
	avail, err := s.resolveBoardResourceAvailability(ctx, tc.TenantID, snap.Document)
	if err != nil {
		return model.WhiteboardVersionDetail{}, err
	}
	return model.WhiteboardVersionDetail{
		Version:              ver,
		Snapshot:             snap,
		ResourceAvailability: avail,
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
			Title:                     snap.Title,
			Description:               snap.Description,
			Subject:                   snap.Subject,
			GradeBand:                 snap.GradeBand,
			DensityMode:               snap.DensityMode,
			LessonID:                  board.LessonID,
			SourceLessonVersionID:     board.SourceLessonVersionID,
			SourceLessonVersionNumber: board.SourceLessonVersionNumber,
		},
		snap.Document,
	)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}
	avail, err := s.resolveBoardResourceAvailability(ctx, tc.TenantID, updatedDoc)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	return model.WhiteboardBoardDetail{
		Board:                updated,
		Document:             updatedDoc,
		ResourceAvailability: avail,
		CanEdit:              true,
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
		ID:                        uuid.New(),
		LessonID:                  board.LessonID,
		SourceLessonVersionID:     board.SourceLessonVersionID,
		SourceLessonVersionNumber: board.SourceLessonVersionNumber,
		Title:                     newTitle,
		Description:               board.Description,
		Subject:                   board.Subject,
		GradeBand:                 board.GradeBand,
		DensityMode:               board.DensityMode,
		SchemaVersion:             clonedDoc.SchemaVersion,
	}

	created, createdDoc, err := s.repo.CreateBoard(ctx, tc, newBoard, clonedDoc)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}
	avail, err := s.resolveBoardResourceAvailability(ctx, tc.TenantID, createdDoc)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	return model.WhiteboardBoardDetail{
		Board:                created,
		Document:             createdDoc,
		ResourceAvailability: avail,
		CanEdit:              true,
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

func extractBoardResourceSnapshots(doc *model.WhiteboardDocument) map[uuid.UUID]model.ResourceObjectPayload {
	out := make(map[uuid.UUID]model.ResourceObjectPayload)
	if doc == nil {
		return out
	}
	for _, p := range doc.Pages {
		for _, o := range p.Objects {
			if o.Type != model.WhiteboardObjResourceObject {
				continue
			}
			var rp model.ResourceObjectPayload
			if err := json.Unmarshal(o.Payload, &rp); err == nil && rp.ResourceID != uuid.Nil {
				out[rp.ResourceID] = rp
			}
		}
	}
	return out
}

func (s *WhiteboardService) verifyAndHydrateResourceObjects(
	ctx context.Context,
	tenantID uuid.UUID,
	doc model.WhiteboardDocument,
	prevDoc *model.WhiteboardDocument,
) (model.WhiteboardDocument, error) {
	idSet := make(map[uuid.UUID]struct{})
	ids := make([]uuid.UUID, 0)
	for _, p := range doc.Pages {
		for _, o := range p.Objects {
			if o.Type != model.WhiteboardObjResourceObject {
				continue
			}
			var rp model.ResourceObjectPayload
			if err := json.Unmarshal(o.Payload, &rp); err != nil || rp.ResourceID == uuid.Nil {
				return doc, fmt.Errorf("%w: malformed resource_object payload", ErrInvalidWhiteboardInput)
			}
			if _, ok := idSet[rp.ResourceID]; !ok {
				idSet[rp.ResourceID] = struct{}{}
				ids = append(ids, rp.ResourceID)
			}
		}
	}
	if len(ids) == 0 {
		return doc, nil
	}
	if s.resourceRepo == nil {
		return doc, errors.New("whiteboard: resource repository not configured")
	}

	readyMap, err := s.resourceRepo.GetReadyByIDs(ctx, tenantID, ids)
	if err != nil {
		return doc, err
	}
	prevSnaps := extractBoardResourceSnapshots(prevDoc)

	for pi := range doc.Pages {
		for oi := range doc.Pages[pi].Objects {
			obj := &doc.Pages[pi].Objects[oi]
			if obj.Type != model.WhiteboardObjResourceObject {
				continue
			}
			var rp model.ResourceObjectPayload
			if err := json.Unmarshal(obj.Payload, &rp); err != nil {
				return doc, fmt.Errorf("%w: malformed resource_object payload", ErrInvalidWhiteboardInput)
			}
			if res, ok := readyMap[rp.ResourceID]; ok {
				rp.Filename = res.Filename
				rp.ContentType = res.ContentType
				rp.SizeBytes = res.SizeBytes
			} else if prev, existed := prevSnaps[rp.ResourceID]; existed {
				rp.Filename = prev.Filename
				rp.ContentType = prev.ContentType
				rp.SizeBytes = prev.SizeBytes
			} else {
				return doc, fmt.Errorf("%w: resource %s is unavailable or unauthorized", ErrInvalidWhiteboardInput, rp.ResourceID)
			}
			hydrated, mErr := json.Marshal(rp)
			if mErr != nil {
				return doc, mErr
			}
			obj.Payload = hydrated
		}
	}
	return doc, nil
}

func (s *WhiteboardService) resolveBoardResourceAvailability(
	ctx context.Context,
	tenantID uuid.UUID,
	doc model.WhiteboardDocument,
) (map[string]model.ResourceRefInfo, error) {
	out := make(map[string]model.ResourceRefInfo)
	snaps := extractBoardResourceSnapshots(&doc)
	if len(snaps) == 0 || s.resourceRepo == nil {
		return out, nil
	}
	ids := make([]uuid.UUID, 0, len(snaps))
	for id := range snaps {
		ids = append(ids, id)
	}
	readyMap, err := s.resourceRepo.GetReadyByIDs(ctx, tenantID, ids)
	if err != nil {
		return nil, err
	}
	for id, snap := range snaps {
		if res, ok := readyMap[id]; ok {
			out[id.String()] = model.ResourceRefInfo{
				ID:                res.ID,
				Filename:          res.Filename,
				ContentType:       res.ContentType,
				SizeBytes:         res.SizeBytes,
				MalwareScanStatus: res.MalwareScanStatus,
				Available:         true,
			}
		} else {
			out[id.String()] = model.ResourceRefInfo{
				ID:                id,
				Filename:          snap.Filename,
				ContentType:       snap.ContentType,
				SizeBytes:         snap.SizeBytes,
				MalwareScanStatus: model.MalwareScanPending,
				Available:         false,
			}
		}
	}
	return out, nil
}
