package model

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

type DensityMode string

const (
	DensityEarlyLearners DensityMode = "early_learners"
	DensityPrimary       DensityMode = "primary"
	DensityMiddle        DensityMode = "middle"
	DensityHighSchool    DensityMode = "high_school"
)

func (d DensityMode) Valid() bool {
	switch d {
	case DensityEarlyLearners, DensityPrimary, DensityMiddle, DensityHighSchool:
		return true
	default:
		return false
	}
}

type LessonStatus string

const (
	LessonStatusDraft     LessonStatus = "draft"
	LessonStatusPublished LessonStatus = "published"
	LessonStatusArchived  LessonStatus = "archived"
)

func (s LessonStatus) Valid() bool {
	switch s {
	case LessonStatusDraft, LessonStatusPublished, LessonStatusArchived:
		return true
	default:
		return false
	}
}

type StageTag string

const (
	StageIntroduction        StageTag = "introduction"
	StageExplanation         StageTag = "explanation"
	StageDemonstration       StageTag = "demonstration"
	StageGuidedPractice      StageTag = "guided_practice"
	StageIndependentPractice StageTag = "independent_practice"
	StageAssessment          StageTag = "assessment"
	StageConclusion          StageTag = "conclusion"
)

func (t StageTag) Valid() bool {
	switch t {
	case StageIntroduction,
		StageExplanation,
		StageDemonstration,
		StageGuidedPractice,
		StageIndependentPractice,
		StageAssessment,
		StageConclusion:
		return true
	default:
		return false
	}
}

type BlockType string

const (
	BlockTypeRichText           BlockType = "rich_text"
	BlockTypeResourceAttachment BlockType = "resource_attachment"
)

func (b BlockType) Valid() bool {
	switch b {
	case BlockTypeRichText, BlockTypeResourceAttachment:
		return true
	default:
		return false
	}
}

type CurriculumMapping struct {
	Framework string `json:"framework"`
	Code      string `json:"code"`
	Label     string `json:"label"`
}

type InstructionalMeta struct {
	LearningObjectives  []string            `json:"learning_objectives"`
	ExpectedOutcomes    []string            `json:"expected_outcomes"`
	Prerequisites       []string            `json:"prerequisites"`
	TeachingMethodology string              `json:"teaching_methodology"`
	AssessmentCriteria  []string            `json:"assessment_criteria"`
	TeacherPrepNotes    string              `json:"teacher_prep_notes"`
	CurriculumMappings  []CurriculumMapping `json:"curriculum_mappings"`
}

// Normalized guarantees non-nil slices for clean JSON serialization.
func (m InstructionalMeta) Normalized() InstructionalMeta {
	out := m
	if out.LearningObjectives == nil {
		out.LearningObjectives = []string{}
	}
	if out.ExpectedOutcomes == nil {
		out.ExpectedOutcomes = []string{}
	}
	if out.Prerequisites == nil {
		out.Prerequisites = []string{}
	}
	if out.AssessmentCriteria == nil {
		out.AssessmentCriteria = []string{}
	}
	if out.CurriculumMappings == nil {
		out.CurriculumMappings = []CurriculumMapping{}
	}
	return out
}

type Lesson struct {
	ID                           uuid.UUID         `json:"id"`
	TenantID                     uuid.UUID         `json:"tenant_id"`
	CreatedByUserID              uuid.UUID         `json:"created_by_user_id"`
	UpdatedByUserID              uuid.UUID         `json:"updated_by_user_id"`
	Title                        string            `json:"title"`
	Description                  string            `json:"description"`
	Subject                      string            `json:"subject"`
	GradeBand                    string            `json:"grade_band"`
	AgeRange                     string            `json:"age_range"`
	Topic                        string            `json:"topic"`
	Subtopics                    []string          `json:"subtopics"`
	EstimatedDurationMinutes     *int              `json:"estimated_duration_minutes,omitempty"`
	DensityMode                  DensityMode       `json:"density_mode"`
	InstructionalMeta            InstructionalMeta `json:"instructional_meta"`
	Status                       LessonStatus      `json:"status"`
	DraftRevision                int               `json:"draft_revision"`
	LatestPublishedVersionNumber int               `json:"latest_published_version_number"`
	CreatedAt                    time.Time         `json:"created_at"`
	UpdatedAt                    time.Time         `json:"updated_at"`
}

type LessonSection struct {
	ID               uuid.UUID  `json:"id"`
	TenantID         uuid.UUID  `json:"tenant_id"`
	LessonID         uuid.UUID  `json:"lesson_id"`
	ParentSectionID  *uuid.UUID `json:"parent_section_id,omitempty"`
	Title            string     `json:"title"`
	StageTag         *StageTag  `json:"stage_tag,omitempty"`
	EstimatedMinutes *int       `json:"estimated_minutes,omitempty"`
	Position         int        `json:"position"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

type LessonBlock struct {
	ID            uuid.UUID       `json:"id"`
	TenantID      uuid.UUID       `json:"tenant_id"`
	LessonID      uuid.UUID       `json:"lesson_id"`
	SectionID     uuid.UUID       `json:"section_id"`
	BlockType     BlockType       `json:"block_type"`
	SchemaVersion int             `json:"schema_version"`
	Position      int             `json:"position"`
	Payload       json.RawMessage `json:"payload"`
	CreatedAt     time.Time       `json:"created_at"`
	UpdatedAt     time.Time       `json:"updated_at"`
}

// ResourceAttachmentPayload is the validated TutorGrid-owned schema for resource_attachment blocks.
// File metadata (Filename, ContentType, SizeBytes) is hydrated server-side from public.resources.
type ResourceAttachmentPayload struct {
	ResourceID      uuid.UUID `json:"resource_id"`
	Caption         string    `json:"caption"`
	PresentationCue string    `json:"presentation_cue"`
	Filename        string    `json:"filename"`
	ContentType     string    `json:"content_type"`
	SizeBytes       int64     `json:"size_bytes"`
}

// ResourceRefInfo conveys live availability and scan status of an attached Backblaze B2 resource.
type ResourceRefInfo struct {
	ID                uuid.UUID         `json:"id"`
	Filename          string            `json:"filename"`
	ContentType       string            `json:"content_type"`
	SizeBytes         int64             `json:"size_bytes"`
	MalwareScanStatus MalwareScanStatus `json:"malware_scan_status"`
	Available         bool              `json:"available"`
}

type LessonListItem struct {
	Lesson  Lesson `json:"lesson"`
	CanEdit bool   `json:"can_edit"`
}

type LessonDocument struct {
	Lesson               Lesson                     `json:"lesson"`
	Sections             []LessonSection            `json:"sections"`
	Blocks               []LessonBlock              `json:"blocks"`
	ResourceAvailability map[string]ResourceRefInfo `json:"resource_availability"`
	CanEdit              bool                       `json:"can_edit"`
}

type CreateLessonInput struct {
	Title                    string            `json:"title"`
	Description              string            `json:"description"`
	Subject                  string            `json:"subject"`
	GradeBand                string            `json:"grade_band"`
	AgeRange                 string            `json:"age_range"`
	Topic                    string            `json:"topic"`
	Subtopics                []string          `json:"subtopics"`
	EstimatedDurationMinutes *int              `json:"estimated_duration_minutes"`
	DensityMode              DensityMode       `json:"density_mode"`
	InstructionalMeta        InstructionalMeta `json:"instructional_meta"`
}

type DraftSectionInput struct {
	ID               uuid.UUID  `json:"id"`
	ParentSectionID  *uuid.UUID `json:"parent_section_id"`
	Title            string     `json:"title"`
	StageTag         *StageTag  `json:"stage_tag"`
	EstimatedMinutes *int       `json:"estimated_minutes"`
	Position         int        `json:"position"`
}

type DraftBlockInput struct {
	ID            uuid.UUID       `json:"id"`
	SectionID     uuid.UUID       `json:"section_id"`
	BlockType     BlockType       `json:"block_type"`
	SchemaVersion int             `json:"schema_version"`
	Position      int             `json:"position"`
	Payload       json.RawMessage `json:"payload"`
}

type SaveLessonDraftInput struct {
	ExpectedDraftRevision    int                 `json:"expected_draft_revision"`
	Title                    string              `json:"title"`
	Description              string              `json:"description"`
	Subject                  string              `json:"subject"`
	GradeBand                string              `json:"grade_band"`
	AgeRange                 string              `json:"age_range"`
	Topic                    string              `json:"topic"`
	Subtopics                []string            `json:"subtopics"`
	EstimatedDurationMinutes *int                `json:"estimated_duration_minutes"`
	DensityMode              DensityMode         `json:"density_mode"`
	InstructionalMeta        InstructionalMeta   `json:"instructional_meta"`
	Sections                 []DraftSectionInput `json:"sections"`
	Blocks                   []DraftBlockInput   `json:"blocks"`
}

type ListLessonsFilter struct {
	Search    string
	Subject   string
	GradeBand string
	Status    string
	Limit     int
	Offset    int
}
