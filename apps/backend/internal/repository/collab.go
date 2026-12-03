package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tutorgrid/tutorgrid/internal/database"
	"github.com/tutorgrid/tutorgrid/internal/model"
)

var (
	ErrCollabSessionNotFound   = errors.New("collaboration session not found")
	ErrCollabWorkspaceNotFound = errors.New("collaboration workspace not found")
	ErrCollabNothingToUndo     = errors.New("no eligible operation to undo")
)

type CollabRepository struct {
	pool *pgxpool.Pool
}

func NewCollabRepository(pool *pgxpool.Pool) *CollabRepository {
	return &CollabRepository{pool: pool}
}

func (r *CollabRepository) CreateSessionWithMainWorkspace(
	ctx context.Context,
	tenantID uuid.UUID,
	session model.WhiteboardSession,
	mainWS model.WhiteboardWorkspace,
) (model.WhiteboardSession, model.WhiteboardWorkspace, error) {
	docBytes, err := json.Marshal(mainWS.Document)
	if err != nil {
		return model.WhiteboardSession{}, model.WhiteboardWorkspace{}, err
	}

	var outSession model.WhiteboardSession
	var outWS model.WhiteboardWorkspace

	err = database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		sessionRow := tx.QueryRow(ctx, `
			INSERT INTO public.whiteboard_sessions (
				id, tenant_id, source_board_id, source_version_id, source_version_number,
				host_user_id, title, collaboration_mode, status, active_page_id, follow_teacher, main_workspace_id, livekit_room_name
			)
			VALUES (
				@id, @tenant_id, @source_board_id, @source_version_id, @source_version_number,
				@host_user_id, @title, @collaboration_mode, @status, @active_page_id, @follow_teacher, @main_workspace_id, NULLIF(@livekit_room_name, '')
			)
			RETURNING id, tenant_id, source_board_id, source_version_id, source_version_number,
				host_user_id, title, collaboration_mode, status, active_page_id, follow_teacher, main_workspace_id,
				COALESCE(livekit_room_name, ''), created_at, updated_at, ended_at
		`, pgx.StrictNamedArgs{
			"id":                    session.ID,
			"tenant_id":             tenantID,
			"source_board_id":       session.SourceBoardID,
			"source_version_id":     session.SourceVersionID,
			"source_version_number": session.SourceVersionNumber,
			"host_user_id":          session.HostUserID,
			"title":                 session.Title,
			"collaboration_mode":    session.CollaborationMode,
			"status":                string(session.Status),
			"active_page_id":        session.ActivePageID,
			"follow_teacher":        session.FollowTeacher,
			"main_workspace_id":     mainWS.ID,
			"livekit_room_name":     session.LiveKitRoomName,
		})

		if err := sessionRow.Scan(
			&outSession.ID,
			&outSession.TenantID,
			&outSession.SourceBoardID,
			&outSession.SourceVersionID,
			&outSession.SourceVersionNumber,
			&outSession.HostUserID,
			&outSession.Title,
			&outSession.CollaborationMode,
			&outSession.Status,
			&outSession.ActivePageID,
			&outSession.FollowTeacher,
			&outSession.MainWorkspaceID,
			&outSession.LiveKitRoomName,
			&outSession.CreatedAt,
			&outSession.UpdatedAt,
			&outSession.EndedAt,
		); err != nil {
			return err
		}

		var rawDoc []byte
		wsRow := tx.QueryRow(ctx, `
			INSERT INTO public.whiteboard_workspaces (
				id, tenant_id, session_id, workspace_kind, owner_user_id,
				group_label, member_user_ids, current_seq, snapshot_seq, schema_version, document_json, locked
			)
			VALUES (
				@id, @tenant_id, @session_id, @workspace_kind, @owner_user_id,
				@group_label, @member_user_ids, 0, 0, @schema_version, @document_json, false
			)
			RETURNING id, tenant_id, session_id, workspace_kind, owner_user_id,
				group_label, member_user_ids, current_seq, snapshot_seq, schema_version, document_json, locked, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":              mainWS.ID,
			"tenant_id":       tenantID,
			"session_id":      outSession.ID,
			"workspace_kind":  mainWS.WorkspaceKind,
			"owner_user_id":   mainWS.OwnerUserID,
			"group_label":     mainWS.GroupLabel,
			"member_user_ids": mainWS.MemberUserIDs,
			"schema_version":  mainWS.SchemaVersion,
			"document_json":   docBytes,
		})

		if err := wsRow.Scan(
			&outWS.ID,
			&outWS.TenantID,
			&outWS.SessionID,
			&outWS.WorkspaceKind,
			&outWS.OwnerUserID,
			&outWS.GroupLabel,
			&outWS.MemberUserIDs,
			&outWS.CurrentSeq,
			&outWS.SnapshotSeq,
			&outWS.SchemaVersion,
			&rawDoc,
			&outWS.Locked,
			&outWS.CreatedAt,
			&outWS.UpdatedAt,
		); err != nil {
			return err
		}
		if err := json.Unmarshal(rawDoc, &outWS.Document); err != nil {
			return err
		}

		// Initial baseline snapshot seq=0
		_, err = tx.Exec(ctx, `
			INSERT INTO public.whiteboard_snapshots (tenant_id, workspace_id, snapshot_seq, schema_version, document_json)
			VALUES (@tenant_id, @workspace_id, 0, @schema_version, @document_json)
		`, pgx.StrictNamedArgs{
			"tenant_id":      tenantID,
			"workspace_id":   outWS.ID,
			"schema_version": outWS.SchemaVersion,
			"document_json":  docBytes,
		})
		return err
	})
	return outSession, outWS, err
}

func (r *CollabRepository) ListBoardSessions(ctx context.Context, tenantID, boardID uuid.UUID) ([]model.WhiteboardSession, error) {
	var sessions []model.WhiteboardSession
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT id, tenant_id, source_board_id, source_version_id, source_version_number,
				host_user_id, title, collaboration_mode, status, active_page_id, follow_teacher, main_workspace_id,
				COALESCE(livekit_room_name, ''), created_at, updated_at, ended_at
			FROM public.whiteboard_sessions
			WHERE source_board_id = @board_id
			ORDER BY created_at DESC
			LIMIT 25
		`, pgx.StrictNamedArgs{"board_id": boardID})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var s model.WhiteboardSession
			if err := rows.Scan(
				&s.ID,
				&s.TenantID,
				&s.SourceBoardID,
				&s.SourceVersionID,
				&s.SourceVersionNumber,
				&s.HostUserID,
				&s.Title,
				&s.CollaborationMode,
				&s.Status,
				&s.ActivePageID,
				&s.FollowTeacher,
				&s.MainWorkspaceID,
				&s.LiveKitRoomName,
				&s.CreatedAt,
				&s.UpdatedAt,
				&s.EndedAt,
			); err != nil {
				return err
			}
			sessions = append(sessions, s)
		}
		return rows.Err()
	})
	return sessions, err
}

func (r *CollabRepository) ListActiveSessionIDsByBoard(ctx context.Context, tenantID, boardID uuid.UUID) ([]uuid.UUID, error) {
	var ids []uuid.UUID
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT id
			FROM public.whiteboard_sessions
			WHERE source_board_id = @board_id AND status = 'active'
		`, pgx.StrictNamedArgs{"board_id": boardID})
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var sid uuid.UUID
			if err := rows.Scan(&sid); err != nil {
				return err
			}
			ids = append(ids, sid)
		}
		return rows.Err()
	})
	return ids, err
}

func (r *CollabRepository) GetSessionAndWorkspaces(ctx context.Context, tenantID, sessionID uuid.UUID) (model.WhiteboardSession, []model.WhiteboardWorkspace, error) {
	var session model.WhiteboardSession
	var workspaces []model.WhiteboardWorkspace

	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		row := tx.QueryRow(ctx, `
			SELECT id, tenant_id, source_board_id, source_version_id, source_version_number,
				host_user_id, title, collaboration_mode, status, active_page_id, follow_teacher, main_workspace_id,
				COALESCE(livekit_room_name, ''), created_at, updated_at, ended_at
			FROM public.whiteboard_sessions
			WHERE id = @id
		`, pgx.StrictNamedArgs{"id": sessionID})
		if err := row.Scan(
			&session.ID,
			&session.TenantID,
			&session.SourceBoardID,
			&session.SourceVersionID,
			&session.SourceVersionNumber,
			&session.HostUserID,
			&session.Title,
			&session.CollaborationMode,
			&session.Status,
			&session.ActivePageID,
			&session.FollowTeacher,
			&session.MainWorkspaceID,
			&session.LiveKitRoomName,
			&session.CreatedAt,
			&session.UpdatedAt,
			&session.EndedAt,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCollabSessionNotFound
			}
			return err
		}

		rows, err := tx.Query(ctx, `
			SELECT id, tenant_id, session_id, workspace_kind, owner_user_id,
				group_label, member_user_ids, current_seq, snapshot_seq, schema_version, document_json, locked, created_at, updated_at
			FROM public.whiteboard_workspaces
			WHERE session_id = @session_id
			ORDER BY CASE workspace_kind WHEN 'main' THEN 0 WHEN 'group' THEN 1 ELSE 2 END, created_at ASC
		`, pgx.StrictNamedArgs{"session_id": sessionID})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var ws model.WhiteboardWorkspace
			var rawDoc []byte
			if err := rows.Scan(
				&ws.ID,
				&ws.TenantID,
				&ws.SessionID,
				&ws.WorkspaceKind,
				&ws.OwnerUserID,
				&ws.GroupLabel,
				&ws.MemberUserIDs,
				&ws.CurrentSeq,
				&ws.SnapshotSeq,
				&ws.SchemaVersion,
				&rawDoc,
				&ws.Locked,
				&ws.CreatedAt,
				&ws.UpdatedAt,
			); err != nil {
				return err
			}
			if err := json.Unmarshal(rawDoc, &ws.Document); err != nil {
				return err
			}
			workspaces = append(workspaces, ws)
		}
		return rows.Err()
	})
	return session, workspaces, err
}

func (r *CollabRepository) UpdateSessionMode(
	ctx context.Context,
	tenantID, sessionID uuid.UUID,
	mode string,
	activePageID *string,
	followTeacher *bool,
) (model.WhiteboardSession, error) {
	var session model.WhiteboardSession
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		row := tx.QueryRow(ctx, `
			UPDATE public.whiteboard_sessions
			SET collaboration_mode = @mode,
				active_page_id = COALESCE(@active_page_id, active_page_id),
				follow_teacher = COALESCE(@follow_teacher, follow_teacher),
				updated_at = NOW()
			WHERE id = @id
			RETURNING id, tenant_id, source_board_id, source_version_id, source_version_number,
				host_user_id, title, collaboration_mode, status, active_page_id, follow_teacher, main_workspace_id,
				COALESCE(livekit_room_name, ''), created_at, updated_at, ended_at
		`, pgx.StrictNamedArgs{
			"id":             sessionID,
			"mode":           mode,
			"active_page_id": activePageID,
			"follow_teacher": followTeacher,
		})
		if err := row.Scan(
			&session.ID,
			&session.TenantID,
			&session.SourceBoardID,
			&session.SourceVersionID,
			&session.SourceVersionNumber,
			&session.HostUserID,
			&session.Title,
			&session.CollaborationMode,
			&session.Status,
			&session.ActivePageID,
			&session.FollowTeacher,
			&session.MainWorkspaceID,
			&session.LiveKitRoomName,
			&session.CreatedAt,
			&session.UpdatedAt,
			&session.EndedAt,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCollabSessionNotFound
			}
			return err
		}
		return nil
	})
	return session, err
}

func (r *CollabRepository) EndSession(ctx context.Context, tenantID, sessionID uuid.UUID) (model.WhiteboardSession, error) {
	var session model.WhiteboardSession
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		row := tx.QueryRow(ctx, `
			UPDATE public.whiteboard_sessions
			SET status = 'ended',
				ended_at = COALESCE(ended_at, NOW()),
				updated_at = NOW()
			WHERE id = @id
			RETURNING id, tenant_id, source_board_id, source_version_id, source_version_number,
				host_user_id, title, collaboration_mode, status, active_page_id, follow_teacher, main_workspace_id,
				COALESCE(livekit_room_name, ''), created_at, updated_at, ended_at
		`, pgx.StrictNamedArgs{"id": sessionID})
		if err := row.Scan(
			&session.ID,
			&session.TenantID,
			&session.SourceBoardID,
			&session.SourceVersionID,
			&session.SourceVersionNumber,
			&session.HostUserID,
			&session.Title,
			&session.CollaborationMode,
			&session.Status,
			&session.ActivePageID,
			&session.FollowTeacher,
			&session.MainWorkspaceID,
			&session.LiveKitRoomName,
			&session.CreatedAt,
			&session.UpdatedAt,
			&session.EndedAt,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCollabSessionNotFound
			}
			return err
		}
		return nil
	})
	return session, err
}

func (r *CollabRepository) EnsureOrCreateWorkspace(
	ctx context.Context,
	tenantID, sessionID uuid.UUID,
	ws model.WhiteboardWorkspace,
) (model.WhiteboardWorkspace, error) {
	docBytes, err := json.Marshal(ws.Document)
	if err != nil {
		return model.WhiteboardWorkspace{}, err
	}
	if ws.MemberUserIDs == nil {
		ws.MemberUserIDs = []uuid.UUID{}
	}

	var out model.WhiteboardWorkspace
	err = database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		if ws.WorkspaceKind == "individual" && ws.OwnerUserID != nil {
			var rawDoc []byte
			existing := tx.QueryRow(ctx, `
				SELECT id, tenant_id, session_id, workspace_kind, owner_user_id,
					group_label, member_user_ids, current_seq, snapshot_seq, schema_version, document_json, locked, created_at, updated_at
				FROM public.whiteboard_workspaces
				WHERE session_id = @session_id AND workspace_kind = 'individual' AND owner_user_id = @owner_user_id
			`, pgx.StrictNamedArgs{
				"session_id":    sessionID,
				"owner_user_id": *ws.OwnerUserID,
			})
			if err := existing.Scan(
				&out.ID,
				&out.TenantID,
				&out.SessionID,
				&out.WorkspaceKind,
				&out.OwnerUserID,
				&out.GroupLabel,
				&out.MemberUserIDs,
				&out.CurrentSeq,
				&out.SnapshotSeq,
				&out.SchemaVersion,
				&rawDoc,
				&out.Locked,
				&out.CreatedAt,
				&out.UpdatedAt,
			); err == nil {
				return json.Unmarshal(rawDoc, &out.Document)
			}
		}

		var rawDoc []byte
		row := tx.QueryRow(ctx, `
			INSERT INTO public.whiteboard_workspaces (
				id, tenant_id, session_id, workspace_kind, owner_user_id,
				group_label, member_user_ids, current_seq, snapshot_seq, schema_version, document_json, locked
			)
			VALUES (
				@id, @tenant_id, @session_id, @workspace_kind, @owner_user_id,
				@group_label, @member_user_ids, 0, 0, @schema_version, @document_json, false
			)
			RETURNING id, tenant_id, session_id, workspace_kind, owner_user_id,
				group_label, member_user_ids, current_seq, snapshot_seq, schema_version, document_json, locked, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":              ws.ID,
			"tenant_id":       tenantID,
			"session_id":      sessionID,
			"workspace_kind":  ws.WorkspaceKind,
			"owner_user_id":   ws.OwnerUserID,
			"group_label":     ws.GroupLabel,
			"member_user_ids": ws.MemberUserIDs,
			"schema_version":  ws.SchemaVersion,
			"document_json":   docBytes,
		})
		if err := row.Scan(
			&out.ID,
			&out.TenantID,
			&out.SessionID,
			&out.WorkspaceKind,
			&out.OwnerUserID,
			&out.GroupLabel,
			&out.MemberUserIDs,
			&out.CurrentSeq,
			&out.SnapshotSeq,
			&out.SchemaVersion,
			&rawDoc,
			&out.Locked,
			&out.CreatedAt,
			&out.UpdatedAt,
		); err != nil {
			return err
		}
		if err := json.Unmarshal(rawDoc, &out.Document); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO public.whiteboard_snapshots (tenant_id, workspace_id, snapshot_seq, schema_version, document_json)
			VALUES (@tenant_id, @workspace_id, 0, @schema_version, @document_json)
		`, pgx.StrictNamedArgs{
			"tenant_id":      tenantID,
			"workspace_id":   out.ID,
			"schema_version": out.SchemaVersion,
			"document_json":  docBytes,
		})
		return err
	})
	return out, err
}

func (r *CollabRepository) SetWorkspaceLocked(ctx context.Context, tenantID, workspaceID uuid.UUID, locked bool) (model.WhiteboardWorkspace, error) {
	var out model.WhiteboardWorkspace
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var rawDoc []byte
		row := tx.QueryRow(ctx, `
			UPDATE public.whiteboard_workspaces
			SET locked = @locked, updated_at = NOW()
			WHERE id = @id
			RETURNING id, tenant_id, session_id, workspace_kind, owner_user_id,
				group_label, member_user_ids, current_seq, snapshot_seq, schema_version, document_json, locked, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":     workspaceID,
			"locked": locked,
		})
		if err := row.Scan(
			&out.ID,
			&out.TenantID,
			&out.SessionID,
			&out.WorkspaceKind,
			&out.OwnerUserID,
			&out.GroupLabel,
			&out.MemberUserIDs,
			&out.CurrentSeq,
			&out.SnapshotSeq,
			&out.SchemaVersion,
			&rawDoc,
			&out.Locked,
			&out.CreatedAt,
			&out.UpdatedAt,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCollabWorkspaceNotFound
			}
			return err
		}
		return json.Unmarshal(rawDoc, &out.Document)
	})
	return out, err
}

func (r *CollabRepository) GetWorkspaceAndSession(ctx context.Context, tenantID, workspaceID uuid.UUID) (model.WhiteboardWorkspace, model.WhiteboardSession, error) {
	var ws model.WhiteboardWorkspace
	var sess model.WhiteboardSession

	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var rawDoc []byte
		row := tx.QueryRow(ctx, `
			SELECT id, tenant_id, session_id, workspace_kind, owner_user_id,
				group_label, member_user_ids, current_seq, snapshot_seq, schema_version, document_json, locked, created_at, updated_at
			FROM public.whiteboard_workspaces
			WHERE id = @id
		`, pgx.StrictNamedArgs{"id": workspaceID})
		if err := row.Scan(
			&ws.ID,
			&ws.TenantID,
			&ws.SessionID,
			&ws.WorkspaceKind,
			&ws.OwnerUserID,
			&ws.GroupLabel,
			&ws.MemberUserIDs,
			&ws.CurrentSeq,
			&ws.SnapshotSeq,
			&ws.SchemaVersion,
			&rawDoc,
			&ws.Locked,
			&ws.CreatedAt,
			&ws.UpdatedAt,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCollabWorkspaceNotFound
			}
			return err
		}
		if err := json.Unmarshal(rawDoc, &ws.Document); err != nil {
			return err
		}

		sRow := tx.QueryRow(ctx, `
			SELECT id, tenant_id, source_board_id, source_version_id, source_version_number,
				host_user_id, title, collaboration_mode, status, active_page_id, follow_teacher, main_workspace_id,
				COALESCE(livekit_room_name, ''), created_at, updated_at, ended_at
			FROM public.whiteboard_sessions
			WHERE id = @id
		`, pgx.StrictNamedArgs{"id": ws.SessionID})
		if err := sRow.Scan(
			&sess.ID,
			&sess.TenantID,
			&sess.SourceBoardID,
			&sess.SourceVersionID,
			&sess.SourceVersionNumber,
			&sess.HostUserID,
			&sess.Title,
			&sess.CollaborationMode,
			&sess.Status,
			&sess.ActivePageID,
			&sess.FollowTeacher,
			&sess.MainWorkspaceID,
			&sess.LiveKitRoomName,
			&sess.CreatedAt,
			&sess.UpdatedAt,
			&sess.EndedAt,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCollabSessionNotFound
			}
			return err
		}
		return nil
	})
	return ws, sess, err
}

// RunWorkspaceCommandTx locks the workspace row FOR UPDATE inside a tenant RLS transaction,
// checks idempotency on (workspace_id, actor_user_id, command_id), delegates domain authorization & transform,
// appends the sequenced op to whiteboard_ops, and persists the canonical document.
func (r *CollabRepository) RunWorkspaceCommandTx(
	ctx context.Context,
	tenantID, workspaceID, actorUserID uuid.UUID,
	actorRole, commandID string,
	hlcTS string,
	fn func(sess model.WhiteboardSession, ws model.WhiteboardWorkspace) (
		normalizedCmd model.WhiteboardCommand,
		inverseCmd *model.WhiteboardCommand,
		nextDoc model.WhiteboardDocument,
		markRevertedSeq *int64,
		err error,
	),
) (model.WhiteboardOp, model.WhiteboardWorkspace, bool, error) {
	var outOp model.WhiteboardOp
	var outWS model.WhiteboardWorkspace
	var deduplicated bool

	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		// 1. Lock workspace row first for strict sequential ordering
		var rawDoc []byte
		wsRow := tx.QueryRow(ctx, `
			SELECT id, tenant_id, session_id, workspace_kind, owner_user_id,
				group_label, member_user_ids, current_seq, snapshot_seq, schema_version, document_json, locked, created_at, updated_at
			FROM public.whiteboard_workspaces
			WHERE id = @id
			FOR UPDATE
		`, pgx.StrictNamedArgs{"id": workspaceID})
		if err := wsRow.Scan(
			&outWS.ID,
			&outWS.TenantID,
			&outWS.SessionID,
			&outWS.WorkspaceKind,
			&outWS.OwnerUserID,
			&outWS.GroupLabel,
			&outWS.MemberUserIDs,
			&outWS.CurrentSeq,
			&outWS.SnapshotSeq,
			&outWS.SchemaVersion,
			&rawDoc,
			&outWS.Locked,
			&outWS.CreatedAt,
			&outWS.UpdatedAt,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCollabWorkspaceNotFound
			}
			return err
		}
		if err := json.Unmarshal(rawDoc, &outWS.Document); err != nil {
			return err
		}

		// 2. Check idempotency key inside lock
		if commandID != "" {
			var opRaw, invRaw []byte
			existingRow := tx.QueryRow(ctx, `
				SELECT id, tenant_id, workspace_id, seq, actor_user_id, actor_role,
					command_id, command_type, page_id, op_json, inverse_op_json, hlc_ts, reverted_by_seq, created_at
				FROM public.whiteboard_ops
				WHERE workspace_id = @workspace_id AND actor_user_id = @actor_user_id AND command_id = @command_id
			`, pgx.StrictNamedArgs{
				"workspace_id":  workspaceID,
				"actor_user_id": actorUserID,
				"command_id":    commandID,
			})
			if err := existingRow.Scan(
				&outOp.ID,
				&outOp.TenantID,
				&outOp.WorkspaceID,
				&outOp.Seq,
				&outOp.ActorUserID,
				&outOp.ActorRole,
				&outOp.CommandID,
				&outOp.CommandType,
				&outOp.PageID,
				&opRaw,
				&invRaw,
				&outOp.HLCTS,
				&outOp.RevertedBySeq,
				&outOp.CreatedAt,
			); err == nil {
				_ = json.Unmarshal(opRaw, &outOp.Command)
				if len(invRaw) > 0 {
					var inv model.WhiteboardCommand
					if json.Unmarshal(invRaw, &inv) == nil {
						outOp.InverseCmd = &inv
					}
				}
				deduplicated = true
				return nil
			}
		}

		var sess model.WhiteboardSession
		sRow := tx.QueryRow(ctx, `
			SELECT id, tenant_id, source_board_id, source_version_id, source_version_number,
				host_user_id, title, collaboration_mode, status, active_page_id, follow_teacher, main_workspace_id,
				COALESCE(livekit_room_name, ''), created_at, updated_at, ended_at
			FROM public.whiteboard_sessions
			WHERE id = @id
		`, pgx.StrictNamedArgs{"id": outWS.SessionID})
		if err := sRow.Scan(
			&sess.ID,
			&sess.TenantID,
			&sess.SourceBoardID,
			&sess.SourceVersionID,
			&sess.SourceVersionNumber,
			&sess.HostUserID,
			&sess.Title,
			&sess.CollaborationMode,
			&sess.Status,
			&sess.ActivePageID,
			&sess.FollowTeacher,
			&sess.MainWorkspaceID,
			&sess.LiveKitRoomName,
			&sess.CreatedAt,
			&sess.UpdatedAt,
			&sess.EndedAt,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCollabSessionNotFound
			}
			return err
		}

		normalizedCmd, inverseCmd, nextDoc, markRevertedSeq, err := fn(sess, outWS)
		if err != nil {
			return err
		}

		nextSeq := outWS.CurrentSeq + 1
		cmdBytes, err := json.Marshal(normalizedCmd)
		if err != nil {
			return err
		}
		var invBytes []byte
		if inverseCmd != nil {
			invBytes, err = json.Marshal(inverseCmd)
			if err != nil {
				return err
			}
		}
		nextDocBytes, err := json.Marshal(nextDoc)
		if err != nil {
			return err
		}

		opRow := tx.QueryRow(ctx, `
			INSERT INTO public.whiteboard_ops (
				tenant_id, workspace_id, seq, actor_user_id, actor_role,
				command_id, command_type, page_id, op_json, inverse_op_json, hlc_ts
			)
			VALUES (
				@tenant_id, @workspace_id, @seq, @actor_user_id, @actor_role,
				@command_id, @command_type, @page_id, @op_json, @inverse_op_json, @hlc_ts
			)
			RETURNING id, tenant_id, workspace_id, seq, actor_user_id, actor_role,
				command_id, command_type, page_id, hlc_ts, reverted_by_seq, created_at
		`, pgx.StrictNamedArgs{
			"tenant_id":       tenantID,
			"workspace_id":    workspaceID,
			"seq":             nextSeq,
			"actor_user_id":   actorUserID,
			"actor_role":      actorRole,
			"command_id":      normalizedCmd.ID,
			"command_type":    normalizedCmd.Type,
			"page_id":         normalizedCmd.PageID,
			"op_json":         cmdBytes,
			"inverse_op_json": invBytes,
			"hlc_ts":          hlcTS,
		})
		if err := opRow.Scan(
			&outOp.ID,
			&outOp.TenantID,
			&outOp.WorkspaceID,
			&outOp.Seq,
			&outOp.ActorUserID,
			&outOp.ActorRole,
			&outOp.CommandID,
			&outOp.CommandType,
			&outOp.PageID,
			&outOp.HLCTS,
			&outOp.RevertedBySeq,
			&outOp.CreatedAt,
		); err != nil {
			return err
		}
		outOp.Command = normalizedCmd
		outOp.InverseCmd = inverseCmd

		if markRevertedSeq != nil {
			if _, err := tx.Exec(ctx, `
				UPDATE public.whiteboard_ops
				SET reverted_by_seq = @reverted_by_seq
				WHERE workspace_id = @workspace_id AND seq = @target_seq AND reverted_by_seq IS NULL
			`, pgx.StrictNamedArgs{
				"reverted_by_seq": nextSeq,
				"workspace_id":    workspaceID,
				"target_seq":      *markRevertedSeq,
			}); err != nil {
				return err
			}
		}

		wsUpd := tx.QueryRow(ctx, `
			UPDATE public.whiteboard_workspaces
			SET current_seq = @current_seq,
				document_json = @document_json,
				updated_at = NOW()
			WHERE id = @id
			RETURNING current_seq, updated_at
		`, pgx.StrictNamedArgs{
			"id":            workspaceID,
			"current_seq":   nextSeq,
			"document_json": nextDocBytes,
		})
		if err := wsUpd.Scan(&outWS.CurrentSeq, &outWS.UpdatedAt); err != nil {
			return err
		}
		outWS.Document = nextDoc
		return nil
	})

	return outOp, outWS, deduplicated, err
}

// FindLatestUndoableOp finds the newest non-reverted op inside a workspace (either actor-scoped or global).
func (r *CollabRepository) FindLatestUndoableOp(
	ctx context.Context,
	tenantID, workspaceID uuid.UUID,
	actorFilter *uuid.UUID,
) (model.WhiteboardOp, error) {
	var outOp model.WhiteboardOp
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var opRaw, invRaw []byte
		var row pgx.Row
		if actorFilter != nil {
			row = tx.QueryRow(ctx, `
				SELECT id, tenant_id, workspace_id, seq, actor_user_id, actor_role,
					command_id, command_type, page_id, op_json, inverse_op_json, hlc_ts, reverted_by_seq, created_at
				FROM public.whiteboard_ops
				WHERE workspace_id = @workspace_id
					AND actor_user_id = @actor_user_id
					AND reverted_by_seq IS NULL
					AND inverse_op_json IS NOT NULL
					AND command_type <> 'collab.undo'
				ORDER BY seq DESC
				LIMIT 1
			`, pgx.StrictNamedArgs{
				"workspace_id":  workspaceID,
				"actor_user_id": *actorFilter,
			})
		} else {
			row = tx.QueryRow(ctx, `
				SELECT id, tenant_id, workspace_id, seq, actor_user_id, actor_role,
					command_id, command_type, page_id, op_json, inverse_op_json, hlc_ts, reverted_by_seq, created_at
				FROM public.whiteboard_ops
				WHERE workspace_id = @workspace_id
					AND reverted_by_seq IS NULL
					AND inverse_op_json IS NOT NULL
					AND command_type <> 'collab.undo'
				ORDER BY seq DESC
				LIMIT 1
			`, pgx.StrictNamedArgs{
				"workspace_id": workspaceID,
			})
		}
		if err := row.Scan(
			&outOp.ID,
			&outOp.TenantID,
			&outOp.WorkspaceID,
			&outOp.Seq,
			&outOp.ActorUserID,
			&outOp.ActorRole,
			&outOp.CommandID,
			&outOp.CommandType,
			&outOp.PageID,
			&opRaw,
			&invRaw,
			&outOp.HLCTS,
			&outOp.RevertedBySeq,
			&outOp.CreatedAt,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCollabNothingToUndo
			}
			return err
		}
		if err := json.Unmarshal(opRaw, &outOp.Command); err != nil {
			return err
		}
		if len(invRaw) > 0 {
			var inv model.WhiteboardCommand
			if err := json.Unmarshal(invRaw, &inv); err == nil {
				outOp.InverseCmd = &inv
			}
		}
		return nil
	})
	return outOp, err
}

func (r *CollabRepository) GetWorkspaceCatchup(
	ctx context.Context,
	tenantID, workspaceID uuid.UUID,
	sinceSeq int64,
) (model.WhiteboardWorkspace, *model.WhiteboardCollabSnapshot, []model.WhiteboardOp, error) {
	var ws model.WhiteboardWorkspace
	var snap *model.WhiteboardCollabSnapshot
	var ops []model.WhiteboardOp

	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var rawDoc []byte
		row := tx.QueryRow(ctx, `
			SELECT id, tenant_id, session_id, workspace_kind, owner_user_id,
				group_label, member_user_ids, current_seq, snapshot_seq, schema_version, document_json, locked, created_at, updated_at
			FROM public.whiteboard_workspaces
			WHERE id = @id
		`, pgx.StrictNamedArgs{"id": workspaceID})
		if err := row.Scan(
			&ws.ID,
			&ws.TenantID,
			&ws.SessionID,
			&ws.WorkspaceKind,
			&ws.OwnerUserID,
			&ws.GroupLabel,
			&ws.MemberUserIDs,
			&ws.CurrentSeq,
			&ws.SnapshotSeq,
			&ws.SchemaVersion,
			&rawDoc,
			&ws.Locked,
			&ws.CreatedAt,
			&ws.UpdatedAt,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCollabWorkspaceNotFound
			}
			return err
		}
		if err := json.Unmarshal(rawDoc, &ws.Document); err != nil {
			return err
		}

		// Load latest compacted snapshot
		var snapRaw []byte
		var s model.WhiteboardCollabSnapshot
		snapRow := tx.QueryRow(ctx, `
			SELECT id, tenant_id, workspace_id, snapshot_seq, schema_version, document_json, created_at
			FROM public.whiteboard_snapshots
			WHERE workspace_id = @workspace_id
			ORDER BY snapshot_seq DESC
			LIMIT 1
		`, pgx.StrictNamedArgs{"workspace_id": workspaceID})
		if err := snapRow.Scan(
			&s.ID,
			&s.TenantID,
			&s.WorkspaceID,
			&s.SnapshotSeq,
			&s.SchemaVersion,
			&snapRaw,
			&s.CreatedAt,
		); err == nil {
			if err := json.Unmarshal(snapRaw, &s.Document); err != nil {
				return err
			}
			snap = &s
		}

		tailAfter := sinceSeq
		if sinceSeq <= 0 && snap != nil {
			tailAfter = snap.SnapshotSeq
		}

		opRows, err := tx.Query(ctx, `
			SELECT id, tenant_id, workspace_id, seq, actor_user_id, actor_role,
				command_id, command_type, page_id, op_json, inverse_op_json, hlc_ts, reverted_by_seq, created_at
			FROM public.whiteboard_ops
			WHERE workspace_id = @workspace_id AND seq > @after_seq
			ORDER BY seq ASC
			LIMIT 500
		`, pgx.StrictNamedArgs{
			"workspace_id": workspaceID,
			"after_seq":    tailAfter,
		})
		if err != nil {
			return err
		}
		defer opRows.Close()

		for opRows.Next() {
			var op model.WhiteboardOp
			var opRaw, invRaw []byte
			if err := opRows.Scan(
				&op.ID,
				&op.TenantID,
				&op.WorkspaceID,
				&op.Seq,
				&op.ActorUserID,
				&op.ActorRole,
				&op.CommandID,
				&op.CommandType,
				&op.PageID,
				&opRaw,
				&invRaw,
				&op.HLCTS,
				&op.RevertedBySeq,
				&op.CreatedAt,
			); err != nil {
				return err
			}
			if err := json.Unmarshal(opRaw, &op.Command); err != nil {
				return fmt.Errorf("decode op %d: %w", op.Seq, err)
			}
			if len(invRaw) > 0 {
				var inv model.WhiteboardCommand
				if json.Unmarshal(invRaw, &inv) == nil {
					op.InverseCmd = &inv
				}
			}
			ops = append(ops, op)
		}
		return opRows.Err()
	})

	return ws, snap, ops, err
}

func (r *CollabRepository) CompactWorkspaceSnapshot(ctx context.Context, tenantID, workspaceID uuid.UUID) (int64, error) {
	var compactedSeq int64
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var currentSeq, snapshotSeq int64
		var schemaVer int
		var rawDoc []byte

		row := tx.QueryRow(ctx, `
			SELECT current_seq, snapshot_seq, schema_version, document_json
			FROM public.whiteboard_workspaces
			WHERE id = @id
			FOR UPDATE
		`, pgx.StrictNamedArgs{"id": workspaceID})
		if err := row.Scan(&currentSeq, &snapshotSeq, &schemaVer, &rawDoc); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCollabWorkspaceNotFound
			}
			return err
		}
		if currentSeq <= snapshotSeq {
			compactedSeq = snapshotSeq
			return nil
		}

		_, err := tx.Exec(ctx, `
			INSERT INTO public.whiteboard_snapshots (tenant_id, workspace_id, snapshot_seq, schema_version, document_json)
			VALUES (@tenant_id, @workspace_id, @snapshot_seq, @schema_version, @document_json)
			ON CONFLICT (workspace_id, snapshot_seq) DO NOTHING
		`, pgx.StrictNamedArgs{
			"tenant_id":      tenantID,
			"workspace_id":   workspaceID,
			"snapshot_seq":   currentSeq,
			"schema_version": schemaVer,
			"document_json":  rawDoc,
		})
		if err != nil {
			return err
		}

		_, err = tx.Exec(ctx, `
			UPDATE public.whiteboard_workspaces
			SET snapshot_seq = @snapshot_seq, updated_at = NOW()
			WHERE id = @id
		`, pgx.StrictNamedArgs{
			"id":           workspaceID,
			"snapshot_seq": currentSeq,
		})
		if err != nil {
			return err
		}
		compactedSeq = currentSeq
		return nil
	})
	return compactedSeq, err
}
