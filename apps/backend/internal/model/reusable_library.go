package model

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

type ReusableItemType string

const (
	ReusableItemLessonTemplate ReusableItemType = "lesson_template"
	ReusableItemSection        ReusableItemType = "section"
	ReusableItemBlock          ReusableItemType = "block"
)

func (t ReusableItemType) Valid() bool {
	switch t {
	case ReusableItemLessonTemplate, ReusableItemSection, ReusableItemBlock:
		return true
	default:
		return false
	}
}

type ReusableScope string

const (
	ReusableScopePersonal  ReusableScope = "personal"
	ReusableScopeWorkspace ReusableScope = "workspace"
)

func (s ReusableScope) Valid() bool {
	switch s {
	case ReusableScopePersonal, ReusableScopeWorkspace:
		return true
	default:
		return false
	}
}

// ReusableSectionPayload stores one root section, optional child subsections, and their blocks.
type ReusableSectionPayload struct {
	Sections []LessonSection `json:"sections"`
	Blocks   []LessonBlock   `json:"blocks"`
}

// ReusableBlockPayload stores a single reusable typed content block.
type ReusableBlockPayload struct {
	BlockType     BlockType       `json:"block_type"`
	SchemaVersion int             `json:"schema_version"`
	Payload       json.RawMessage `json:"payload"`
}

type ReusableLibraryItem struct {
	ID              uuid.UUID        `json:"id"`
	TenantID        uuid.UUID        `json:"tenant_id"`
	CreatedByUserID uuid.UUID        `json:"created_by_user_id"`
	ItemType        ReusableItemType `json:"item_type"`
	Scope           ReusableScope    `json:"scope"`
	Title           string           `json:"title"`
	Description     string           `json:"description"`
	Subject         string           `json:"subject"`
	GradeBand       string           `json:"grade_band"`
	Tags            []string         `json:"tags"`
	SchemaVersion   int              `json:"schema_version"`
	Payload         json.RawMessage  `json:"payload"`
	CreatedAt       time.Time        `json:"created_at"`
	UpdatedAt       time.Time        `json:"updated_at"`
}

type ReusableLibraryListItem struct {
	Item      ReusableLibraryItem `json:"item"`
	CanManage bool                `json:"can_manage"`
}

// CuratedStarterTemplate represents a built-in read-only TutorGrid instructional blueprint.
type CuratedStarterTemplate struct {
	Slug                     string         `json:"slug"`
	Title                    string         `json:"title"`
	Description              string         `json:"description"`
	Subject                  string         `json:"subject"`
	GradeBand                string         `json:"grade_band"`
	DensityMode              DensityMode    `json:"density_mode"`
	EstimatedDurationMinutes int            `json:"estimated_duration_minutes"`
	SectionCount             int            `json:"section_count"`
	Tags                     []string       `json:"tags"`
	Snapshot                 LessonSnapshot `json:"-"`
}

type CreateReusableItemInput struct {
	ItemType    ReusableItemType `json:"item_type"`
	Scope       ReusableScope    `json:"scope"`
	Title       string           `json:"title"`
	Description string           `json:"description"`
	Subject     string           `json:"subject"`
	GradeBand   string           `json:"grade_band"`
	Tags        []string         `json:"tags"`
	Payload     json.RawMessage  `json:"payload"`
}

type UpdateReusableItemInput struct {
	Scope       *ReusableScope `json:"scope"`
	Title       *string        `json:"title"`
	Description *string        `json:"description"`
	Subject     *string        `json:"subject"`
	GradeBand   *string        `json:"grade_band"`
	Tags        []string       `json:"tags"`
}

type ListReusableItemsFilter struct {
	ItemType string
	Scope    string
	Search   string
	Limit    int
	Offset   int
}

type CreateLessonFromTemplateInput struct {
	CuratedSlug    string     `json:"curated_slug"`
	ReusableItemID *uuid.UUID `json:"reusable_item_id"`
	Title          string     `json:"title"`
}
