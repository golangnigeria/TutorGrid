package model

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
	"github.com/tutorgrid/tutorgrid/internal/media"
)

type WhiteboardSessionStatus string

const (
	WhiteboardSessionActive WhiteboardSessionStatus = "active"
	WhiteboardSessionPaused WhiteboardSessionStatus = "paused"
	WhiteboardSessionEnded  WhiteboardSessionStatus = "ended"
)

type WhiteboardSession struct {
	ID                  uuid.UUID               `json:"id"`
	TenantID            uuid.UUID               `json:"tenant_id"`
	SourceBoardID       *uuid.UUID              `json:"source_board_id,omitempty"`
	SourceVersionID     *uuid.UUID              `json:"source_version_id,omitempty"`
	SourceVersionNumber *int                    `json:"source_version_number,omitempty"`
	HostUserID          uuid.UUID               `json:"host_user_id"`
	Title               string                  `json:"title"`
	CollaborationMode   string                  `json:"collaboration_mode"`
	Status              WhiteboardSessionStatus `json:"status"`
	ActivePageID        string                  `json:"active_page_id"`
	FollowTeacher       bool                    `json:"follow_teacher"`
	MainWorkspaceID     *uuid.UUID              `json:"main_workspace_id,omitempty"`
	LiveKitRoomName     string                  `json:"livekit_room_name,omitempty"`
	CreatedAt           time.Time               `json:"created_at"`
	UpdatedAt           time.Time               `json:"updated_at"`
	EndedAt             *time.Time              `json:"ended_at,omitempty"`
}

type WhiteboardWorkspace struct {
	ID            uuid.UUID          `json:"id"`
	TenantID      uuid.UUID          `json:"tenant_id"`
	SessionID     uuid.UUID          `json:"session_id"`
	WorkspaceKind string             `json:"workspace_kind"` // "main" | "individual" | "group"
	OwnerUserID   *uuid.UUID         `json:"owner_user_id,omitempty"`
	GroupLabel    string             `json:"group_label"`
	MemberUserIDs []uuid.UUID        `json:"member_user_ids"`
	CurrentSeq    int64              `json:"current_seq"`
	SnapshotSeq   int64              `json:"snapshot_seq"`
	SchemaVersion int                `json:"schema_version"`
	Document      WhiteboardDocument `json:"document"`
	Locked        bool               `json:"locked"`
	CreatedAt     time.Time          `json:"created_at"`
	UpdatedAt     time.Time          `json:"updated_at"`
}

type WhiteboardOp struct {
	ID            uuid.UUID          `json:"id"`
	TenantID      uuid.UUID          `json:"tenant_id"`
	WorkspaceID   uuid.UUID          `json:"workspace_id"`
	Seq           int64              `json:"seq"`
	ActorUserID   uuid.UUID          `json:"actor_user_id"`
	ActorRole     string             `json:"actor_role"`
	CommandID     string             `json:"command_id"`
	CommandType   string             `json:"command_type"`
	PageID        string             `json:"page_id"`
	Command       WhiteboardCommand  `json:"command"`
	InverseCmd    *WhiteboardCommand `json:"inverse_command,omitempty"`
	HLCTS         string             `json:"hlc_ts"`
	RevertedBySeq *int64             `json:"reverted_by_seq,omitempty"`
	CreatedAt     time.Time          `json:"created_at"`
}

type WhiteboardCollabSnapshot struct {
	ID            uuid.UUID          `json:"id"`
	TenantID      uuid.UUID          `json:"tenant_id"`
	WorkspaceID   uuid.UUID          `json:"workspace_id"`
	SnapshotSeq   int64              `json:"snapshot_seq"`
	SchemaVersion int                `json:"schema_version"`
	Document      WhiteboardDocument `json:"document"`
	CreatedAt     time.Time          `json:"created_at"`
}

type LaunchWhiteboardSessionInput struct {
	VersionNumber     *int   `json:"version_number,omitempty"`
	Title             string `json:"title,omitempty"`
	CollaborationMode string `json:"collaboration_mode,omitempty"`
}

type UpdateSessionModeInput struct {
	CollaborationMode string  `json:"collaboration_mode"`
	ActivePageID      *string `json:"active_page_id,omitempty"`
	FollowTeacher     *bool   `json:"follow_teacher,omitempty"`
}

type CreateSessionWorkspaceInput struct {
	WorkspaceKind string      `json:"workspace_kind"` // "individual" | "group"
	OwnerUserID   *uuid.UUID  `json:"owner_user_id,omitempty"`
	GroupLabel    string      `json:"group_label,omitempty"`
	MemberUserIDs []uuid.UUID `json:"member_user_ids,omitempty"`
}

type SaveBackSessionWorkspaceInput struct {
	WorkspaceID uuid.UUID `json:"workspace_id"`
	Title       string    `json:"title,omitempty"`
}

type SubmitCollabCommandInput struct {
	CommandID string          `json:"command_id"`
	Type      string          `json:"type"`
	PageID    string          `json:"page_id,omitempty"`
	Payload   json.RawMessage `json:"payload"`
}

type CollabUndoInput struct {
	Scope string `json:"scope"` // "individual" | "global"
}

type CollabEphemeralInput struct {
	Kind      string          `json:"kind"` // "cursor" | "ink_preview" | "text_focus"
	PageID    string          `json:"page_id"`
	Payload   json.RawMessage `json:"payload"`
	Timestamp int64           `json:"ts,omitempty"`
}

type CollabSessionDetail struct {
	Session              WhiteboardSession        `json:"session"`
	Workspaces           []WhiteboardWorkspace    `json:"workspaces"`
	ResourceAvailability map[string]ResourceRefInfo `json:"resource_availability"`
	CanManage            bool                     `json:"can_manage"`
}

type CollabTokensResponse struct {
	WSURL             string                  `json:"ws_url"`
	ConnectionToken   string                  `json:"connection_token"`
	SessionChannel    string                  `json:"session_channel"`
	SessionToken      string                  `json:"session_token"`
	WorkspaceTokens   map[string]string       `json:"workspace_tokens"`
	WorkspaceChannels map[string]string       `json:"workspace_channels"`
	ExpiresInSeconds  int                     `json:"expires_in_seconds"`
	Media             *media.MediaTokenResult `json:"media,omitempty"`
}

type CollabCatchupResponse struct {
	Workspace  WhiteboardWorkspace       `json:"workspace"`
	Snapshot   *WhiteboardCollabSnapshot `json:"snapshot,omitempty"`
	TailOps    []WhiteboardOp            `json:"tail_ops"`
	CurrentSeq int64                     `json:"current_seq"`
}

type CollabCommandResult struct {
	Op           WhiteboardOp       `json:"op"`
	Deduplicated bool               `json:"deduplicated"`
	CurrentSeq   int64              `json:"current_seq"`
	Document     WhiteboardDocument `json:"document"`
}
