package model

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

type WhiteboardStatus string

const (
	WhiteboardStatusDraft     WhiteboardStatus = "draft"
	WhiteboardStatusPublished WhiteboardStatus = "published"
	WhiteboardStatusArchived  WhiteboardStatus = "archived"
)

func (s WhiteboardStatus) Valid() bool {
	switch s {
	case WhiteboardStatusDraft, WhiteboardStatusPublished, WhiteboardStatusArchived:
		return true
	default:
		return false
	}
}

type WhiteboardObjectType string

const (
	// Slice 5a core drawing & structured authoring types
	WhiteboardObjStroke    WhiteboardObjectType = "stroke"
	WhiteboardObjShape     WhiteboardObjectType = "shape"
	WhiteboardObjLineArrow WhiteboardObjectType = "line_arrow"
	WhiteboardObjText      WhiteboardObjectType = "text"

	// Schema-reserved typed educational primitives & integrations (Slices 5b–5c, ADR 0008)
	WhiteboardObjMathEquation    WhiteboardObjectType = "math_equation"
	WhiteboardObjNumberLine      WhiteboardObjectType = "number_line"
	WhiteboardObjCoordinatePlane WhiteboardObjectType = "coordinate_plane"
	WhiteboardObjGeometryTool    WhiteboardObjectType = "geometry_tool"
	WhiteboardObjDiagramNode     WhiteboardObjectType = "diagram_node"
	WhiteboardObjChart           WhiteboardObjectType = "chart"
	WhiteboardObjResourceObject  WhiteboardObjectType = "resource_object"
	WhiteboardObjActivityObject  WhiteboardObjectType = "activity_object"
	WhiteboardObjAssessmentRef   WhiteboardObjectType = "assessment_ref"
)

func (t WhiteboardObjectType) Valid() bool {
	switch t {
	case WhiteboardObjStroke,
		WhiteboardObjShape,
		WhiteboardObjLineArrow,
		WhiteboardObjText,
		WhiteboardObjMathEquation,
		WhiteboardObjNumberLine,
		WhiteboardObjCoordinatePlane,
		WhiteboardObjGeometryTool,
		WhiteboardObjDiagramNode,
		WhiteboardObjChart,
		WhiteboardObjResourceObject,
		WhiteboardObjActivityObject,
		WhiteboardObjAssessmentRef:
		return true
	default:
		return false
	}
}

type WhiteboardPageBackground struct {
	Theme    string  `json:"theme"`    // "dark_slate" | "light_paper" | "chalkboard"
	Grid     string  `json:"grid"`     // "none" | "dot" | "square" | "ruled" | "coordinate"
	GridSize float64 `json:"grid_size"`
	Template string  `json:"template"` // "blank" | "math_grid" | "dot_grid" | "ruled_lines" | "coordinate_plane" | "storyboard_4"
}

type WhiteboardGroup struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	ObjectIDs []string `json:"object_ids"`
	Locked    bool     `json:"locked"`
}

type WhiteboardObjectPermissions struct {
	LearnerCanMove   bool `json:"learner_can_move"`
	LearnerCanEdit   bool `json:"learner_can_edit"`
	LearnerCanDelete bool `json:"learner_can_delete"`
	TeacherOnly      bool `json:"teacher_only"`
}

// WhiteboardObject is a renderer-independent canonical educational whiteboard entity (ADR 0008).
type WhiteboardObject struct {
	ID          string                      `json:"id"`
	Type        WhiteboardObjectType        `json:"type"`
	OrderKey    string                      `json:"order_key"`
	X           float64                     `json:"x"`
	Y           float64                     `json:"y"`
	Width       float64                     `json:"width"`
	Height      float64                     `json:"height"`
	Rotation    float64                     `json:"rotation"`
	Opacity     float64                     `json:"opacity"`
	Locked      bool                        `json:"locked"`
	GroupID     *string                     `json:"group_id,omitempty"`
	StyleMode   string                      `json:"style_mode"` // "clean" | "sketch"
	Permissions WhiteboardObjectPermissions `json:"permissions"`
	FieldClocks map[string]string           `json:"field_clocks,omitempty"`
	Payload     json.RawMessage             `json:"payload"`
}

type WhiteboardPage struct {
	ID         string                   `json:"id"`
	Name       string                   `json:"name"`
	OrderKey   string                   `json:"order_key"`
	Width      float64                  `json:"width"`
	Height     float64                  `json:"height"`
	Background WhiteboardPageBackground `json:"background"`
	Groups     []WhiteboardGroup        `json:"groups"`
	Objects    []WhiteboardObject       `json:"objects"`
}

// WhiteboardDocument is TutorGrid's canonical multi-page board document persisted in JSONB.
type WhiteboardDocument struct {
	SchemaVersion int              `json:"schema_version"`
	Pages         []WhiteboardPage `json:"pages"`
}

func (d WhiteboardDocument) ObjectCount() int {
	total := 0
	for _, p := range d.Pages {
		total += len(p.Objects)
	}
	return total
}

// StrokePayload holds perfect-freehand stroke data relative to the object's (x, y) origin.
type StrokePayload struct {
	Tool       string      `json:"tool"` // "pen" | "highlighter"
	Color      string      `json:"color"`
	Size       float64     `json:"size"`
	Opacity    float64     `json:"opacity"`
	Smoothing  float64     `json:"smoothing"`
	Thinning   float64     `json:"thinning"`
	Streamline float64     `json:"streamline"`
	Points     [][]float64 `json:"points"` // [[x, y] or [x, y, pressure]]
}

// ShapePayload holds structured geometric & callout shapes (Clean or RoughJS Sketch style).
type ShapePayload struct {
	ShapeKind     string    `json:"shape_kind"` // "rectangle"|"rounded_rect"|"ellipse"|"triangle"|"diamond"|"star"|"speech_bubble"
	Fill          string    `json:"fill"`
	Stroke        string    `json:"stroke"`
	StrokeWidth   float64   `json:"stroke_width"`
	CornerRadius  float64   `json:"corner_radius"`
	Dash          []float64 `json:"dash,omitempty"`
	RoughSeed     int       `json:"rough_seed,omitempty"`
	Label         string    `json:"label,omitempty"`
	LabelColor    string    `json:"label_color,omitempty"`
	LabelFontSize float64   `json:"label_font_size,omitempty"`
}

// LineArrowPayload holds straight lines, arrows, and double arrows relative to object (x, y).
type LineArrowPayload struct {
	Kind        string    `json:"kind"` // "line" | "arrow" | "double_arrow"
	Points      []float64 `json:"points"`
	Stroke      string    `json:"stroke"`
	StrokeWidth float64   `json:"stroke_width"`
	Dash        []float64 `json:"dash,omitempty"`
	RoughSeed   int       `json:"rough_seed,omitempty"`
	Label       string    `json:"label,omitempty"`
}

// TextPayload holds structured typographic text boxes edited via the camera-synced DOM overlay.
type TextPayload struct {
	Text            string  `json:"text"`
	FontFamily      string  `json:"font_family"` // "Inter" | "Fredoka" | "JetBrains Mono"
	FontSize        float64 `json:"font_size"`
	FontWeight      string  `json:"font_weight"` // "normal" | "medium" | "semibold" | "bold"
	FontStyle       string  `json:"font_style"`  // "normal" | "italic"
	TextAlign       string  `json:"text_align"`  // "left" | "center" | "right"
	Color           string  `json:"color"`
	BackgroundColor string  `json:"background_color,omitempty"`
	Padding         float64 `json:"padding"`
}

// WhiteboardCommand is the canonical renderer-independent command envelope shared with Slice 5d.
type WhiteboardCommand struct {
	ID      string          `json:"id"`
	Type    string          `json:"type"`
	PageID  string          `json:"page_id,omitempty"`
	Payload json.RawMessage `json:"payload"`
}

type WhiteboardBoard struct {
	ID                           uuid.UUID        `json:"id"`
	TenantID                     uuid.UUID        `json:"tenant_id"`
	CreatedByUserID              uuid.UUID        `json:"created_by_user_id"`
	UpdatedByUserID              uuid.UUID        `json:"updated_by_user_id"`
	LessonID                     *uuid.UUID       `json:"lesson_id,omitempty"`
	Title                        string           `json:"title"`
	Description                  string           `json:"description"`
	Subject                      string           `json:"subject"`
	GradeBand                    string           `json:"grade_band"`
	DensityMode                  DensityMode      `json:"density_mode"`
	SchemaVersion                int              `json:"schema_version"`
	Status                       WhiteboardStatus `json:"status"`
	DraftRevision                int              `json:"draft_revision"`
	LatestPublishedVersionNumber int              `json:"latest_published_version_number"`
	LatestPublishedVersionID     *uuid.UUID       `json:"latest_published_version_id,omitempty"`
	PageCount                    int              `json:"page_count"`
	ObjectCount                  int              `json:"object_count"`
	CreatedAt                    time.Time        `json:"created_at"`
	UpdatedAt                    time.Time        `json:"updated_at"`
}

type WhiteboardListItem struct {
	Board   WhiteboardBoard `json:"board"`
	CanEdit bool            `json:"can_edit"`
}

type WhiteboardBoardDetail struct {
	Board    WhiteboardBoard    `json:"board"`
	Document WhiteboardDocument `json:"document"`
	CanEdit  bool               `json:"can_edit"`
}

// WhiteboardSnapshot is the complete frozen JSON document persisted inside public.whiteboard_versions.
type WhiteboardSnapshot struct {
	Title       string             `json:"title"`
	Description string             `json:"description"`
	Subject     string             `json:"subject"`
	GradeBand   string             `json:"grade_band"`
	DensityMode DensityMode        `json:"density_mode"`
	Document    WhiteboardDocument `json:"document"`
}

type WhiteboardVersionSummary struct {
	ID                    uuid.UUID `json:"id"`
	TenantID              uuid.UUID `json:"tenant_id"`
	BoardID               uuid.UUID `json:"board_id"`
	VersionNumber         int       `json:"version_number"`
	PublishedByUserID     uuid.UUID `json:"published_by_user_id"`
	ChangeSummary         string    `json:"change_summary"`
	SnapshotSchemaVersion int       `json:"snapshot_schema_version"`
	CreatedAt             time.Time `json:"created_at"`
}

type WhiteboardVersionDetail struct {
	Version  WhiteboardVersionSummary `json:"version"`
	Snapshot WhiteboardSnapshot       `json:"snapshot"`
}

type CreateWhiteboardInput struct {
	Title       string              `json:"title"`
	Description string              `json:"description"`
	Subject     string              `json:"subject"`
	GradeBand   string              `json:"grade_band"`
	DensityMode DensityMode         `json:"density_mode"`
	LessonID    *uuid.UUID          `json:"lesson_id,omitempty"`
	Template    string              `json:"template,omitempty"`
	Theme       string              `json:"theme,omitempty"`
	Document    *WhiteboardDocument `json:"document,omitempty"`
}

type SaveWhiteboardDraftInput struct {
	ExpectedDraftRevision int                `json:"expected_draft_revision"`
	Title                 string             `json:"title"`
	Description           string             `json:"description"`
	Subject               string             `json:"subject"`
	GradeBand             string             `json:"grade_band"`
	DensityMode           DensityMode        `json:"density_mode"`
	LessonID              *uuid.UUID         `json:"lesson_id,omitempty"`
	Document              WhiteboardDocument `json:"document"`
}

type PublishWhiteboardInput struct {
	ExpectedDraftRevision int    `json:"expected_draft_revision"`
	ChangeSummary         string `json:"change_summary"`
}

type RestoreWhiteboardVersionInput struct {
	ExpectedDraftRevision int `json:"expected_draft_revision"`
}

type ListWhiteboardsFilter struct {
	Search    string
	Subject   string
	GradeBand string
	Status    string
	LessonID  *uuid.UUID
	Limit     int
	Offset    int
}
