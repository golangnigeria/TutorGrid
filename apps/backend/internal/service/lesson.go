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
)

type LessonService struct {
	repo         *repository.LessonRepository
	resourceRepo *repository.ResourceRepository
	logger       *zerolog.Logger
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

	availability, err := s.resolveResourceAvailability(ctx, tc.TenantID, blocks)
	if err != nil {
		return model.LessonDocument{}, err
	}

	return model.LessonDocument{
		Lesson:               lesson,
		Sections:             sections,
		Blocks:               blocks,
		ResourceAvailability: availability,
		CanEdit:              canEditLesson(tc, lesson),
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

	existing, err := s.repo.GetLesson(ctx, tc.TenantID, lessonID)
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

	// Verify all attached Resource Library IDs belong to the active tenant and are ready,
	// then hydrate canonical file metadata strictly server-side (never trusting client fields).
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
			res, ok := readyMap[p.ResourceID]
			if !ok {
				return model.LessonDocument{}, fmt.Errorf("%w: %s", ErrAttachedResourceInvalid, p.ResourceID)
			}
			p.Filename = res.Filename
			p.ContentType = res.ContentType
			p.SizeBytes = res.SizeBytes
			hydrated, err := json.Marshal(p)
			if err != nil {
				return model.LessonDocument{}, fmt.Errorf("lesson: hydrate attachment payload: %w", err)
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
