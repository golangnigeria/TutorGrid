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

	// Slice 5b typed educational primitives & integrations (ADR 0008)
	WhiteboardObjMathEquation    WhiteboardObjectType = "math_equation"
	WhiteboardObjNumberLine      WhiteboardObjectType = "number_line"
	WhiteboardObjCoordinatePlane WhiteboardObjectType = "coordinate_plane"
	WhiteboardObjGeometryTool    WhiteboardObjectType = "geometry_tool"
	WhiteboardObjDiagramNode     WhiteboardObjectType = "diagram_node"
	WhiteboardObjChart           WhiteboardObjectType = "chart"
	WhiteboardObjEnglishTiles    WhiteboardObjectType = "english_tiles"
	WhiteboardObjSticker         WhiteboardObjectType = "sticker"

	// Slice 5c resource & activity references
	WhiteboardObjResourceObject WhiteboardObjectType = "resource_object"
	WhiteboardObjActivityObject WhiteboardObjectType = "activity_object"
	WhiteboardObjAssessmentRef  WhiteboardObjectType = "assessment_ref"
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
		WhiteboardObjEnglishTiles,
		WhiteboardObjSticker,
		WhiteboardObjResourceObject,
		WhiteboardObjActivityObject,
		WhiteboardObjAssessmentRef:
		return true
	default:
		return false
	}
}

type WhiteboardPageBackground struct {
	Theme      string  `json:"theme"`       // "dark_slate" | "light_paper" | "chalkboard"
	Grid       string  `json:"grid"`        // "none" | "dot" | "square" | "ruled" | "coordinate"
	GridSize   float64 `json:"grid_size"`
	Template   string  `json:"template"`    // "blank" | "math_grid" | "dot_grid" | "ruled_lines" | "coordinate_plane" | "storyboard_4"
	CanvasMode string  `json:"canvas_mode"` // "infinite" | "frame"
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
	CreatedBy   string                      `json:"created_by,omitempty"`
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
	ShapeKind      string    `json:"shape_kind"` // "rectangle"|"rounded_rect"|"ellipse"|"triangle"|"diamond"|"star"|"speech_bubble"
	Fill           string    `json:"fill"`
	Stroke         string    `json:"stroke"`
	StrokeWidth    float64   `json:"stroke_width"`
	CornerRadius   float64   `json:"corner_radius"`
	Dash           []float64 `json:"dash,omitempty"`
	RoughSeed      int       `json:"rough_seed,omitempty"`
	Label          string    `json:"label,omitempty"`
	LabelColor     string    `json:"label_color,omitempty"`
	LabelFontSize  float64   `json:"label_font_size,omitempty"`
	FontFamily     string    `json:"font_family,omitempty"`
	FontWeight     string    `json:"font_weight,omitempty"`
	FontStyle      string    `json:"font_style,omitempty"`
	TextDecoration string    `json:"text_decoration,omitempty"`
	TextAlign      string    `json:"text_align,omitempty"`
}

// LineArrowPayload holds straight, curved, or elbow lines/arrows & snap-bound diagram connectors.
type LineArrowPayload struct {
	Kind         string    `json:"kind"` // "line" | "arrow" | "double_arrow"
	Points       []float64 `json:"points"`
	Stroke       string    `json:"stroke"`
	StrokeWidth  float64   `json:"stroke_width"`
	Dash         []float64 `json:"dash,omitempty"`
	RoughSeed    int       `json:"rough_seed,omitempty"`
	Label        string    `json:"label,omitempty"`
	Routing      string    `json:"routing,omitempty"` // "straight" | "curved" | "elbow"
	FromObjectID string    `json:"from_object_id,omitempty"`
	ToObjectID   string    `json:"to_object_id,omitempty"`
	FromPort     string    `json:"from_port,omitempty"` // "auto" | "n" | "e" | "s" | "w"
	ToPort       string    `json:"to_port,omitempty"`   // "auto" | "n" | "e" | "s" | "w"
}

// TextPayload holds structured typographic text boxes edited via the camera-synced DOM overlay.
type TextPayload struct {
	Text            string  `json:"text"`
	FontFamily      string  `json:"font_family"`     // "Inter" | "Fredoka" | "JetBrains Mono"
	FontSize        float64 `json:"font_size"`
	FontWeight      string  `json:"font_weight"`     // "normal" | "medium" | "semibold" | "bold"
	FontStyle       string  `json:"font_style"`      // "normal" | "italic"
	TextDecoration  string  `json:"text_decoration"` // "none" | "underline"
	TextAlign       string  `json:"text_align"`      // "left" | "center" | "right"
	Color           string  `json:"color"`
	BackgroundColor string  `json:"background_color,omitempty"`
	Padding         float64 `json:"padding"`
}

// WhiteboardMathEquationPayload stores KaTeX equations rendered in the camera-synced DOM overlay (trust: false).
type WhiteboardMathEquationPayload struct {
	Latex           string  `json:"latex"`
	DisplayMode     string  `json:"display_mode"` // "block" | "inline"
	FontSize        float64 `json:"font_size"`
	FontWeight      string  `json:"font_weight,omitempty"`
	FontStyle       string  `json:"font_style,omitempty"`
	Color           string  `json:"color"`
	BackgroundColor string  `json:"background_color,omitempty"`
	Caption         string  `json:"caption,omitempty"`
}

type NumberLineMarker struct {
	ID    string  `json:"id"`
	Value float64 `json:"value"`
	Label string  `json:"label"`
	Color string  `json:"color"`
}

type NumberLineJump struct {
	ID    string  `json:"id"`
	From  float64 `json:"from"`
	To    float64 `json:"to"`
	Label string  `json:"label"`
	Color string  `json:"color"`
}

// NumberLinePayload stores interactive integer, fraction, or decimal number lines with markers & jumps.
type NumberLinePayload struct {
	Min         float64            `json:"min"`
	Max         float64            `json:"max"`
	Step        float64            `json:"step"`
	Mode        string             `json:"mode"` // "integers" | "fractions" | "decimals"
	Denominator int                `json:"denominator"`
	Color       string             `json:"color"`
	AccentColor string             `json:"accent_color"`
	FontFamily  string             `json:"font_family,omitempty"`
	FontWeight  string             `json:"font_weight,omitempty"`
	FontStyle   string             `json:"font_style,omitempty"`
	ShowLabels  bool               `json:"show_labels"`
	Markers     []NumberLineMarker `json:"markers"`
	Jumps       []NumberLineJump   `json:"jumps"`
}

type CoordinatePoint struct {
	ID    string  `json:"id"`
	X     float64 `json:"x"`
	Y     float64 `json:"y"`
	Label string  `json:"label"`
	Color string  `json:"color"`
}

type CoordinateFunction struct {
	ID         string `json:"id"`
	Expression string `json:"expression"`
	Label      string `json:"label"`
	Color      string `json:"color"`
	Visible    bool   `json:"visible"`
}

// CoordinatePlanePayload stores interactive graphing planes with plotted points & safe function curves.
type CoordinatePlanePayload struct {
	XMin       float64              `json:"x_min"`
	XMax       float64              `json:"x_max"`
	YMin       float64              `json:"y_min"`
	YMax       float64              `json:"y_max"`
	GridStep   float64              `json:"grid_step"`
	ShowGrid   bool                 `json:"show_grid"`
	ShowLabels bool                 `json:"show_labels"`
	AxisColor  string               `json:"axis_color"`
	GridColor  string               `json:"grid_color"`
	Points     []CoordinatePoint    `json:"points"`
	Functions  []CoordinateFunction `json:"functions"`
}

// GeometryToolPayload stores interactive geometry tools & manipulatives (ruler, protractor, polygon, fraction bar).
type GeometryToolPayload struct {
	ToolKind         string      `json:"tool_kind"` // "ruler" | "protractor" | "polygon" | "fraction_bar"
	Units            string      `json:"units"`     // "cm" | "in"
	LengthUnits      int         `json:"length_units"`
	AngleDeg         float64     `json:"angle_deg"`
	Vertices         [][]float64 `json:"vertices,omitempty"`
	ShowMeasurements bool        `json:"show_measurements"`
	Numerator        int         `json:"numerator"`
	Denominator      int         `json:"denominator"`
	AccentColor      string      `json:"accent_color"`
	StrokeColor      string      `json:"stroke_color"`
	FontFamily       string      `json:"font_family,omitempty"`
	FontWeight       string      `json:"font_weight,omitempty"`
	FontStyle        string      `json:"font_style,omitempty"`
	Label            string      `json:"label,omitempty"`
}

// DiagramNodePayload stores typed flowchart & mind-map nodes supporting snap-bound connectors.
type DiagramNodePayload struct {
	NodeKind       string  `json:"node_kind"` // "process" | "decision" | "start_end" | "mind_root" | "mind_branch" | "callout"
	Title          string  `json:"title"`
	Subtitle       string  `json:"subtitle,omitempty"`
	Fill           string  `json:"fill"`
	Stroke         string  `json:"stroke"`
	TextColor      string  `json:"text_color"`
	FontFamily     string  `json:"font_family,omitempty"`
	FontSize       float64 `json:"font_size,omitempty"`
	FontWeight     string  `json:"font_weight,omitempty"`
	FontStyle      string  `json:"font_style,omitempty"`
	TextDecoration string  `json:"text_decoration,omitempty"`
	TextAlign      string  `json:"text_align,omitempty"`
}

type ChartDataPoint struct {
	Label string  `json:"label"`
	Value float64 `json:"value"`
	Color string  `json:"color"`
}

// ChartPayload stores structured editable Bar, Line, and Pie educational charts.
type ChartPayload struct {
	ChartKind  string           `json:"chart_kind"` // "bar" | "line" | "pie"
	Title      string           `json:"title"`
	XLabel     string           `json:"x_label,omitempty"`
	YLabel     string           `json:"y_label,omitempty"`
	FontFamily string           `json:"font_family,omitempty"`
	FontWeight string           `json:"font_weight,omitempty"`
	FontStyle  string           `json:"font_style,omitempty"`
	TextColor  string           `json:"text_color,omitempty"`
	ShowValues bool             `json:"show_values"`
	ShowLegend bool             `json:"show_legend"`
	Data       []ChartDataPoint `json:"data"`
}

type EnglishWordTile struct {
	ID          string   `json:"id"`
	Text        string   `json:"text"`
	POS         string   `json:"pos"`
	Syllables   []string `json:"syllables"`
	Highlighted bool     `json:"highlighted"`
}

// EnglishTilesPayload stores compromise-analyzed grammar & syllable manipulative tiles with Web Speech read-aloud.
type EnglishTilesPayload struct {
	Sentence      string            `json:"sentence"`
	Mode          string            `json:"mode"` // "grammar" | "syllables" | "both"
	ShowPOSColors bool              `json:"show_pos_colors"`
	SpeechRate    float64           `json:"speech_rate"`
	FontFamily    string            `json:"font_family,omitempty"`
	FontWeight    string            `json:"font_weight,omitempty"`
	FontStyle     string            `json:"font_style,omitempty"`
	Tiles         []EnglishWordTile `json:"tiles"`
}

// StickerPayload stores curated MIT illustrated educational stickers.
type StickerPayload struct {
	StickerID   string `json:"sticker_id"`
	Label       string `json:"label,omitempty"`
	AccentColor string `json:"accent_color"`
	FontFamily  string `json:"font_family,omitempty"`
	FontWeight  string `json:"font_weight,omitempty"`
	FontStyle   string `json:"font_style,omitempty"`
	TextColor   string `json:"text_color,omitempty"`
	ShowLabel   bool   `json:"show_label"`
}

// ResourceObjectPayload represents a read-only attached Backblaze B2 reference resource card on a board (Rule 6).
type ResourceObjectPayload struct {
	ResourceID      uuid.UUID `json:"resource_id"`
	Filename        string    `json:"filename"`
	ContentType     string    `json:"content_type"`
	SizeBytes       int64     `json:"size_bytes"`
	Caption         string    `json:"caption,omitempty"`
	PresentationCue string    `json:"presentation_cue,omitempty"`
	AccentColor     string    `json:"accent_color,omitempty"`
}

// ActivityObjectPayload hosts a decoupled educational Activity Engine definition/version on a whiteboard page (Slice 5c).
type ActivityObjectPayload struct {
	ActivityID        uuid.UUID       `json:"activity_id"`
	ActivityVersionID *uuid.UUID      `json:"activity_version_id,omitempty"`
	ActivityType      ActivityType    `json:"activity_type"`
	Title             string          `json:"title"`
	Instructions      string          `json:"instructions,omitempty"`
	AccentColor       string          `json:"accent_color,omitempty"`
	ActiveRunID       *uuid.UUID      `json:"active_run_id,omitempty"`
	ConfigSnapshot    json.RawMessage `json:"config_snapshot,omitempty"`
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
	SourceLessonVersionID        *uuid.UUID       `json:"source_lesson_version_id,omitempty"`
	SourceLessonVersionNumber    *int             `json:"source_lesson_version_number,omitempty"`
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
	Board                WhiteboardBoard           `json:"board"`
	Document             WhiteboardDocument        `json:"document"`
	ResourceAvailability map[string]ResourceRefInfo `json:"resource_availability"`
	CanEdit              bool                      `json:"can_edit"`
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
	Version              WhiteboardVersionSummary   `json:"version"`
	Snapshot             WhiteboardSnapshot         `json:"snapshot"`
	ResourceAvailability map[string]ResourceRefInfo `json:"resource_availability"`
}

type CreateWhiteboardInput struct {
	Title                     string              `json:"title"`
	Description               string              `json:"description"`
	Subject                   string              `json:"subject"`
	GradeBand                 string              `json:"grade_band"`
	DensityMode               DensityMode         `json:"density_mode"`
	LessonID                  *uuid.UUID          `json:"lesson_id,omitempty"`
	SourceLessonVersionID     *uuid.UUID          `json:"source_lesson_version_id,omitempty"`
	SourceLessonVersionNumber *int                `json:"source_lesson_version_number,omitempty"`
	Template                  string              `json:"template,omitempty"`
	Theme                     string              `json:"theme,omitempty"`
	Document                  *WhiteboardDocument `json:"document,omitempty"`
}

type SaveWhiteboardDraftInput struct {
	ExpectedDraftRevision     int                `json:"expected_draft_revision"`
	Title                     string             `json:"title"`
	Description               string             `json:"description"`
	Subject                   string             `json:"subject"`
	GradeBand                 string             `json:"grade_band"`
	DensityMode               DensityMode        `json:"density_mode"`
	LessonID                  *uuid.UUID         `json:"lesson_id,omitempty"`
	SourceLessonVersionID     *uuid.UUID         `json:"source_lesson_version_id,omitempty"`
	SourceLessonVersionNumber *int               `json:"source_lesson_version_number,omitempty"`
	Document                  WhiteboardDocument `json:"document"`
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
