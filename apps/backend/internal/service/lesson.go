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

var (
	ErrLessonForbidden        = errors.New("lesson: only the lesson author or an organization admin can modify this lesson")
	ErrLessonAlreadyPublished = errors.New("lesson: published lessons cannot be permanently deleted; archive instead")
	ErrLessonEmptyOutline     = errors.New("lesson: add at least one section before publishing")
)

type LessonService struct {
	repo           *repository.LessonRepository
	resourceRepo   *repository.ResourceRepository
	whiteboardRepo *repository.WhiteboardRepository
	activityRepo   *repository.ActivityRepository
	logger         *zerolog.Logger
}

func NewLessonService(
	repo *repository.LessonRepository,
	resourceRepo *repository.ResourceRepository,
	logger *zerolog.Logger,
) *LessonService {
	return &LessonService{
		repo:         repo,
		resourceRepo: resourceRepo,
		logger:       logger,
	}
}

func (s *LessonService) SetWhiteboardRepository(repo *repository.WhiteboardRepository) {
	s.whiteboardRepo = repo
}

func (s *LessonService) SetActivityRepository(repo *repository.ActivityRepository) {
	s.activityRepo = repo
}

func isWorkspaceAdmin(role model.Role) bool {
	return role == model.RoleOrgAdmin || role == model.RolePlatformAdmin
}

func canEditLesson(tc model.TenantContext, l model.Lesson) bool {
	return isWorkspaceAdmin(tc.Role) || l.CreatedByUserID == tc.UserID
}

func canViewLesson(tc model.TenantContext, l model.Lesson) bool {
	if canEditLesson(tc, l) {
		return true
	}
	return l.LatestPublishedVersionNumber > 0 && l.Status != model.LessonStatusArchived
}

func applySnapshotToLesson(base model.Lesson, snap model.LessonSnapshot) model.Lesson {
	out := base
	out.Title = snap.Title
	out.Description = snap.Description
	out.Subject = snap.Subject
	out.GradeBand = snap.GradeBand
	out.AgeRange = snap.AgeRange
	out.Topic = snap.Topic
	out.Subtopics = snap.Subtopics
	out.EstimatedDurationMinutes = snap.EstimatedDurationMinutes
	out.DensityMode = snap.DensityMode
	out.InstructionalMeta = snap.InstructionalMeta.Normalized()
	return out
}

func (s *LessonService) CreateLesson(
	ctx context.Context,
	tc model.TenantContext,
	in model.CreateLessonInput,
) (model.LessonDocument, error) {
	title, desc, subject, gradeBand, ageRange, topic, subtopics, duration, density, meta, err :=
		ValidateAndNormalizeLessonMetadata(
			in.Title, in.Description, in.Subject, in.GradeBand, in.AgeRange, in.Topic,
			in.Subtopics, in.EstimatedDurationMinutes, in.DensityMode, in.InstructionalMeta,
		)
	if err != nil {
		return model.LessonDocument{}, err
	}

	lesson := model.Lesson{
		ID:                       uuid.New(),
		Title:                    title,
		Description:              desc,
		Subject:                  subject,
		GradeBand:                gradeBand,
		AgeRange:                 ageRange,
		Topic:                    topic,
		Subtopics:                subtopics,
		EstimatedDurationMinutes: duration,
		DensityMode:              density,
		InstructionalMeta:        meta,
	}

	created, sections, blocks, err := s.repo.CreateLesson(
		ctx,
		tc,
		lesson,
		"Introduction",
		model.StageIntroduction,
		DefaultEmptyRichTextPayload(),
	)
	if err != nil {
		return model.LessonDocument{}, err
	}

	return model.LessonDocument{
		Lesson:               created,
		Sections:             sections,
		Blocks:               blocks,
		ResourceAvailability: map[string]model.ResourceRefInfo{},
		CanEdit:              true,
	}, nil
}

func (s *LessonService) ListLessons(
	ctx context.Context,
	tc model.TenantContext,
	filter model.ListLessonsFilter,
) ([]model.LessonListItem, error) {
	isAdmin := isWorkspaceAdmin(tc.Role)
	lessons, err := s.repo.ListLessons(ctx, tc, filter, isAdmin)
	if err != nil {
		return nil, err
	}

	out := make([]model.LessonListItem, 0, len(lessons))
	for _, l := range lessons {
		out = append(out, model.LessonListItem{
			Lesson:  l,
			CanEdit: canEditLesson(tc, l),
		})
	}
	return out, nil
}

func (s *LessonService) GetLesson(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
) (model.LessonDocument, error) {
	lesson, sections, blocks, err := s.repo.GetLessonWithDraft(ctx, tc.TenantID, lessonID)
	if err != nil {
		return model.LessonDocument{}, err
	}
	if !canViewLesson(tc, lesson) {
		return model.LessonDocument{}, repository.ErrLessonNotFound
	}

	editable := canEditLesson(tc, lesson)
	// Peer teachers viewing another teacher's published lesson read strictly from the latest
	// immutable published snapshot so unpublished draft edits are never exposed.
	if !editable {
		if lesson.LatestPublishedVersionID == nil {
			return model.LessonDocument{}, repository.ErrLessonNotFound
		}
		_, snap, err := s.repo.GetVersionByID(ctx, tc.TenantID, *lesson.LatestPublishedVersionID)
		if err != nil {
			return model.LessonDocument{}, err
		}
		lesson = applySnapshotToLesson(lesson, snap)
		sections = snap.Sections
		blocks = snap.Blocks
	}

	availability, err := s.resolveResourceAvailability(ctx, tc.TenantID, blocks)
	if err != nil {
		return model.LessonDocument{}, err
	}

	return model.LessonDocument{
		Lesson:               lesson,
		Sections:             sections,
		Blocks:               blocks,
		ResourceAvailability: availability,
		CanEdit:              editable,
	}, nil
}

func (s *LessonService) SaveDraft(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
	in model.SaveLessonDraftInput,
) (model.LessonDocument, error) {
	if in.ExpectedDraftRevision < 1 {
		return model.LessonDocument{}, fmt.Errorf("%w: expected_draft_revision must be >= 1", ErrInvalidLessonInput)
	}

	existing, _, existingBlocks, err := s.repo.GetLessonWithDraft(ctx, tc.TenantID, lessonID)
	if err != nil {
		return model.LessonDocument{}, err
	}
	if !canEditLesson(tc, existing) {
		return model.LessonDocument{}, ErrLessonForbidden
	}

	title, desc, subject, gradeBand, ageRange, topic, subtopics, duration, density, meta, err :=
		ValidateAndNormalizeLessonMetadata(
			in.Title, in.Description, in.Subject, in.GradeBand, in.AgeRange, in.Topic,
			in.Subtopics, in.EstimatedDurationMinutes, in.DensityMode, in.InstructionalMeta,
		)
	if err != nil {
		return model.LessonDocument{}, err
	}

	normSections, normBlocks, attachedIDs, err := ValidateDraftSectionsAndBlocks(in.Sections, in.Blocks)
	if err != nil {
		return model.LessonDocument{}, err
	}

	// Build a lookup of already-verified attachments on this lesson so deleting a file in
	// Resource Library does not break saving unrelated edits in an existing draft.
	existingAttachments := extractAttachmentSnapshotMap(existingBlocks)

	if len(attachedIDs) > 0 {
		if s.resourceRepo == nil {
			return model.LessonDocument{}, errors.New("lesson: resource repository not configured")
		}
		readyMap, err := s.resourceRepo.GetReadyByIDs(ctx, tc.TenantID, attachedIDs)
		if err != nil {
			return model.LessonDocument{}, err
		}
		for i, blk := range normBlocks {
			if blk.BlockType != model.BlockTypeResourceAttachment {
				continue
			}
			var p model.ResourceAttachmentPayload
			if err := json.Unmarshal(blk.Payload, &p); err != nil {
				return model.LessonDocument{}, ErrInvalidBlockPayload
			}
			if res, ok := readyMap[p.ResourceID]; ok {
				p.Filename = res.Filename
				p.ContentType = res.ContentType
				p.SizeBytes = res.SizeBytes
			} else if prevSnap, existed := existingAttachments[p.ResourceID]; existed {
				p.Filename = prevSnap.Filename
				p.ContentType = prevSnap.ContentType
				p.SizeBytes = prevSnap.SizeBytes
			} else {
				return model.LessonDocument{}, fmt.Errorf("%w: %s", ErrAttachedResourceInvalid, p.ResourceID)
			}
			hydrated, err := json.Marshal(p)
			if err != nil {
				return model.LessonDocument{}, fmt.Errorf("lesson: hydrate attachment payload: %w", err)
			}
			normBlocks[i].Payload = json.RawMessage(hydrated)
		}
	}

	// Verify tenant ownership and hydrate title/page_count for whiteboard_ref blocks.
	if s.whiteboardRepo != nil {
		existingBoardRefs := make(map[uuid.UUID]model.WhiteboardRefPayload)
		for _, eb := range existingBlocks {
			if eb.BlockType == model.BlockTypeWhiteboardRef {
				var p model.WhiteboardRefPayload
				if json.Unmarshal(eb.Payload, &p) == nil && p.BoardID != uuid.Nil {
					existingBoardRefs[p.BoardID] = p
				}
			}
		}
		boardIDSet := make(map[uuid.UUID]struct{})
		boardIDs := make([]uuid.UUID, 0)
		for _, blk := range normBlocks {
			if blk.BlockType != model.BlockTypeWhiteboardRef {
				continue
			}
			var p model.WhiteboardRefPayload
			if err := json.Unmarshal(blk.Payload, &p); err != nil {
				return model.LessonDocument{}, ErrInvalidBlockPayload
			}
			if _, seen := boardIDSet[p.BoardID]; !seen {
				boardIDSet[p.BoardID] = struct{}{}
				boardIDs = append(boardIDs, p.BoardID)
			}
		}
		if len(boardIDs) > 0 {
			boardsMap, err := s.whiteboardRepo.GetBoardsSummaryByIDs(ctx, tc.TenantID, boardIDs)
			if err != nil {
				return model.LessonDocument{}, err
			}
			for i, blk := range normBlocks {
				if blk.BlockType != model.BlockTypeWhiteboardRef {
					continue
				}
				var p model.WhiteboardRefPayload
				if err := json.Unmarshal(blk.Payload, &p); err != nil {
					return model.LessonDocument{}, ErrInvalidBlockPayload
				}
				if b, ok := boardsMap[p.BoardID]; ok {
					p.Title = b.Title
					p.PageCount = b.PageCount
				} else if prev, existed := existingBoardRefs[p.BoardID]; existed {
					p.Title = prev.Title
					p.PageCount = prev.PageCount
				} else {
					return model.LessonDocument{}, fmt.Errorf("%w: %s", ErrLinkedBoardInvalid, p.BoardID)
				}
				hydrated, err := json.Marshal(p)
				if err != nil {
					return model.LessonDocument{}, fmt.Errorf("lesson: hydrate whiteboard_ref payload: %w", err)
				}
				normBlocks[i].Payload = json.RawMessage(hydrated)
			}
		}
	}

	if s.activityRepo != nil {
		for i, blk := range normBlocks {
			if blk.BlockType != model.BlockTypeActivityRef {
				continue
			}
			var p model.ActivityRefPayload
			if err := json.Unmarshal(blk.Payload, &p); err != nil {
				return model.LessonDocument{}, ErrInvalidBlockPayload
			}
			act, err := s.activityRepo.GetActivity(ctx, tc.TenantID, p.ActivityID)
			if err != nil {
				return model.LessonDocument{}, fmt.Errorf("%w: linked activity %s not found in workspace", ErrInvalidBlockPayload, p.ActivityID)
			}
			p.Title = act.Title
			p.ActivityType = act.ActivityType
			if act.LatestPublishedVersionID != nil {
				p.ActivityVersionID = act.LatestPublishedVersionID
			}
			hydrated, err := json.Marshal(p)
			if err != nil {
				return model.LessonDocument{}, fmt.Errorf("lesson: hydrate activity_ref payload: %w", err)
			}
			normBlocks[i].Payload = json.RawMessage(hydrated)
		}
	}

	lessonUpdate := model.Lesson{
		Title:                    title,
		Description:              desc,
		Subject:                  subject,
		GradeBand:                gradeBand,
		AgeRange:                 ageRange,
		Topic:                    topic,
		Subtopics:                subtopics,
		EstimatedDurationMinutes: duration,
		DensityMode:              density,
		InstructionalMeta:        meta,
	}

	updated, sections, blocks, err := s.repo.SaveDraft(
		ctx,
		tc,
		lessonID,
		in.ExpectedDraftRevision,
		lessonUpdate,
		normSections,
		normBlocks,
	)
	if err != nil {
		return model.LessonDocument{}, err
	}

	availability, err := s.resolveResourceAvailability(ctx, tc.TenantID, blocks)
	if err != nil {
		return model.LessonDocument{}, err
	}

	return model.LessonDocument{
		Lesson:               updated,
		Sections:             sections,
		Blocks:               blocks,
		ResourceAvailability: availability,
		CanEdit:              true,
	}, nil
}

// PublishLesson freezes the current draft into a new immutable numbered lesson_versions snapshot.
func (s *LessonService) PublishLesson(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
	in model.PublishLessonInput,
) (model.Lesson, model.LessonVersionSummary, error) {
	changeSummary, err := ValidateChangeSummary(in.ChangeSummary)
	if err != nil {
		return model.Lesson{}, model.LessonVersionSummary{}, err
	}

	lesson, sections, blocks, err := s.repo.GetLessonWithDraft(ctx, tc.TenantID, lessonID)
	if err != nil {
		return model.Lesson{}, model.LessonVersionSummary{}, err
	}
	if !canEditLesson(tc, lesson) {
		return model.Lesson{}, model.LessonVersionSummary{}, ErrLessonForbidden
	}
	if len(sections) == 0 {
		return model.Lesson{}, model.LessonVersionSummary{}, ErrLessonEmptyOutline
	}
	if in.ExpectedDraftRevision > 0 && lesson.DraftRevision != in.ExpectedDraftRevision {
		return model.Lesson{}, model.LessonVersionSummary{}, repository.ErrDraftRevisionConflict
	}

	snapshot := model.LessonSnapshot{
		Title:                    lesson.Title,
		Description:              lesson.Description,
		Subject:                  lesson.Subject,
		GradeBand:                lesson.GradeBand,
		AgeRange:                 lesson.AgeRange,
		Topic:                    lesson.Topic,
		Subtopics:                lesson.Subtopics,
		EstimatedDurationMinutes: lesson.EstimatedDurationMinutes,
		DensityMode:              lesson.DensityMode,
		InstructionalMeta:        lesson.InstructionalMeta.Normalized(),
		Sections:                 sections,
		Blocks:                   blocks,
	}

	return s.repo.PublishVersion(ctx, tc, lessonID, in.ExpectedDraftRevision, changeSummary, snapshot)
}

func (s *LessonService) ListVersions(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
) ([]model.LessonVersionSummary, error) {
	lesson, err := s.repo.GetLesson(ctx, tc.TenantID, lessonID)
	if err != nil {
		return nil, err
	}
	if !canViewLesson(tc, lesson) {
		return nil, repository.ErrLessonNotFound
	}
	return s.repo.ListVersions(ctx, tc.TenantID, lessonID)
}

func (s *LessonService) GetVersion(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
	versionNumber int,
) (model.LessonVersionDetail, error) {
	if versionNumber < 1 {
		return model.LessonVersionDetail{}, repository.ErrLessonVersionNotFound
	}
	lesson, err := s.repo.GetLesson(ctx, tc.TenantID, lessonID)
	if err != nil {
		return model.LessonVersionDetail{}, err
	}
	if !canViewLesson(tc, lesson) {
		return model.LessonVersionDetail{}, repository.ErrLessonNotFound
	}

	ver, snap, err := s.repo.GetVersionByNumber(ctx, tc.TenantID, lessonID, versionNumber)
	if err != nil {
		return model.LessonVersionDetail{}, err
	}
	availability, err := s.resolveResourceAvailability(ctx, tc.TenantID, snap.Blocks)
	if err != nil {
		return model.LessonVersionDetail{}, err
	}

	return model.LessonVersionDetail{
		Version:              ver,
		Snapshot:             snap,
		ResourceAvailability: availability,
	}, nil
}

// RestoreVersionToDraft copies an immutable published snapshot back into the editable draft,
// incrementing draft_revision while leaving all published lesson_versions untouched.
func (s *LessonService) RestoreVersionToDraft(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
	versionNumber int,
	expectedDraftRevision int,
) (model.LessonDocument, error) {
	if versionNumber < 1 {
		return model.LessonDocument{}, repository.ErrLessonVersionNotFound
	}
	if expectedDraftRevision < 1 {
		return model.LessonDocument{}, fmt.Errorf("%w: expected_draft_revision must be >= 1", ErrInvalidLessonInput)
	}

	existing, err := s.repo.GetLesson(ctx, tc.TenantID, lessonID)
	if err != nil {
		return model.LessonDocument{}, err
	}
	if !canEditLesson(tc, existing) {
		return model.LessonDocument{}, ErrLessonForbidden
	}

	_, snap, err := s.repo.GetVersionByNumber(ctx, tc.TenantID, lessonID, versionNumber)
	if err != nil {
		return model.LessonDocument{}, err
	}

	sectionInputs := make([]model.DraftSectionInput, 0, len(snap.Sections))
	for _, sec := range snap.Sections {
		sectionInputs = append(sectionInputs, model.DraftSectionInput{
			ID:               sec.ID,
			ParentSectionID:  sec.ParentSectionID,
			Title:            sec.Title,
			StageTag:         sec.StageTag,
			EstimatedMinutes: sec.EstimatedMinutes,
			Position:         sec.Position,
		})
	}
	blockInputs := make([]model.DraftBlockInput, 0, len(snap.Blocks))
	for _, blk := range snap.Blocks {
		blockInputs = append(blockInputs, model.DraftBlockInput{
			ID:            blk.ID,
			SectionID:     blk.SectionID,
			BlockType:     blk.BlockType,
			SchemaVersion: blk.SchemaVersion,
			Position:      blk.Position,
			Payload:       blk.Payload,
		})
	}

	lessonUpdate := model.Lesson{
		Title:                    snap.Title,
		Description:              snap.Description,
		Subject:                  snap.Subject,
		GradeBand:                snap.GradeBand,
		AgeRange:                 snap.AgeRange,
		Topic:                    snap.Topic,
		Subtopics:                snap.Subtopics,
		EstimatedDurationMinutes: snap.EstimatedDurationMinutes,
		DensityMode:              snap.DensityMode,
		InstructionalMeta:        snap.InstructionalMeta.Normalized(),
	}

	updated, sections, blocks, err := s.repo.SaveDraft(
		ctx,
		tc,
		lessonID,
		expectedDraftRevision,
		lessonUpdate,
		sectionInputs,
		blockInputs,
	)
	if err != nil {
		return model.LessonDocument{}, err
	}

	availability, err := s.resolveResourceAvailability(ctx, tc.TenantID, blocks)
	if err != nil {
		return model.LessonDocument{}, err
	}

	return model.LessonDocument{
		Lesson:               updated,
		Sections:             sections,
		Blocks:               blocks,
		ResourceAvailability: availability,
		CanEdit:              true,
	}, nil
}

func (s *LessonService) DuplicateLesson(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
) (model.LessonDocument, error) {
	srcLesson, srcSections, srcBlocks, err := s.repo.GetLessonWithDraft(ctx, tc.TenantID, lessonID)
	if err != nil {
		return model.LessonDocument{}, err
	}
	if !canViewLesson(tc, srcLesson) {
		return model.LessonDocument{}, repository.ErrLessonNotFound
	}

	// Peer teachers duplicating another teacher's published lesson always deep-copy
	// from the latest immutable published snapshot, never unpublished draft edits.
	if !canEditLesson(tc, srcLesson) {
		if srcLesson.LatestPublishedVersionID == nil {
			return model.LessonDocument{}, repository.ErrLessonNotFound
		}
		_, snap, err := s.repo.GetVersionByID(ctx, tc.TenantID, *srcLesson.LatestPublishedVersionID)
		if err != nil {
			return model.LessonDocument{}, err
		}
		srcLesson = applySnapshotToLesson(srcLesson, snap)
		srcSections = snap.Sections
		srcBlocks = snap.Blocks
	}

	copyTitle := buildCopyTitle(srcLesson.Title)
	created, sections, blocks, err := s.repo.DuplicateLesson(ctx, tc, srcLesson, srcSections, srcBlocks, copyTitle)
	if err != nil {
		return model.LessonDocument{}, err
	}

	availability, err := s.resolveResourceAvailability(ctx, tc.TenantID, blocks)
	if err != nil {
		return model.LessonDocument{}, err
	}

	return model.LessonDocument{
		Lesson:               created,
		Sections:             sections,
		Blocks:               blocks,
		ResourceAvailability: availability,
		CanEdit:              true,
	}, nil
}

func (s *LessonService) ArchiveLesson(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
) (model.Lesson, error) {
	existing, err := s.repo.GetLesson(ctx, tc.TenantID, lessonID)
	if err != nil {
		return model.Lesson{}, err
	}
	if !canEditLesson(tc, existing) {
		return model.Lesson{}, ErrLessonForbidden
	}
	return s.repo.SetLessonStatus(ctx, tc, lessonID, model.LessonStatusArchived)
}

func (s *LessonService) UnarchiveLesson(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
) (model.Lesson, error) {
	existing, err := s.repo.GetLesson(ctx, tc.TenantID, lessonID)
	if err != nil {
		return model.Lesson{}, err
	}
	if !canEditLesson(tc, existing) {
		return model.Lesson{}, ErrLessonForbidden
	}
	target := model.LessonStatusDraft
	if existing.LatestPublishedVersionNumber > 0 {
		target = model.LessonStatusPublished
	}
	return s.repo.SetLessonStatus(ctx, tc, lessonID, target)
}

func (s *LessonService) DeleteLesson(
	ctx context.Context,
	tc model.TenantContext,
	lessonID uuid.UUID,
) error {
	existing, err := s.repo.GetLesson(ctx, tc.TenantID, lessonID)
	if err != nil {
		return err
	}
	if !canEditLesson(tc, existing) {
		return ErrLessonForbidden
	}
	if existing.LatestPublishedVersionNumber > 0 {
		return ErrLessonAlreadyPublished
	}

	deleted, err := s.repo.DeleteUnpublishedLesson(ctx, tc.TenantID, lessonID)
	if err != nil {
		return err
	}
	if !deleted {
		return ErrLessonAlreadyPublished
	}
	return nil
}

func extractAttachmentSnapshotMap(blocks []model.LessonBlock) map[uuid.UUID]model.ResourceAttachmentPayload {
	out := make(map[uuid.UUID]model.ResourceAttachmentPayload)
	for _, blk := range blocks {
		if blk.BlockType != model.BlockTypeResourceAttachment {
			continue
		}
		var p model.ResourceAttachmentPayload
		if err := json.Unmarshal(blk.Payload, &p); err == nil && p.ResourceID != uuid.Nil {
			out[p.ResourceID] = p
		}
	}
	return out
}

func (s *LessonService) resolveResourceAvailability(
	ctx context.Context,
	tenantID uuid.UUID,
	blocks []model.LessonBlock,
) (map[string]model.ResourceRefInfo, error) {
	out := make(map[string]model.ResourceRefInfo)
	if s.resourceRepo == nil {
		return out, nil
	}

	ids := make([]uuid.UUID, 0)
	seen := make(map[uuid.UUID]model.ResourceAttachmentPayload)
	for _, blk := range blocks {
		if blk.BlockType != model.BlockTypeResourceAttachment {
			continue
		}
		var p model.ResourceAttachmentPayload
		if err := json.Unmarshal(blk.Payload, &p); err != nil || p.ResourceID == uuid.Nil {
			continue
		}
		if _, ok := seen[p.ResourceID]; !ok {
			seen[p.ResourceID] = p
			ids = append(ids, p.ResourceID)
		}
	}
	if len(ids) == 0 {
		return out, nil
	}

	readyMap, err := s.resourceRepo.GetReadyByIDs(ctx, tenantID, ids)
	if err != nil {
		return nil, err
	}

	for id, snap := range seen {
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

func buildCopyTitle(original string) string {
	base := strings.TrimSpace(original)
	suffix := " (Copy)"
	if utf8.RuneCountInString(base)+utf8.RuneCountInString(suffix) <= MaxLessonTitleLen {
		return base + suffix
	}
	runes := []rune(base)
	maxBase := MaxLessonTitleLen - utf8.RuneCountInString(suffix)
	if maxBase < 1 {
		return "Lesson Copy"
	}
	return strings.TrimSpace(string(runes[:maxBase])) + suffix
}
