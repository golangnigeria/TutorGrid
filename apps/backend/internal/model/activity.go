package model

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

type ActivityType string

const (
	ActivityTypeQuickQuiz    ActivityType = "quick_quiz"
	ActivityTypeSortMatch    ActivityType = "sort_match"
	ActivityTypeFillBlank    ActivityType = "fill_blank"
	ActivityTypeMemoryMatch  ActivityType = "memory_match"
	ActivityTypeDiagramLabel ActivityType = "diagram_label"
)

func (t ActivityType) Valid() bool {
	switch t {
	case ActivityTypeQuickQuiz,
		ActivityTypeSortMatch,
		ActivityTypeFillBlank,
		ActivityTypeMemoryMatch,
		ActivityTypeDiagramLabel:
		return true
	default:
		return false
	}
}

type ActivityStatus string

const (
	ActivityStatusDraft     ActivityStatus = "draft"
	ActivityStatusPublished ActivityStatus = "published"
	ActivityStatusArchived  ActivityStatus = "archived"
)

func (s ActivityStatus) Valid() bool {
	return s == ActivityStatusDraft || s == ActivityStatusPublished || s == ActivityStatusArchived
}

type ActivityRunState string

const (
	ActivityRunReady     ActivityRunState = "ready"
	ActivityRunActive    ActivityRunState = "active"
	ActivityRunPaused    ActivityRunState = "paused"
	ActivityRunEnded     ActivityRunState = "ended"
	ActivityRunReviewing ActivityRunState = "reviewing"
)

func (s ActivityRunState) Valid() bool {
	switch s {
	case ActivityRunReady, ActivityRunActive, ActivityRunPaused, ActivityRunEnded, ActivityRunReviewing:
		return true
	default:
		return false
	}
}

type ActivityInteractionMode string

const (
	InteractionTeacherOnly      ActivityInteractionMode = "teacher_only"
	InteractionSelectedLearners ActivityInteractionMode = "selected_learners"
	InteractionAllLearners      ActivityInteractionMode = "all_learners"
)

func (m ActivityInteractionMode) Valid() bool {
	return m == InteractionTeacherOnly || m == InteractionSelectedLearners || m == InteractionAllLearners
}

type ActivityHostType string

const (
	ActivityHostWhiteboard ActivityHostType = "whiteboard"
	ActivityHostStandalone ActivityHostType = "standalone"
)

func (h ActivityHostType) Valid() bool {
	return h == ActivityHostWhiteboard || h == ActivityHostStandalone
}

type ActivityGameplayMode string

const (
	GameplayClassicFocus  ActivityGameplayMode = "classic_focus"
	GameplayLiveArena     ActivityGameplayMode = "live_arena"
	GameplayMasterySummit ActivityGameplayMode = "mastery_summit"
)

func (g ActivityGameplayMode) Valid() bool {
	return g == GameplayClassicFocus || g == GameplayLiveArena || g == GameplayMasterySummit
}

type ActivityPacingMode string

const (
	PacingSelfPaced    ActivityPacingMode = "self_paced"
	PacingTeacherPaced ActivityPacingMode = "teacher_paced"
)

func (p ActivityPacingMode) Valid() bool {
	return p == PacingSelfPaced || p == PacingTeacherPaced
}

type ActivityPowerUpType string

const (
	PowerUpFiftyFifty   ActivityPowerUpType = "fifty_fifty"
	PowerUpDoublePoints ActivityPowerUpType = "double_points"
	PowerUpStreakShield ActivityPowerUpType = "streak_shield"
	PowerUpTimeFreeze   ActivityPowerUpType = "time_freeze"
)

func (p ActivityPowerUpType) Valid() bool {
	switch p {
	case PowerUpFiftyFifty, PowerUpDoublePoints, PowerUpStreakShield, PowerUpTimeFreeze:
		return true
	default:
		return false
	}
}

// --- Declarative Starter Activity Configurations (Zero Arbitrary Code Execution) ---

type QuizOption struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

type QuizQuestion struct {
	ID              string       `json:"id"`
	Prompt          string       `json:"prompt"`
	Options         []QuizOption `json:"options"`
	CorrectOptionID string       `json:"correct_option_id,omitempty"`
	Explanation     string       `json:"explanation,omitempty"`
	Points          int          `json:"points"`
}

type QuickQuizConfig struct {
	Instructions          string         `json:"instructions"`
	AllowRetry            bool           `json:"allow_retry"`
	ShowImmediateFeedback bool           `json:"show_immediate_feedback"`
	TimeLimitSeconds      int            `json:"time_limit_seconds,omitempty"`
	Questions             []QuizQuestion `json:"questions"`
}

type SortMatchCategory struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Color string `json:"color"`
}

type SortMatchItem struct {
	ID               string `json:"id"`
	Label            string `json:"label"`
	TargetCategoryID string `json:"target_category_id,omitempty"`
	Hint             string `json:"hint,omitempty"`
}

type SortMatchConfig struct {
	Instructions  string              `json:"instructions"`
	Mode          string              `json:"mode"` // "categorize" | "match_pairs"
	AllowRetry    bool                `json:"allow_retry"`
	PointsPerItem int                 `json:"points_per_item"`
	Categories    []SortMatchCategory `json:"categories"`
	Items         []SortMatchItem     `json:"items"`
}

type FillBlankSlot struct {
	ID               string   `json:"id"`
	AcceptedAnswers  []string `json:"accepted_answers,omitempty"`
	CaseSensitive    bool     `json:"case_sensitive"`
	NumericTolerance *float64 `json:"numeric_tolerance,omitempty"`
	Hint             string   `json:"hint,omitempty"`
	Explanation      string   `json:"explanation,omitempty"`
}

type FillBlankConfig struct {
	Instructions        string          `json:"instructions"`
	Passage             string          `json:"passage"` // Uses {{blank_id}} placeholders
	UseWordBank         bool            `json:"use_word_bank"`
	WordBankChoices     []string        `json:"word_bank_choices,omitempty"` // Populated on redaction/word-bank mode
	WordBankDistractors []string        `json:"word_bank_distractors,omitempty"`
	AllowRetry          bool            `json:"allow_retry"`
	PointsPerBlank      int             `json:"points_per_blank"`
	Blanks              []FillBlankSlot `json:"blanks"`
}

type MemoryMatchPair struct {
	ID    string `json:"id"`
	CardA string `json:"card_a"`
	CardB string `json:"card_b"`
	Hint  string `json:"hint,omitempty"`
}

// MemoryMatchRedactedCard is sent to learners while active so card pairs cannot be inferred from config order.
type MemoryMatchRedactedCard struct {
	CardID string `json:"card_id"`
	Label  string `json:"label"`
	Side   string `json:"side"` // "a" | "b"
}

type MemoryMatchConfig struct {
	Instructions  string                    `json:"instructions"`
	AllowRetry    bool                      `json:"allow_retry"`
	PointsPerPair int                       `json:"points_per_pair"`
	ShowHints     bool                      `json:"show_hints"`
	Pairs         []MemoryMatchPair         `json:"pairs,omitempty"`
	Cards         []MemoryMatchRedactedCard `json:"cards,omitempty"`
}

type DiagramLabelPin struct {
	ID           string  `json:"id"`
	XPercent     float64 `json:"x_percent"`
	YPercent     float64 `json:"y_percent"`
	CorrectLabel string  `json:"correct_label,omitempty"`
	Hint         string  `json:"hint,omitempty"`
}

type DiagramLabelConfig struct {
	Instructions         string            `json:"instructions"`
	AllowRetry           bool              `json:"allow_retry"`
	PointsPerPin         int               `json:"points_per_pin"`
	DiagramPreset        string            `json:"diagram_preset"` // "plant_cell" | "water_cycle" | "human_heart" | "coordinate_quadrants" | "solar_system" | "custom_image"
	BackgroundResourceID *uuid.UUID        `json:"background_resource_id,omitempty"`
	LabelBank            []string          `json:"label_bank,omitempty"`
	DistractorLabels     []string          `json:"distractor_labels,omitempty"`
	Pins                 []DiagramLabelPin `json:"pins"`
}

// --- Core Activity Entities ---

type Activity struct {
	ID                           uuid.UUID       `json:"id"`
	TenantID                     uuid.UUID       `json:"tenant_id"`
	CreatedByUserID              uuid.UUID       `json:"created_by_user_id"`
	UpdatedByUserID              uuid.UUID       `json:"updated_by_user_id"`
	Title                        string          `json:"title"`
	Description                  string          `json:"description"`
	ActivityType                 ActivityType    `json:"activity_type"`
	Subject                      string          `json:"subject"`
	GradeBand                    string          `json:"grade_band"`
	DensityMode                  DensityMode     `json:"density_mode"`
	SchemaVersion                int             `json:"schema_version"`
	Status                       ActivityStatus  `json:"status"`
	DraftRevision                int             `json:"draft_revision"`
	LatestPublishedVersionNumber int             `json:"latest_published_version_number"`
	LatestPublishedVersionID     *uuid.UUID      `json:"latest_published_version_id,omitempty"`
	Config                       json.RawMessage `json:"config"`
	CreatedAt                    time.Time       `json:"created_at"`
	UpdatedAt                    time.Time       `json:"updated_at"`
}

type ActivityDetail struct {
	Activity Activity `json:"activity"`
	CanEdit  bool     `json:"can_edit"`
}

type ActivitySnapshot struct {
	Title         string          `json:"title"`
	Description   string          `json:"description"`
	ActivityType  ActivityType    `json:"activity_type"`
	Subject       string          `json:"subject"`
	GradeBand     string          `json:"grade_band"`
	DensityMode   DensityMode     `json:"density_mode"`
	SchemaVersion int             `json:"schema_version"`
	Config        json.RawMessage `json:"config"`
}

type ActivityVersionSummary struct {
	ID              uuid.UUID `json:"id"`
	TenantID        uuid.UUID `json:"tenant_id"`
	ActivityID      uuid.UUID `json:"activity_id"`
	VersionNumber   int       `json:"version_number"`
	PublishedByUser uuid.UUID `json:"published_by_user_id"`
	ChangeSummary   string    `json:"change_summary"`
	SchemaVersion   int       `json:"snapshot_schema_version"`
	CreatedAt       time.Time `json:"created_at"`
}

type ActivityVersionDetail struct {
	Version  ActivityVersionSummary `json:"version"`
	Snapshot ActivitySnapshot       `json:"snapshot"`
}

type ActivityRun struct {
	ID                    uuid.UUID               `json:"id"`
	TenantID              uuid.UUID               `json:"tenant_id"`
	ActivityID            uuid.UUID               `json:"activity_id"`
	ActivityVersionID     *uuid.UUID              `json:"activity_version_id,omitempty"`
	LaunchedByUserID      uuid.UUID               `json:"launched_by_user_id"`
	HostType              ActivityHostType        `json:"host_type"`
	HostID                *uuid.UUID              `json:"host_id,omitempty"`
	HostObjectID          *uuid.UUID              `json:"host_object_id,omitempty"`
	ActivityType          ActivityType            `json:"activity_type"`
	Title                 string                  `json:"title"`
	DensityMode           DensityMode             `json:"density_mode"`
	State                 ActivityRunState        `json:"state"`
	InteractionMode       ActivityInteractionMode `json:"interaction_mode"`
	AllowedParticipantIDs []uuid.UUID             `json:"allowed_participant_ids"`
	GameplayMode          ActivityGameplayMode    `json:"gameplay_mode"`
	PacingMode            ActivityPacingMode      `json:"pacing_mode"`
	MasteryGoalPercent    int                     `json:"mastery_goal_percent"`
	PowerUpsEnabled       bool                    `json:"powerups_enabled"`
	ShowLeaderboard       bool                    `json:"show_leaderboard"`
	TimeLimitSeconds      int                     `json:"time_limit_seconds"`
	CurrentStepIndex      int                     `json:"current_step_index"`
	JoinCode              string                  `json:"join_code,omitempty"`
	ConfigSnapshot        json.RawMessage         `json:"config_snapshot"`
	StartedAt             *time.Time              `json:"started_at,omitempty"`
	PausedAt              *time.Time              `json:"paused_at,omitempty"`
	EndedAt               *time.Time              `json:"ended_at,omitempty"`
	CreatedAt             time.Time               `json:"created_at"`
	UpdatedAt             time.Time               `json:"updated_at"`
}

type ActivityParticipantPowerUp struct {
	Type     ActivityPowerUpType `json:"type"`
	Quantity int                 `json:"quantity"`
}

type ActivityRunParticipant struct {
	ID               uuid.UUID                    `json:"id"`
	TenantID         uuid.UUID                    `json:"tenant_id"`
	RunID            uuid.UUID                    `json:"run_id"`
	UserID           uuid.UUID                    `json:"user_id"`
	DisplayName      string                       `json:"display_name"`
	GamePoints       int                          `json:"game_points"`
	RawScore         int                          `json:"raw_score"`
	MaxRawScore      int                          `json:"max_raw_score"`
	AccuracyPercent  int                          `json:"accuracy_percent"`
	CurrentStreak    int                          `json:"current_streak"`
	BestStreak       int                          `json:"best_streak"`
	SummitTier       int                          `json:"summit_tier"` // 0..100 elevation on Mastery Summit
	CompletedStepIDs []string                     `json:"completed_step_ids"`
	StepOutcomes     map[string]bool              `json:"step_outcomes"`
	RedemptionQueue  []string                     `json:"redemption_queue"`
	PowerUps         []ActivityParticipantPowerUp `json:"powerups"`
	ActivePowerUp    string                       `json:"active_powerup"`
	FinishedAt       *time.Time                   `json:"finished_at,omitempty"`
	CreatedAt        time.Time                    `json:"created_at"`
	UpdatedAt        time.Time                    `json:"updated_at"`
}

type ActivityItemHeatmap struct {
	StepID       string `json:"step_id"`
	Label        string `json:"label"`
	Attempts     int    `json:"attempts"`
	CorrectCount int    `json:"correct_count"`
	AccuracyPct  int    `json:"accuracy_percent"`
}

type ActivityResponseRecord struct {
	ID                uuid.UUID       `json:"id"`
	TenantID          uuid.UUID       `json:"tenant_id"`
	RunID             uuid.UUID       `json:"run_id"`
	ParticipantUserID uuid.UUID       `json:"participant_user_id"`
	ParticipantName   string          `json:"participant_name,omitempty"`
	IdempotencyKey    string          `json:"idempotency_key"`
	AttemptNumber     int             `json:"attempt_number"`
	Response          json.RawMessage `json:"response"`
	Score             int             `json:"score"`
	MaxScore          int             `json:"max_score"`
	IsCorrect         bool            `json:"is_correct"`
	DurationMS        int             `json:"duration_ms"`
	SubmittedAt       time.Time       `json:"submitted_at"`
}

type ActivityRunDetail struct {
	Run           ActivityRun              `json:"run"`
	CanManage     bool                     `json:"can_manage"`
	CanSubmit     bool                     `json:"can_submit"`
	MyResponses   []ActivityResponseRecord `json:"my_responses"`
	MyParticipant *ActivityRunParticipant  `json:"my_participant,omitempty"`
	Participants  []ActivityRunParticipant `json:"participants,omitempty"`
	Heatmap       []ActivityItemHeatmap    `json:"heatmap,omitempty"`
	ResponseCount int                      `json:"response_count"`
	TotalSteps    int                      `json:"total_steps"`
}

type ActivityRunTokensResponse struct {
	WSURL            string `json:"ws_url"`
	ConnectionToken  string `json:"connection_token"`
	RunChannel       string `json:"run_channel"`
	RunToken         string `json:"run_token"`
	ExpiresInSeconds int    `json:"expires_in_seconds"`
}

// --- Inputs & Step Results ---

type CreateActivityInput struct {
	Title        string          `json:"title"`
	Description  string          `json:"description"`
	ActivityType ActivityType    `json:"activity_type"`
	Subject      string          `json:"subject"`
	GradeBand    string          `json:"grade_band"`
	DensityMode  DensityMode     `json:"density_mode"`
	Config       json.RawMessage `json:"config"`
}

type SaveActivityDraftInput struct {
	ExpectedDraftRevision int             `json:"expected_draft_revision"`
	Title                 string          `json:"title"`
	Description           string          `json:"description"`
	Subject               string          `json:"subject"`
	GradeBand             string          `json:"grade_band"`
	DensityMode           DensityMode     `json:"density_mode"`
	Config                json.RawMessage `json:"config"`
}

type PublishActivityInput struct {
	ExpectedDraftRevision int    `json:"expected_draft_revision"`
	ChangeSummary         string `json:"change_summary"`
}

type RestoreActivityVersionInput struct {
	ExpectedDraftRevision int `json:"expected_draft_revision"`
}

type ListActivitiesFilter struct {
	Search       string
	ActivityType string
	Status       string
	Limit        int
	Offset       int
}

type LaunchActivityRunInput struct {
	ActivityID            uuid.UUID               `json:"activity_id"`
	ActivityVersionID     *uuid.UUID              `json:"activity_version_id,omitempty"`
	HostType              ActivityHostType        `json:"host_type"`
	HostID                *uuid.UUID              `json:"host_id,omitempty"`
	HostObjectID          *uuid.UUID              `json:"host_object_id,omitempty"`
	InteractionMode       ActivityInteractionMode `json:"interaction_mode"`
	AllowedParticipantIDs []uuid.UUID             `json:"allowed_participant_ids"`
	GameplayMode          ActivityGameplayMode    `json:"gameplay_mode"`
	PacingMode            ActivityPacingMode      `json:"pacing_mode"`
	MasteryGoalPercent    int                     `json:"mastery_goal_percent"`
	PowerUpsEnabled       bool                    `json:"powerups_enabled"`
	ShowLeaderboard       bool                    `json:"show_leaderboard"`
	TimeLimitSeconds      int                     `json:"time_limit_seconds"`
	StartImmediately      bool                    `json:"start_immediately"`
}

type TransitionRunStateInput struct {
	TargetState ActivityRunState `json:"state"`
}

type UpdateRunPermissionsInput struct {
	InteractionMode       ActivityInteractionMode `json:"interaction_mode"`
	AllowedParticipantIDs []uuid.UUID             `json:"allowed_participant_ids"`
}

type AdvanceRunStepInput struct {
	StepIndex *int `json:"step_index,omitempty"`
}

type SubmitActivityResponseInput struct {
	IdempotencyKey string          `json:"idempotency_key"`
	DurationMS     int             `json:"duration_ms"`
	Response       json.RawMessage `json:"response"`
}

type SubmitActivityStepInput struct {
	IdempotencyKey string          `json:"idempotency_key"`
	StepID         string          `json:"step_id"`
	IsRedemption   bool            `json:"is_redemption"`
	DurationMS     int             `json:"duration_ms"`
	Answer         json.RawMessage `json:"answer"`
}

type SubmitActivityStepResult struct {
	StepID           string                 `json:"step_id"`
	IsCorrect        bool                   `json:"is_correct"`
	PointsEarned     int                    `json:"points_earned"`
	RawPointsEarned  int                    `json:"raw_points_earned"`
	MaxStepPoints    int                    `json:"max_step_points"`
	ShieldAbsorbed   bool                   `json:"shield_absorbed"`
	EarnedPowerUp    string                 `json:"earned_powerup,omitempty"`
	CorrectAnswer    string                 `json:"correct_answer,omitempty"`
	Explanation      string                 `json:"explanation,omitempty"`
	Deduplicated     bool                   `json:"deduplicated"`
	Participant      ActivityRunParticipant `json:"participant"`
}

type ActivatePowerUpInput struct {
	PowerUp ActivityPowerUpType `json:"powerup"`
	StepID  string              `json:"step_id,omitempty"`
}

type ActivatePowerUpResult struct {
	PowerUp              ActivityPowerUpType    `json:"powerup"`
	EliminatedOptionIDs  []string               `json:"eliminated_option_ids,omitempty"`
	TimeBonusSeconds     int                    `json:"time_bonus_seconds,omitempty"`
	Participant          ActivityRunParticipant `json:"participant"`
}

type QuickQuizResponsePayload struct {
	Answers map[string]string `json:"answers"`
}

type SortMatchResponsePayload struct {
	Placements map[string]string `json:"placements"`
}

type FillBlankResponsePayload struct {
	Answers map[string]string `json:"answers"`
}

type MemoryMatchResponsePayload struct {
	MatchedPairs [][2]string `json:"matched_pairs"` // [cardA_id, cardB_id]
	Moves        int         `json:"moves"`
}

type DiagramLabelResponsePayload struct {
	Labels map[string]string `json:"labels"` // pin_id -> chosen label
}
