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

const (
	MaxReusableTagsCount = 15
)

var (
	ErrReusableItemForbidden = errors.New("reusable_library: only the item creator or an organization admin can modify this item")
	ErrTemplateNotFound      = errors.New("reusable_library: template not found")
)

type ReusableLibraryService struct {
	repo         *repository.ReusableLibraryRepository
	lessonRepo   *repository.LessonRepository
	resourceRepo *repository.ResourceRepository
	logger       *zerolog.Logger
}

func NewReusableLibraryService(
	repo *repository.ReusableLibraryRepository,
	lessonRepo *repository.LessonRepository,
	resourceRepo *repository.ResourceRepository,
	logger *zerolog.Logger,
) *ReusableLibraryService {
	return &ReusableLibraryService{
		repo:         repo,
		lessonRepo:   lessonRepo,
		resourceRepo: resourceRepo,
		logger:       logger,
	}
}

func canViewReusableItem(tc model.TenantContext, item model.ReusableLibraryItem) bool {
	if item.Scope == model.ReusableScopeWorkspace {
		return true
	}
	if item.CreatedByUserID == tc.UserID {
		return true
	}
	return isWorkspaceAdmin(tc.Role)
}

func canManageReusableItem(tc model.TenantContext, item model.ReusableLibraryItem) bool {
	if item.CreatedByUserID == tc.UserID {
		return true
	}
	if tc.Role == model.RolePlatformAdmin {
		return true
	}
	return item.Scope == model.ReusableScopeWorkspace && tc.Role == model.RoleOrgAdmin
}

func (s *ReusableLibraryService) ListCuratedTemplates() []model.CuratedStarterTemplate {
	return CuratedStarterTemplates()
}

// CreateLessonFromTemplate deep-copies either a built-in curated starter template or an
// authorized reusable lesson_template into a brand-new draft owned by tc.UserID.
func (s *ReusableLibraryService) CreateLessonFromTemplate(
	ctx context.Context,
	tc model.TenantContext,
	in model.CreateLessonFromTemplateInput,
) (model.LessonDocument, error) {
	var snap model.LessonSnapshot
	var defaultTitle string

	switch {
	case strings.TrimSpace(in.CuratedSlug) != "":
		tpl, ok := FindCuratedTemplateBySlug(strings.TrimSpace(in.CuratedSlug))
		if !ok {
			return model.LessonDocument{}, ErrTemplateNotFound
		}
		snap = tpl.Snapshot
		defaultTitle = tpl.Snapshot.Title
	case in.ReusableItemID != nil && *in.ReusableItemID != uuid.Nil:
		item, err := s.repo.GetItem(ctx, tc.TenantID, *in.ReusableItemID)
		if err != nil {
			if errors.Is(err, repository.ErrReusableItemNotFound) {
				return model.LessonDocument{}, ErrTemplateNotFound
			}
			return model.LessonDocument{}, err
		}
		if item.ItemType != model.ReusableItemLessonTemplate || !canViewReusableItem(tc, item) {
			return model.LessonDocument{}, ErrTemplateNotFound
		}
		if err := json.Unmarshal(item.Payload, &snap); err != nil {
			return model.LessonDocument{}, fmt.Errorf("%w: invalid template payload", ErrInvalidLessonInput)
		}
		defaultTitle = item.Title
		if strings.TrimSpace(snap.Title) != "" {
			defaultTitle = snap.Title
		}
	default:
		return model.LessonDocument{}, fmt.Errorf("%w: curated_slug or reusable_item_id is required", ErrInvalidLessonInput)
	}

	title := strings.TrimSpace(in.Title)
	if title == "" {
		title = strings.TrimSpace(defaultTitle)
	}
	if title == "" {
		title = "Untitled Lesson"
	}
	if utf8.RuneCountInString(title) > MaxLessonTitleLen {
		return model.LessonDocument{}, fmt.Errorf("%w: title exceeds %d characters", ErrInvalidLessonInput, MaxLessonTitleLen)
	}

	density := snap.DensityMode
	if !density.Valid() {
		density = model.DensityMiddle
	}

	srcLesson := model.Lesson{
		Title:                    title,
		Description:              snap.Description,
		Subject:                  snap.Subject,
		GradeBand:                snap.GradeBand,
		AgeRange:                 snap.AgeRange,
		Topic:                    snap.Topic,
		Subtopics:                snap.Subtopics,
		EstimatedDurationMinutes: snap.EstimatedDurationMinutes,
		DensityMode:              density,
		InstructionalMeta:        snap.InstructionalMeta.Normalized(),
	}

	created, sections, blocks, err := s.lessonRepo.DuplicateLesson(ctx, tc, srcLesson, snap.Sections, snap.Blocks, title)
	if err != nil {
		return model.LessonDocument{}, err
	}

	lessonSvc := NewLessonService(s.lessonRepo, s.resourceRepo, s.logger)
	availability, err := lessonSvc.resolveResourceAvailability(ctx, tc.TenantID, blocks)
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

func (s *ReusableLibraryService) CreateItem(
	ctx context.Context,
	tc model.TenantContext,
	in model.CreateReusableItemInput,
) (model.ReusableLibraryListItem, error) {
	if !in.ItemType.Valid() {
		return model.ReusableLibraryListItem{}, fmt.Errorf("%w: unsupported item_type %q", ErrInvalidLessonInput, in.ItemType)
	}
	scope := in.Scope
	if scope == "" {
		scope = model.ReusableScopePersonal
	}
	if !scope.Valid() {
		return model.ReusableLibraryListItem{}, fmt.Errorf("%w: unsupported scope %q", ErrInvalidLessonInput, scope)
	}

	title := strings.TrimSpace(in.Title)
	if title == "" || utf8.RuneCountInString(title) > MaxLessonTitleLen {
		return model.ReusableLibraryListItem{}, fmt.Errorf("%w: title is required and must be at most %d characters", ErrInvalidLessonInput, MaxLessonTitleLen)
	}
	desc := strings.TrimSpace(in.Description)
	if utf8.RuneCountInString(desc) > MaxLessonDescLen {
		return model.ReusableLibraryListItem{}, fmt.Errorf("%w: description exceeds %d characters", ErrInvalidLessonInput, MaxLessonDescLen)
	}
	subject := strings.TrimSpace(in.Subject)
	gradeBand := strings.TrimSpace(in.GradeBand)
	if utf8.RuneCountInString(subject) > MaxShortMetaLen || utf8.RuneCountInString(gradeBand) > MaxShortMetaLen {
		return model.ReusableLibraryListItem{}, fmt.Errorf("%w: subject or grade_band exceeds %d characters", ErrInvalidLessonInput, MaxShortMetaLen)
	}
	tags, err := normalizeStringList(in.Tags, MaxReusableTagsCount, MaxShortMetaLen, "tags")
	if err != nil {
		return model.ReusableLibraryListItem{}, err
	}

	cleanPayload, err := s.validateAndNormalizeReusablePayload(ctx, tc.TenantID, in.ItemType, in.Payload)
	if err != nil {
		return model.ReusableLibraryListItem{}, err
	}

	created, err := s.repo.CreateItem(ctx, tc, model.ReusableLibraryItem{
		ID:            uuid.New(),
		ItemType:      in.ItemType,
		Scope:         scope,
		Title:         title,
		Description:   desc,
		Subject:       subject,
		GradeBand:     gradeBand,
		Tags:          tags,
		SchemaVersion: 1,
		Payload:       cleanPayload,
	})
	if err != nil {
		return model.ReusableLibraryListItem{}, err
	}

	return model.ReusableLibraryListItem{
		Item:      created,
		CanManage: true,
	}, nil
}

func (s *ReusableLibraryService) ListItems(
	ctx context.Context,
	tc model.TenantContext,
	filter model.ListReusableItemsFilter,
) ([]model.ReusableLibraryListItem, error) {
	items, err := s.repo.ListItems(ctx, tc, filter, isWorkspaceAdmin(tc.Role))
	if err != nil {
		return nil, err
	}
	out := make([]model.ReusableLibraryListItem, 0, len(items))
	for _, it := range items {
		out = append(out, model.ReusableLibraryListItem{
			Item:      it,
			CanManage: canManageReusableItem(tc, it),
		})
	}
	return out, nil
}

func (s *ReusableLibraryService) GetItem(
	ctx context.Context,
	tc model.TenantContext,
	itemID uuid.UUID,
) (model.ReusableLibraryListItem, error) {
	item, err := s.repo.GetItem(ctx, tc.TenantID, itemID)
	if err != nil {
		return model.ReusableLibraryListItem{}, err
	}
	if !canViewReusableItem(tc, item) {
		return model.ReusableLibraryListItem{}, repository.ErrReusableItemNotFound
	}
	return model.ReusableLibraryListItem{
		Item:      item,
		CanManage: canManageReusableItem(tc, item),
	}, nil
}

func (s *ReusableLibraryService) UpdateItem(
	ctx context.Context,
	tc model.TenantContext,
	itemID uuid.UUID,
	in model.UpdateReusableItemInput,
) (model.ReusableLibraryListItem, error) {
	existing, err := s.repo.GetItem(ctx, tc.TenantID, itemID)
	if err != nil {
		return model.ReusableLibraryListItem{}, err
	}
	if !canViewReusableItem(tc, existing) {
		return model.ReusableLibraryListItem{}, repository.ErrReusableItemNotFound
	}
	if !canManageReusableItem(tc, existing) {
		return model.ReusableLibraryListItem{}, ErrReusableItemForbidden
	}

	next := existing
	if in.Scope != nil {
		if !in.Scope.Valid() {
			return model.ReusableLibraryListItem{}, fmt.Errorf("%w: unsupported scope %q", ErrInvalidLessonInput, *in.Scope)
		}
		next.Scope = *in.Scope
	}
	if in.Title != nil {
		t := strings.TrimSpace(*in.Title)
		if t == "" || utf8.RuneCountInString(t) > MaxLessonTitleLen {
			return model.ReusableLibraryListItem{}, fmt.Errorf("%w: title is required and must be at most %d characters", ErrInvalidLessonInput, MaxLessonTitleLen)
		}
		next.Title = t
	}
	if in.Description != nil {
		d := strings.TrimSpace(*in.Description)
		if utf8.RuneCountInString(d) > MaxLessonDescLen {
			return model.ReusableLibraryListItem{}, fmt.Errorf("%w: description exceeds %d characters", ErrInvalidLessonInput, MaxLessonDescLen)
		}
		next.Description = d
	}
	if in.Subject != nil {
		sub := strings.TrimSpace(*in.Subject)
		if utf8.RuneCountInString(sub) > MaxShortMetaLen {
			return model.ReusableLibraryListItem{}, fmt.Errorf("%w: subject exceeds %d characters", ErrInvalidLessonInput, MaxShortMetaLen)
		}
		next.Subject = sub
	}
	if in.GradeBand != nil {
		gb := strings.TrimSpace(*in.GradeBand)
		if utf8.RuneCountInString(gb) > MaxShortMetaLen {
			return model.ReusableLibraryListItem{}, fmt.Errorf("%w: grade_band exceeds %d characters", ErrInvalidLessonInput, MaxShortMetaLen)
		}
		next.GradeBand = gb
	}
	if in.Tags != nil {
		tags, err := normalizeStringList(in.Tags, MaxReusableTagsCount, MaxShortMetaLen, "tags")
		if err != nil {
			return model.ReusableLibraryListItem{}, err
		}
		next.Tags = tags
	}

	updated, err := s.repo.UpdateItem(ctx, tc.TenantID, next)
	if err != nil {
		return model.ReusableLibraryListItem{}, err
	}
	return model.ReusableLibraryListItem{
		Item:      updated,
		CanManage: canManageReusableItem(tc, updated),
	}, nil
}

func (s *ReusableLibraryService) DeleteItem(
	ctx context.Context,
	tc model.TenantContext,
	itemID uuid.UUID,
) error {
	existing, err := s.repo.GetItem(ctx, tc.TenantID, itemID)
	if err != nil {
		return err
	}
	if !canViewReusableItem(tc, existing) {
		return repository.ErrReusableItemNotFound
	}
	if !canManageReusableItem(tc, existing) {
		return ErrReusableItemForbidden
	}
	deleted, err := s.repo.DeleteItem(ctx, tc.TenantID, itemID)
	if err != nil {
		return err
	}
	if !deleted {
		return repository.ErrReusableItemNotFound
	}
	return nil
}

func (s *ReusableLibraryService) validateAndNormalizeReusablePayload(
	ctx context.Context,
	tenantID uuid.UUID,
	itemType model.ReusableItemType,
	raw json.RawMessage,
) (json.RawMessage, error) {
	if len(raw) == 0 {
		return nil, fmt.Errorf("%w: payload is required", ErrInvalidBlockPayload)
	}

	switch itemType {
	case model.ReusableItemLessonTemplate:
		var snap model.LessonSnapshot
		if err := json.Unmarshal(raw, &snap); err != nil {
			return nil, fmt.Errorf("%w: malformed lesson_template payload", ErrInvalidBlockPayload)
		}
		title, desc, subject, grade, age, topic, subtopics, dur, density, meta, err :=
			ValidateAndNormalizeLessonMetadata(
				snap.Title, snap.Description, snap.Subject, snap.GradeBand, snap.AgeRange, snap.Topic,
				snap.Subtopics, snap.EstimatedDurationMinutes, snap.DensityMode, snap.InstructionalMeta,
			)
		if err != nil {
			return nil, err
		}
		secInputs := sectionsToDraftInputs(snap.Sections)
		blkInputs := blocksToDraftInputs(snap.Blocks)
		normSecs, normBlks, attachedIDs, err := ValidateDraftSectionsAndBlocks(secInputs, blkInputs)
		if err != nil {
			return nil, err
		}
		normBlks, err = s.hydrateVerifiedAttachments(ctx, tenantID, normBlks, attachedIDs)
		if err != nil {
			return nil, err
		}
		cleanSnap := model.LessonSnapshot{
			Title:                    title,
			Description:              desc,
			Subject:                  subject,
			GradeBand:                grade,
			AgeRange:                 age,
			Topic:                    topic,
			Subtopics:                subtopics,
			EstimatedDurationMinutes: dur,
			DensityMode:              density,
			InstructionalMeta:        meta,
			Sections:                 draftInputsToSections(normSecs),
			Blocks:                   draftInputsToBlocks(normBlks),
		}
		b, err := json.Marshal(cleanSnap)
		return json.RawMessage(b), err

	case model.ReusableItemSection:
		var secPayload model.ReusableSectionPayload
		if err := json.Unmarshal(raw, &secPayload); err != nil {
			return nil, fmt.Errorf("%w: malformed section payload", ErrInvalidBlockPayload)
		}
		if len(secPayload.Sections) == 0 {
			return nil, fmt.Errorf("%w: reusable section must include at least one section", ErrInvalidBlockPayload)
		}
		secInputs := sectionsToDraftInputs(secPayload.Sections)
		blkInputs := blocksToDraftInputs(secPayload.Blocks)
		normSecs, normBlks, attachedIDs, err := ValidateDraftSectionsAndBlocks(secInputs, blkInputs)
		if err != nil {
			return nil, err
		}
		normBlks, err = s.hydrateVerifiedAttachments(ctx, tenantID, normBlks, attachedIDs)
		if err != nil {
			return nil, err
		}
		cleanSec := model.ReusableSectionPayload{
			Sections: draftInputsToSections(normSecs),
			Blocks:   draftInputsToBlocks(normBlks),
		}
		b, err := json.Marshal(cleanSec)
		return json.RawMessage(b), err

	case model.ReusableItemBlock:
		var blkPayload model.ReusableBlockPayload
		if err := json.Unmarshal(raw, &blkPayload); err != nil {
			return nil, fmt.Errorf("%w: malformed block payload", ErrInvalidBlockPayload)
		}
		dummySecID := uuid.New()
		_, normBlks, attachedIDs, err := ValidateDraftSectionsAndBlocks(
			[]model.DraftSectionInput{{ID: dummySecID, Title: "Reusable Block", Position: 0}},
			[]model.DraftBlockInput{{
				ID:            uuid.New(),
				SectionID:     dummySecID,
				BlockType:     blkPayload.BlockType,
				SchemaVersion: blkPayload.SchemaVersion,
				Position:      0,
				Payload:       blkPayload.Payload,
			}},
		)
		if err != nil {
			return nil, err
		}
		normBlks, err = s.hydrateVerifiedAttachments(ctx, tenantID, normBlks, attachedIDs)
		if err != nil {
			return nil, err
		}
		cleanBlk := model.ReusableBlockPayload{
			BlockType:     normBlks[0].BlockType,
			SchemaVersion: normBlks[0].SchemaVersion,
			Payload:       normBlks[0].Payload,
		}
		b, err := json.Marshal(cleanBlk)
		return json.RawMessage(b), err

	default:
		return nil, fmt.Errorf("%w: unsupported item_type %q", ErrInvalidLessonInput, itemType)
	}
}

func (s *ReusableLibraryService) hydrateVerifiedAttachments(
	ctx context.Context,
	tenantID uuid.UUID,
	blocks []model.DraftBlockInput,
	attachedIDs []uuid.UUID,
) ([]model.DraftBlockInput, error) {
	if len(attachedIDs) == 0 {
		return blocks, nil
	}
	if s.resourceRepo == nil {
		return nil, errors.New("reusable_library: resource repository not configured")
	}
	readyMap, err := s.resourceRepo.GetReadyByIDs(ctx, tenantID, attachedIDs)
	if err != nil {
		return nil, err
	}
	for i, blk := range blocks {
		if blk.BlockType != model.BlockTypeResourceAttachment {
			continue
		}
		var p model.ResourceAttachmentPayload
		if err := json.Unmarshal(blk.Payload, &p); err != nil {
			return nil, ErrInvalidBlockPayload
		}
		res, ok := readyMap[p.ResourceID]
		if !ok {
			return nil, fmt.Errorf("%w: %s", ErrAttachedResourceInvalid, p.ResourceID)
		}
		p.Filename = res.Filename
		p.ContentType = res.ContentType
		p.SizeBytes = res.SizeBytes
		hydrated, err := json.Marshal(p)
		if err != nil {
			return nil, err
		}
		blocks[i].Payload = json.RawMessage(hydrated)
	}
	return blocks, nil
}

func sectionsToDraftInputs(sections []model.LessonSection) []model.DraftSectionInput {
	out := make([]model.DraftSectionInput, 0, len(sections))
	for _, s := range sections {
		out = append(out, model.DraftSectionInput{
			ID:               s.ID,
			ParentSectionID:  s.ParentSectionID,
			Title:            s.Title,
			StageTag:         s.StageTag,
			EstimatedMinutes: s.EstimatedMinutes,
			Position:         s.Position,
		})
	}
	return out
}

func blocksToDraftInputs(blocks []model.LessonBlock) []model.DraftBlockInput {
	out := make([]model.DraftBlockInput, 0, len(blocks))
	for _, b := range blocks {
		out = append(out, model.DraftBlockInput{
			ID:            b.ID,
			SectionID:     b.SectionID,
			BlockType:     b.BlockType,
			SchemaVersion: b.SchemaVersion,
			Position:      b.Position,
			Payload:       b.Payload,
		})
	}
	return out
}

func draftInputsToSections(sections []model.DraftSectionInput) []model.LessonSection {
	out := make([]model.LessonSection, 0, len(sections))
	for _, s := range sections {
		out = append(out, model.LessonSection{
			ID:               s.ID,
			ParentSectionID:  s.ParentSectionID,
			Title:            s.Title,
			StageTag:         s.StageTag,
			EstimatedMinutes: s.EstimatedMinutes,
			Position:         s.Position,
		})
	}
	return out
}

func draftInputsToBlocks(blocks []model.DraftBlockInput) []model.LessonBlock {
	out := make([]model.LessonBlock, 0, len(blocks))
	for _, b := range blocks {
		out = append(out, model.LessonBlock{
			ID:            b.ID,
			SectionID:     b.SectionID,
			BlockType:     b.BlockType,
			SchemaVersion: b.SchemaVersion,
			Position:      b.Position,
			Payload:       b.Payload,
		})
	}
	return out
}
