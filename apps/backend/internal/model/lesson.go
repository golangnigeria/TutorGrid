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
	BlockTypeMathEquation       BlockType = "math_equation"
	BlockTypeCodeSnippet        BlockType = "code_snippet"
	BlockTypeTable              BlockType = "table"
	BlockTypeWorkedExample      BlockType = "worked_example"
	BlockTypeTeacherNote        BlockType = "teacher_note"
	BlockTypeWhiteboardRef      BlockType = "whiteboard_ref"
	BlockTypeActivityRef        BlockType = "activity_ref"
)

func (b BlockType) Valid() bool {
	switch b {
	case BlockTypeRichText,
		BlockTypeResourceAttachment,
		BlockTypeMathEquation,
		BlockTypeCodeSnippet,
		BlockTypeTable,
		BlockTypeWorkedExample,
		BlockTypeTeacherNote,
		BlockTypeWhiteboardRef,
		BlockTypeActivityRef:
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
	LatestPublishedVersionID     *uuid.UUID        `json:"latest_published_version_id,omitempty"`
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

// MathEquationPayload stores LaTeX rendered via KaTeX (OD-06 confirmed, trust: false).
type MathEquationPayload struct {
	Latex       string `json:"latex"`
	DisplayMode string `json:"display_mode"` // "block" | "inline"
	Caption     string `json:"caption"`
}

// CodeSnippetPayload stores syntax-highlighted STEM/CS code blocks.
type CodeSnippetPayload struct {
	Language        string `json:"language"`
	Code            string `json:"code"`
	Filename        string `json:"filename"`
	ShowLineNumbers bool   `json:"show_line_numbers"`
}

// TablePayload stores bounded structured tabular data.
type TablePayload struct {
	Headers []string   `json:"headers"`
	Rows    [][]string `json:"rows"`
	Caption string     `json:"caption"`
}

// WorkedExampleStep represents one instructional step inside a WorkedExamplePayload.
type WorkedExampleStep struct {
	Label       string `json:"label"`
	Explanation string `json:"explanation"`
	Latex       string `json:"latex"`
}

// WorkedExamplePayload stores structured step-by-step instructional worked examples.
type WorkedExamplePayload struct {
	Prompt      string              `json:"prompt"`
	Steps       []WorkedExampleStep `json:"steps"`
	FinalAnswer string              `json:"final_answer"`
}

// TeacherNotePayload stores teacher-only private notes (stripped from learner views).
type TeacherNotePayload struct {
	NoteType string          `json:"note_type"` // "prep" | "pacing" | "differentiation" | "answer_key"
	Body     json.RawMessage `json:"body"`      // Tiptap ProseMirror JSON
}

// WhiteboardRefPayload links a prepared educational Whiteboard document into a Lesson Studio section.
type WhiteboardRefPayload struct {
	BoardID         uuid.UUID `json:"board_id"`
	Title           string    `json:"title"`
	PageCount       int       `json:"page_count"`
	Caption         string    `json:"caption"`
	PresentationCue string    `json:"presentation_cue"`
}

// ActivityRefPayload links a prepared declarative Educational Activity into a Lesson Studio section.
type ActivityRefPayload struct {
	ActivityID          uuid.UUID            `json:"activity_id"`
	ActivityVersionID   *uuid.UUID           `json:"activity_version_id,omitempty"`
	ActivityType        ActivityType         `json:"activity_type"`
	Title               string               `json:"title"`
	DefaultGameplayMode ActivityGameplayMode `json:"default_gameplay_mode,omitempty"`
	Caption             string               `json:"caption,omitempty"`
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

// LessonSnapshot is the complete frozen JSON document persisted inside public.lesson_versions.
type LessonSnapshot struct {
	Title                    string            `json:"title"`
	Description              string            `json:"description"`
	Subject                  string            `json:"subject"`
	GradeBand                string            `json:"grade_band"`
	AgeRange                 string            `json:"age_range"`
	Topic                    string            `json:"topic"`
	Subtopics                []string          `json:"subtopics"`
	EstimatedDurationMinutes *int              `json:"estimated_duration_minutes,omitempty"`
	DensityMode              DensityMode       `json:"density_mode"`
	InstructionalMeta        InstructionalMeta `json:"instructional_meta"`
	Sections                 []LessonSection   `json:"sections"`
	Blocks                   []LessonBlock     `json:"blocks"`
}

type LessonVersionSummary struct {
	ID                    uuid.UUID `json:"id"`
	TenantID              uuid.UUID `json:"tenant_id"`
	LessonID              uuid.UUID `json:"lesson_id"`
	VersionNumber         int       `json:"version_number"`
	PublishedByUserID     uuid.UUID `json:"published_by_user_id"`
	ChangeSummary         string    `json:"change_summary"`
	SnapshotSchemaVersion int       `json:"snapshot_schema_version"`
	CreatedAt             time.Time `json:"created_at"`
}

type LessonVersionDetail struct {
	Version              LessonVersionSummary       `json:"version"`
	Snapshot             LessonSnapshot             `json:"snapshot"`
	ResourceAvailability map[string]ResourceRefInfo `json:"resource_availability"`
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

type PublishLessonInput struct {
	ExpectedDraftRevision int    `json:"expected_draft_revision"`
	ChangeSummary         string `json:"change_summary"`
}

type RestoreLessonVersionInput struct {
	ExpectedDraftRevision int `json:"expected_draft_revision"`
}

type ListLessonsFilter struct {
	Search    string
	Subject   string
	GradeBand string
	Status    string
	Limit     int
	Offset    int
}
