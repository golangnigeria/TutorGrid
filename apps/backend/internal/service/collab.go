package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/rs/zerolog"

	"github.com/tutorgrid/tutorgrid/internal/collab"
	"github.com/tutorgrid/tutorgrid/internal/lib/job"
	"github.com/tutorgrid/tutorgrid/internal/media"
	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/realtime"
	"github.com/tutorgrid/tutorgrid/internal/repository"
)

var (
	ErrCollabSessionEnded = errors.New("live collaboration session has ended")
	ErrCollabInvalidInput = errors.New("invalid collaboration request")
)

const compactionOpThreshold int64 = 50

type CollabService struct {
	repo           *repository.CollabRepository
	whiteboardRepo *repository.WhiteboardRepository
	resourceRepo   *repository.ResourceRepository
	jobSvc         *job.JobService
	centrifugo     *realtime.CentrifugoClient
	mediaAdapter   media.Adapter
	clock          *collab.Clock
	logger         *zerolog.Logger
}

func NewCollabService(
	repo *repository.CollabRepository,
	whiteboardRepo *repository.WhiteboardRepository,
	resourceRepo *repository.ResourceRepository,
	jobSvc *job.JobService,
	centrifugo *realtime.CentrifugoClient,
	mediaAdapter media.Adapter,
	logger *zerolog.Logger,
) *CollabService {
	return &CollabService{
		repo:           repo,
		whiteboardRepo: whiteboardRepo,
		resourceRepo:   resourceRepo,
		jobSvc:         jobSvc,
		centrifugo:     centrifugo,
		mediaAdapter:   mediaAdapter,
		clock:          collab.NewClock("srv"),
		logger:         logger,
	}
}

func SessionChannel(sessionID uuid.UUID) string {
	return "collab:session." + sessionID.String()
}

func WorkspaceChannel(workspaceID uuid.UUID) string {
	return "collab:ws." + workspaceID.String()
}

func (s *CollabService) LaunchSession(
	ctx context.Context,
	tc model.TenantContext,
	boardID uuid.UUID,
	input model.LaunchWhiteboardSessionInput,
) (model.CollabSessionDetail, error) {
	if !model.Can(tc.Role, model.PermissionClassroomHost) {
		return model.CollabSessionDetail{}, collab.ErrCollabForbidden
	}

	board, boardDoc, err := s.whiteboardRepo.GetBoardWithDraft(ctx, tc.TenantID, boardID)
	if err != nil {
		return model.CollabSessionDetail{}, err
	}

	mode := collab.ModeTeacherOnly
	if strings.TrimSpace(input.CollaborationMode) != "" {
		candidate := collab.CollaborationMode(strings.TrimSpace(input.CollaborationMode))
		if !candidate.Valid() {
			return model.CollabSessionDetail{}, fmt.Errorf("%w: invalid collaboration_mode", ErrCollabInvalidInput)
		}
		mode = candidate
	}

	// Use explicit published version when requested; otherwise start from the board's current working draft
	// so live teaching reflects everything currently on /boards/:id.
	cloneDoc := boardDoc
	var sourceVersionID *uuid.UUID
	var sourceVersionNum *int
	if input.VersionNumber != nil && *input.VersionNumber > 0 {
		ver, snap, err := s.whiteboardRepo.GetVersionByNumber(ctx, tc.TenantID, boardID, *input.VersionNumber)
		if err != nil {
			return model.CollabSessionDetail{}, err
		}
		cloneDoc = snap.Document
		vID := ver.ID
		vNum := ver.VersionNumber
		sourceVersionID = &vID
		sourceVersionNum = &vNum
	} else if board.LatestPublishedVersionID != nil && board.LatestPublishedVersionNumber > 0 {
		vID := *board.LatestPublishedVersionID
		vNum := board.LatestPublishedVersionNumber
		sourceVersionID = &vID
		sourceVersionNum = &vNum
	}

	normalizedDoc, err := ValidateWhiteboardDocument(cloneDoc)
	if err != nil {
		return model.CollabSessionDetail{}, err
	}

	activePageID := ""
	if len(normalizedDoc.Pages) > 0 {
		activePageID = normalizedDoc.Pages[0].ID
	}

	title := strings.TrimSpace(input.Title)
	if title == "" {
		title = board.Title + " (Live)"
	}

	boardIDCopy := boardID
	sessionID := uuid.New()
	mainWSID := uuid.New()
	liveKitRoomName := "tg-board-" + sessionID.String()

	if s.mediaAdapter != nil && s.mediaAdapter.Enabled() {
		if err := s.mediaAdapter.EnsureRoom(ctx, liveKitRoomName, 60); err != nil {
			return model.CollabSessionDetail{}, fmt.Errorf("provision livekit room: %w", err)
		}
	}

	session := model.WhiteboardSession{
		ID:                  sessionID,
		TenantID:            tc.TenantID,
		SourceBoardID:       &boardIDCopy,
		SourceVersionID:     sourceVersionID,
		SourceVersionNumber: sourceVersionNum,
		HostUserID:          tc.UserID,
		Title:               title,
		CollaborationMode:   string(mode),
		Status:              model.WhiteboardSessionActive,
		ActivePageID:        activePageID,
		FollowTeacher:       true,
		MainWorkspaceID:     &mainWSID,
		LiveKitRoomName:     liveKitRoomName,
	}
	mainWS := model.WhiteboardWorkspace{
		ID:            mainWSID,
		TenantID:      tc.TenantID,
		SessionID:     sessionID,
		WorkspaceKind: string(collab.WorkspaceMain),
		GroupLabel:    "Main Board",
		MemberUserIDs: []uuid.UUID{},
		SchemaVersion: normalizedDoc.SchemaVersion,
		Document:      normalizedDoc,
	}

	createdSession, createdMainWS, err := s.repo.CreateSessionWithMainWorkspace(ctx, tc.TenantID, session, mainWS)
	if err != nil {
		return model.CollabSessionDetail{}, err
	}

	avail := s.resolveDocumentResourceAvailability(ctx, tc.TenantID, createdMainWS.Document)
	return model.CollabSessionDetail{
		Session:              createdSession,
		Workspaces:           []model.WhiteboardWorkspace{createdMainWS},
		ResourceAvailability: avail,
		CanManage:            true,
	}, nil
}

func (s *CollabService) ListBoardSessions(ctx context.Context, tc model.TenantContext, boardID uuid.UUID) ([]model.WhiteboardSession, error) {
	if !model.Can(tc.Role, model.PermissionClassroomJoin) {
		return nil, collab.ErrCollabForbidden
	}
	return s.repo.ListBoardSessions(ctx, tc.TenantID, boardID)
}

func (s *CollabService) GetSessionDetail(ctx context.Context, tc model.TenantContext, sessionID uuid.UUID) (model.CollabSessionDetail, error) {
	if !model.Can(tc.Role, model.PermissionClassroomJoin) {
		return model.CollabSessionDetail{}, collab.ErrCollabForbidden
	}

	sess, allWorkspaces, err := s.repo.GetSessionAndWorkspaces(ctx, tc.TenantID, sessionID)
	if err != nil {
		return model.CollabSessionDetail{}, err
	}

	actor := collab.ActorContext{UserID: tc.UserID, Role: tc.Role}
	if !actor.IsTeacherOrAdmin() && sess.CollaborationMode == string(collab.ModeIndividualWorkspaces) {
		hasOwn := false
		var mainWS *model.WhiteboardWorkspace
		for i := range allWorkspaces {
			if allWorkspaces[i].WorkspaceKind == string(collab.WorkspaceMain) {
				mainWS = &allWorkspaces[i]
			}
			if allWorkspaces[i].WorkspaceKind == string(collab.WorkspaceIndividual) &&
				allWorkspaces[i].OwnerUserID != nil &&
				*allWorkspaces[i].OwnerUserID == tc.UserID {
				hasOwn = true
			}
		}
		if !hasOwn && mainWS != nil {
			ownerID := tc.UserID
			indWS, err := s.repo.EnsureOrCreateWorkspace(ctx, tc.TenantID, sessionID, model.WhiteboardWorkspace{
				ID:            uuid.New(),
				TenantID:      tc.TenantID,
				SessionID:     sessionID,
				WorkspaceKind: string(collab.WorkspaceIndividual),
				OwnerUserID:   &ownerID,
				GroupLabel:    "My Workspace",
				MemberUserIDs: []uuid.UUID{ownerID},
				SchemaVersion: mainWS.SchemaVersion,
				Document:      mainWS.Document,
			})
			if err == nil {
				allWorkspaces = append(allWorkspaces, indWS)
				s.publishSessionEvent(ctx, sessionID, "session.workspace_created", map[string]any{
					"workspace": indWS,
				})
			}
		}
	}

	visible := make([]model.WhiteboardWorkspace, 0, len(allWorkspaces))
	for _, ws := range allWorkspaces {
		desc := collab.WorkspaceDescriptor{
			Kind:          collab.WorkspaceKind(ws.WorkspaceKind),
			OwnerUserID:   ws.OwnerUserID,
			MemberUserIDs: ws.MemberUserIDs,
			Locked:        ws.Locked,
		}
		if collab.AuthorizeWorkspaceRead(actor, desc) == nil {
			visible = append(visible, ws)
		}
	}

	var avail map[string]model.ResourceRefInfo
	if len(visible) > 0 {
		avail = s.resolveDocumentResourceAvailability(ctx, tc.TenantID, visible[0].Document)
	} else {
		avail = map[string]model.ResourceRefInfo{}
	}

	return model.CollabSessionDetail{
		Session:              sess,
		Workspaces:           visible,
		ResourceAvailability: avail,
		CanManage:            model.Can(tc.Role, model.PermissionClassroomHost),
	}, nil
}

func (s *CollabService) UpdateSessionMode(
	ctx context.Context,
	tc model.TenantContext,
	sessionID uuid.UUID,
	input model.UpdateSessionModeInput,
) (model.WhiteboardSession, error) {
	if !model.Can(tc.Role, model.PermissionClassroomHost) {
		return model.WhiteboardSession{}, collab.ErrCollabForbidden
	}
	mode := collab.CollaborationMode(strings.TrimSpace(input.CollaborationMode))
	if !mode.Valid() {
		return model.WhiteboardSession{}, fmt.Errorf("%w: invalid collaboration_mode", ErrCollabInvalidInput)
	}

	updated, err := s.repo.UpdateSessionMode(ctx, tc.TenantID, sessionID, string(mode), input.ActivePageID, input.FollowTeacher)
	if err != nil {
		return model.WhiteboardSession{}, err
	}

	s.publishSessionEvent(ctx, sessionID, "session.mode_updated", map[string]any{
		"session": updated,
	})
	return updated, nil
}

func (s *CollabService) CreateWorkspace(
	ctx context.Context,
	tc model.TenantContext,
	sessionID uuid.UUID,
	input model.CreateSessionWorkspaceInput,
) (model.WhiteboardWorkspace, error) {
	if !model.Can(tc.Role, model.PermissionClassroomHost) {
		return model.WhiteboardWorkspace{}, collab.ErrCollabForbidden
	}
	kind := collab.WorkspaceKind(strings.TrimSpace(input.WorkspaceKind))
	if kind != collab.WorkspaceIndividual && kind != collab.WorkspaceGroup {
		return model.WhiteboardWorkspace{}, fmt.Errorf("%w: workspace_kind must be individual or group", ErrCollabInvalidInput)
	}
	if kind == collab.WorkspaceIndividual && input.OwnerUserID == nil {
		return model.WhiteboardWorkspace{}, fmt.Errorf("%w: owner_user_id is required for individual workspace", ErrCollabInvalidInput)
	}

	_, allWS, err := s.repo.GetSessionAndWorkspaces(ctx, tc.TenantID, sessionID)
	if err != nil {
		return model.WhiteboardWorkspace{}, err
	}
	if len(allWS) == 0 {
		return model.WhiteboardWorkspace{}, repository.ErrCollabWorkspaceNotFound
	}
	baseDoc := allWS[0].Document

	label := strings.TrimSpace(input.GroupLabel)
	if label == "" {
		if kind == collab.WorkspaceIndividual {
			label = "Learner Workspace"
		} else {
			label = "Group Workspace"
		}
	}

	members := input.MemberUserIDs
	if members == nil {
		members = []uuid.UUID{}
	}
	if kind == collab.WorkspaceIndividual && input.OwnerUserID != nil && len(members) == 0 {
		members = []uuid.UUID{*input.OwnerUserID}
	}

	ws, err := s.repo.EnsureOrCreateWorkspace(ctx, tc.TenantID, sessionID, model.WhiteboardWorkspace{
		ID:            uuid.New(),
		TenantID:      tc.TenantID,
		SessionID:     sessionID,
		WorkspaceKind: string(kind),
		OwnerUserID:   input.OwnerUserID,
		GroupLabel:    label,
		MemberUserIDs: members,
		SchemaVersion: baseDoc.SchemaVersion,
		Document:      baseDoc,
	})
	if err != nil {
		return model.WhiteboardWorkspace{}, err
	}

	s.publishSessionEvent(ctx, sessionID, "session.workspace_created", map[string]any{
		"workspace": ws,
	})
	return ws, nil
}

func (s *CollabService) SetWorkspaceLocked(
	ctx context.Context,
	tc model.TenantContext,
	workspaceID uuid.UUID,
	locked bool,
) (model.WhiteboardWorkspace, error) {
	if !model.Can(tc.Role, model.PermissionClassroomHost) {
		return model.WhiteboardWorkspace{}, collab.ErrCollabForbidden
	}
	ws, err := s.repo.SetWorkspaceLocked(ctx, tc.TenantID, workspaceID, locked)
	if err != nil {
		return model.WhiteboardWorkspace{}, err
	}
	s.publishWorkspaceEvent(ctx, workspaceID, "workspace.locked", map[string]any{
		"workspace_id": workspaceID,
		"locked":       locked,
	})
	return ws, nil
}

func (s *CollabService) EndSession(ctx context.Context, tc model.TenantContext, sessionID uuid.UUID) (model.WhiteboardSession, error) {
	if !model.Can(tc.Role, model.PermissionClassroomHost) {
		return model.WhiteboardSession{}, collab.ErrCollabForbidden
	}

	// Capture latest main workspace document before closing so live edits sync directly back
	// to the board's working draft (published whiteboard_versions & lesson_versions remain immutable).
	_, workspaces, fetchErr := s.repo.GetSessionAndWorkspaces(ctx, tc.TenantID, sessionID)

	sess, err := s.repo.EndSession(ctx, tc.TenantID, sessionID)
	if err != nil {
		return model.WhiteboardSession{}, err
	}

	if fetchErr == nil && sess.SourceBoardID != nil && *sess.SourceBoardID != uuid.Nil {
		var mainWS *model.WhiteboardWorkspace
		for i := range workspaces {
			if workspaces[i].WorkspaceKind == string(collab.WorkspaceMain) {
				mainWS = &workspaces[i]
				break
			}
		}
		if mainWS != nil {
			if board, _, bErr := s.whiteboardRepo.GetBoardWithDraft(ctx, tc.TenantID, *sess.SourceBoardID); bErr == nil {
				if _, _, saveErr := s.whiteboardRepo.SaveDraft(
					ctx,
					tc,
					board.ID,
					board.DraftRevision,
					board,
					mainWS.Document,
				); saveErr != nil && s.logger != nil {
					s.logger.Warn().Err(saveErr).Str("board_id", board.ID.String()).Msg("failed to persist live session document back to board draft")
				}
			}
		}
	}

	if s.mediaAdapter != nil && s.mediaAdapter.Enabled() && sess.LiveKitRoomName != "" {
		if delErr := s.mediaAdapter.DeleteRoom(ctx, sess.LiveKitRoomName); delErr != nil && s.logger != nil {
			s.logger.Warn().Err(delErr).Str("room", sess.LiveKitRoomName).Msg("failed to delete livekit room on end session")
		}
	}

	s.publishSessionEvent(ctx, sessionID, "session.ended", map[string]any{
		"session": sess,
	})
	return sess, nil
}

// SaveCopyBack exports a live session workspace snapshot into a new prepared whiteboard_documents row,
// preserving source prepared board & published version immutability (ADR 0008).
func (s *CollabService) SaveCopyBack(
	ctx context.Context,
	tc model.TenantContext,
	sessionID uuid.UUID,
	input model.SaveBackSessionWorkspaceInput,
) (model.WhiteboardBoardDetail, error) {
	if !model.Can(tc.Role, model.PermissionClassroomHost) {
		return model.WhiteboardBoardDetail{}, collab.ErrCollabForbidden
	}
	sess, allWS, err := s.repo.GetSessionAndWorkspaces(ctx, tc.TenantID, sessionID)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}

	var targetWS *model.WhiteboardWorkspace
	for i := range allWS {
		if input.WorkspaceID != uuid.Nil {
			if allWS[i].ID == input.WorkspaceID {
				targetWS = &allWS[i]
				break
			}
		} else if allWS[i].WorkspaceKind == string(collab.WorkspaceMain) {
			targetWS = &allWS[i]
			break
		}
	}
	if targetWS == nil {
		return model.WhiteboardBoardDetail{}, repository.ErrCollabWorkspaceNotFound
	}

	var sourceBoard model.WhiteboardBoard
	sourceTitle := sess.Title
	if sess.SourceBoardID != nil && *sess.SourceBoardID != uuid.Nil {
		sb, _, err := s.whiteboardRepo.GetBoardWithDraft(ctx, tc.TenantID, *sess.SourceBoardID)
		if err != nil {
			return model.WhiteboardBoardDetail{}, err
		}
		sourceBoard = sb
		sourceTitle = sb.Title
	} else {
		sourceBoard.DensityMode = model.DensityMiddle
	}

	title := strings.TrimSpace(input.Title)
	if title == "" {
		title = fmt.Sprintf("%s — Session Copy (%s)", sourceTitle, targetWS.GroupLabel)
	}

	docCopy := targetWS.Document
	createdBoard, createdDoc, err := s.whiteboardRepo.CreateBoard(ctx, tc, model.WhiteboardBoard{
		ID:                        uuid.New(),
		LessonID:                  sourceBoard.LessonID,
		SourceLessonVersionID:     sourceBoard.SourceLessonVersionID,
		SourceLessonVersionNumber: sourceBoard.SourceLessonVersionNumber,
		Title:                     title,
		Description:               sourceBoard.Description,
		Subject:                   sourceBoard.Subject,
		GradeBand:                 sourceBoard.GradeBand,
		DensityMode:               sourceBoard.DensityMode,
	}, docCopy)
	if err != nil {
		return model.WhiteboardBoardDetail{}, err
	}
	return model.WhiteboardBoardDetail{
		Board:                createdBoard,
		Document:             createdDoc,
		ResourceAvailability: s.resolveDocumentResourceAvailability(ctx, tc.TenantID, createdDoc),
		CanEdit:              true,
	}, nil
}

func (s *CollabService) MintSessionTokens(
	ctx context.Context,
	tc model.TenantContext,
	sessionID uuid.UUID,
	displayName string,
) (model.CollabTokensResponse, error) {
	if !model.Can(tc.Role, model.PermissionClassroomJoin) {
		return model.CollabTokensResponse{}, collab.ErrCollabForbidden
	}
	if s.centrifugo == nil {
		return model.CollabTokensResponse{}, fmt.Errorf("centrifugo client is not configured")
	}

	detail, err := s.GetSessionDetail(ctx, tc, sessionID)
	if err != nil {
		return model.CollabTokensResponse{}, err
	}

	ttl := 15 * time.Minute
	info := map[string]any{
		"role":      string(tc.Role),
		"tenant_id": tc.TenantID.String(),
	}
	resp, err := s.mintTokensForWorkspaces(tc.UserID.String(), info, ttl, detail.Session.ID, detail.Workspaces)
	if err != nil {
		return model.CollabTokensResponse{}, err
	}

	if s.mediaAdapter != nil && s.mediaAdapter.Enabled() && detail.Session.Status != model.WhiteboardSessionEnded {
		roomName := strings.TrimSpace(detail.Session.LiveKitRoomName)
		if roomName == "" {
			roomName = "tg-board-" + detail.Session.ID.String()
		}
		isHost := model.Can(tc.Role, model.PermissionClassroomHost)
		name := strings.TrimSpace(displayName)
		if name == "" {
			if isHost {
				name = "Teacher"
			} else {
				name = "Learner"
			}
		}
		mediaTok, mErr := s.mediaAdapter.MintParticipantToken(
			roomName,
			tc.UserID.String(),
			name,
			media.MediaPublishGrants{
				CanPublishAudio:  isHost,
				CanPublishVideo:  isHost,
				CanPublishScreen: isHost,
			},
			ttl,
		)
		if mErr != nil {
			return model.CollabTokensResponse{}, fmt.Errorf("mint livekit media token: %w", mErr)
		}
		resp.Media = &mediaTok
	}

	return resp, nil
}

func (s *CollabService) mintTokensForWorkspaces(
	userSub string,
	info map[string]any,
	ttl time.Duration,
	sessionID uuid.UUID,
	workspaces []model.WhiteboardWorkspace,
) (model.CollabTokensResponse, error) {
	connToken, err := s.centrifugo.MintConnectionToken(userSub, info, ttl)
	if err != nil {
		return model.CollabTokensResponse{}, err
	}

	sessionChan := SessionChannel(sessionID)
	sessionToken, err := s.centrifugo.MintSubscriptionToken(userSub, sessionChan, info, ttl)
	if err != nil {
		return model.CollabTokensResponse{}, err
	}

	wsTokens := make(map[string]string, len(workspaces))
	wsChannels := make(map[string]string, len(workspaces))
	for _, ws := range workspaces {
		ch := WorkspaceChannel(ws.ID)
		tok, err := s.centrifugo.MintSubscriptionToken(userSub, ch, info, ttl)
		if err != nil {
			return model.CollabTokensResponse{}, err
		}
		wsTokens[ws.ID.String()] = tok
		wsChannels[ws.ID.String()] = ch
	}

	return model.CollabTokensResponse{
		WSURL:             s.centrifugo.WSURL(),
		ConnectionToken:   connToken,
		SessionChannel:    sessionChan,
		SessionToken:      sessionToken,
		WorkspaceTokens:   wsTokens,
		WorkspaceChannels: wsChannels,
		ExpiresInSeconds:  int(ttl.Seconds()),
	}, nil
}

func (s *CollabService) GetWorkspaceCatchup(
	ctx context.Context,
	tc model.TenantContext,
	workspaceID uuid.UUID,
	sinceSeq int64,
) (model.CollabCatchupResponse, error) {
	if !model.Can(tc.Role, model.PermissionClassroomJoin) {
		return model.CollabCatchupResponse{}, collab.ErrCollabForbidden
	}
	ws, _, err := s.repo.GetWorkspaceAndSession(ctx, tc.TenantID, workspaceID)
	if err != nil {
		return model.CollabCatchupResponse{}, err
	}

	actor := collab.ActorContext{UserID: tc.UserID, Role: tc.Role}
	if err := collab.AuthorizeWorkspaceRead(actor, collab.WorkspaceDescriptor{
		Kind:          collab.WorkspaceKind(ws.WorkspaceKind),
		OwnerUserID:   ws.OwnerUserID,
		MemberUserIDs: ws.MemberUserIDs,
		Locked:        ws.Locked,
	}); err != nil {
		return model.CollabCatchupResponse{}, err
	}

	loadedWS, snap, tailOps, err := s.repo.GetWorkspaceCatchup(ctx, tc.TenantID, workspaceID, sinceSeq)
	if err != nil {
		return model.CollabCatchupResponse{}, err
	}
	if tailOps == nil {
		tailOps = []model.WhiteboardOp{}
	}
	return model.CollabCatchupResponse{
		Workspace:  loadedWS,
		Snapshot:   snap,
		TailOps:    tailOps,
		CurrentSeq: loadedWS.CurrentSeq,
	}, nil
}

func (s *CollabService) SubmitCommand(
	ctx context.Context,
	tc model.TenantContext,
	workspaceID uuid.UUID,
	input model.SubmitCollabCommandInput,
) (model.CollabCommandResult, error) {
	if !model.Can(tc.Role, model.PermissionClassroomJoin) {
		return model.CollabCommandResult{}, collab.ErrCollabForbidden
	}
	if strings.TrimSpace(input.Type) == "" {
		return model.CollabCommandResult{}, fmt.Errorf("%w: command type is required", ErrCollabInvalidInput)
	}
	cmdID := strings.TrimSpace(input.CommandID)
	if cmdID == "" {
		cmdID = uuid.NewString()
	}

	actor := collab.ActorContext{UserID: tc.UserID, Role: tc.Role}
	cmd := model.WhiteboardCommand{
		ID:      cmdID,
		Type:    strings.TrimSpace(input.Type),
		PageID:  strings.TrimSpace(input.PageID),
		Payload: input.Payload,
	}
	hlc := s.clock.Next()

	op, updatedWS, dedup, err := s.repo.RunWorkspaceCommandTx(
		ctx,
		tc.TenantID,
		workspaceID,
		tc.UserID,
		string(tc.Role),
		cmdID,
		hlc,
		func(sess model.WhiteboardSession, ws model.WhiteboardWorkspace) (model.WhiteboardCommand, *model.WhiteboardCommand, model.WhiteboardDocument, *int64, error) {
			if sess.Status == model.WhiteboardSessionEnded {
				return cmd, nil, model.WhiteboardDocument{}, nil, ErrCollabSessionEnded
			}

			normCmd, err := collab.AuthorizeWhiteboardCommand(
				actor,
				collab.CollaborationMode(sess.CollaborationMode),
				collab.WorkspaceDescriptor{
					Kind:          collab.WorkspaceKind(ws.WorkspaceKind),
					OwnerUserID:   ws.OwnerUserID,
					MemberUserIDs: ws.MemberUserIDs,
					Locked:        ws.Locked,
				},
				ws.Document,
				cmd,
			)
			if err != nil {
				return cmd, nil, model.WhiteboardDocument{}, nil, err
			}

			invCmd := collab.ComputeInverseCommand(ws.Document, normCmd)
			nextDoc, err := ApplyWhiteboardCommand(ws.Document, normCmd)
			if err != nil {
				return cmd, nil, model.WhiteboardDocument{}, nil, err
			}
			return normCmd, invCmd, nextDoc, nil, nil
		},
	)
	if err != nil {
		return model.CollabCommandResult{}, err
	}

	if !dedup {
		s.publishWorkspaceEvent(ctx, workspaceID, "workspace.op", map[string]any{
			"op": op,
		})
		if updatedWS.CurrentSeq-updatedWS.SnapshotSeq >= compactionOpThreshold && s.jobSvc != nil {
			_ = s.jobSvc.EnqueueCollabCompaction(ctx, tc.TenantID, workspaceID)
		}
	}

	return model.CollabCommandResult{
		Op:           op,
		Deduplicated: dedup,
		CurrentSeq:   updatedWS.CurrentSeq,
		Document:     updatedWS.Document,
	}, nil
}

func (s *CollabService) UndoWorkspace(
	ctx context.Context,
	tc model.TenantContext,
	workspaceID uuid.UUID,
	input model.CollabUndoInput,
) (model.CollabCommandResult, error) {
	if !model.Can(tc.Role, model.PermissionClassroomJoin) {
		return model.CollabCommandResult{}, collab.ErrCollabForbidden
	}

	scope := strings.TrimSpace(input.Scope)
	if scope == "" {
		scope = "individual"
	}
	var actorFilter *uuid.UUID
	if scope == "global" {
		if !model.Can(tc.Role, model.PermissionClassroomHost) {
			return model.CollabCommandResult{}, collab.ErrCollabForbidden
		}
	} else {
		uid := tc.UserID
		actorFilter = &uid
	}

	actor := collab.ActorContext{UserID: tc.UserID, Role: tc.Role}
	hlc := s.clock.Next()
	undoCmdID := uuid.NewString()

	op, updatedWS, _, err := s.repo.RunWorkspaceCommandTx(
		ctx,
		tc.TenantID,
		workspaceID,
		tc.UserID,
		string(tc.Role),
		"",
		hlc,
		func(sess model.WhiteboardSession, ws model.WhiteboardWorkspace) (model.WhiteboardCommand, *model.WhiteboardCommand, model.WhiteboardDocument, *int64, error) {
			if sess.Status == model.WhiteboardSessionEnded {
				return model.WhiteboardCommand{}, nil, model.WhiteboardDocument{}, nil, ErrCollabSessionEnded
			}

			targetOp, err := s.repo.FindLatestUndoableOp(ctx, tc.TenantID, workspaceID, actorFilter)
			if err != nil {
				return model.WhiteboardCommand{}, nil, model.WhiteboardDocument{}, nil, err
			}
			if targetOp.InverseCmd == nil {
				return model.WhiteboardCommand{}, nil, model.WhiteboardDocument{}, nil, repository.ErrCollabNothingToUndo
			}

			invCmd := *targetOp.InverseCmd
			invCmd.ID = undoCmdID

			normInv, err := collab.AuthorizeWhiteboardCommand(
				actor,
				collab.CollaborationMode(sess.CollaborationMode),
				collab.WorkspaceDescriptor{
					Kind:          collab.WorkspaceKind(ws.WorkspaceKind),
					OwnerUserID:   ws.OwnerUserID,
					MemberUserIDs: ws.MemberUserIDs,
					Locked:        ws.Locked,
				},
				ws.Document,
				invCmd,
			)
			if err != nil {
				return model.WhiteboardCommand{}, nil, model.WhiteboardDocument{}, nil, err
			}

			nextDoc, err := ApplyWhiteboardCommand(ws.Document, normInv)
			if err != nil {
				return model.WhiteboardCommand{}, nil, model.WhiteboardDocument{}, nil, err
			}
			targetSeq := targetOp.Seq
			return normInv, nil, nextDoc, &targetSeq, nil
		},
	)
	if err != nil {
		return model.CollabCommandResult{}, err
	}

	s.publishWorkspaceEvent(ctx, workspaceID, "workspace.op", map[string]any{
		"op":          op,
		"undo_scope":  scope,
		"reverted_op": op.Seq,
	})

	return model.CollabCommandResult{
		Op:           op,
		Deduplicated: false,
		CurrentSeq:   updatedWS.CurrentSeq,
		Document:     updatedWS.Document,
	}, nil
}

func (s *CollabService) BroadcastEphemeral(
	ctx context.Context,
	tc model.TenantContext,
	workspaceID uuid.UUID,
	input model.CollabEphemeralInput,
) error {
	if !model.Can(tc.Role, model.PermissionClassroomJoin) {
		return collab.ErrCollabForbidden
	}
	if input.Kind != "cursor" && input.Kind != "ink_preview" && input.Kind != "text_focus" {
		return fmt.Errorf("%w: invalid ephemeral kind", ErrCollabInvalidInput)
	}

	ws, sess, err := s.repo.GetWorkspaceAndSession(ctx, tc.TenantID, workspaceID)
	if err != nil {
		return err
	}
	if sess.Status == model.WhiteboardSessionEnded {
		return ErrCollabSessionEnded
	}

	actor := collab.ActorContext{UserID: tc.UserID, Role: tc.Role}
	if err := collab.AuthorizeWorkspaceRead(actor, collab.WorkspaceDescriptor{
		Kind:          collab.WorkspaceKind(ws.WorkspaceKind),
		OwnerUserID:   ws.OwnerUserID,
		MemberUserIDs: ws.MemberUserIDs,
		Locked:        ws.Locked,
	}); err != nil {
		return err
	}

	if !actor.IsTeacherOrAdmin() && (input.Kind == "ink_preview" || input.Kind == "text_focus") {
		mode := collab.CollaborationMode(sess.CollaborationMode)
		if ws.Locked || mode == collab.ModeTeacherOnly || mode == collab.ModeLearnerViewOnly {
			return collab.ErrCollabForbidden
		}
	}

	s.publishWorkspaceEvent(ctx, workspaceID, "workspace.ephemeral", map[string]any{
		"user_id": tc.UserID,
		"kind":    input.Kind,
		"page_id": input.PageID,
		"payload": input.Payload,
		"ts":      time.Now().UTC().UnixMilli(),
	})
	return nil
}

func (s *CollabService) CompactWorkspace(ctx context.Context, tenantID, workspaceID uuid.UUID) error {
	seq, err := s.repo.CompactWorkspaceSnapshot(ctx, tenantID, workspaceID)
	if err != nil {
		return err
	}
	if s.logger != nil {
		s.logger.Info().
			Str("workspace_id", workspaceID.String()).
			Int64("snapshot_seq", seq).
			Msg("compacted collaboration workspace snapshot")
	}
	return nil
}

func (s *CollabService) BroadcastBoardActivityEvent(ctx context.Context, tenantID, boardID uuid.UUID, eventType string, payload any) {
	if s == nil || s.centrifugo == nil || !s.centrifugo.Enabled() {
		return
	}
	sessionIDs, err := s.repo.ListActiveSessionIDsByBoard(ctx, tenantID, boardID)
	if err != nil || len(sessionIDs) == 0 {
		return
	}
	for _, sid := range sessionIDs {
		s.publishSessionEvent(ctx, sid, eventType, payload)
	}
}

func (s *CollabService) publishSessionEvent(ctx context.Context, sessionID uuid.UUID, eventType string, payload any) {
	if s.centrifugo == nil || !s.centrifugo.Enabled() {
		return
	}
	err := s.centrifugo.Publish(ctx, SessionChannel(sessionID), map[string]any{
		"type":    eventType,
		"payload": payload,
	})
	if err != nil && s.logger != nil {
		s.logger.Warn().Err(err).Str("session_id", sessionID.String()).Str("event", eventType).Msg("centrifugo session publish failed")
	}
}

func (s *CollabService) publishWorkspaceEvent(ctx context.Context, workspaceID uuid.UUID, eventType string, payload any) {
	if s.centrifugo == nil || !s.centrifugo.Enabled() {
		return
	}
	err := s.centrifugo.Publish(ctx, WorkspaceChannel(workspaceID), map[string]any{
		"type":    eventType,
		"payload": payload,
	})
	if err != nil && s.logger != nil {
		s.logger.Warn().Err(err).Str("workspace_id", workspaceID.String()).Str("event", eventType).Msg("centrifugo workspace publish failed")
	}
}

func (s *CollabService) resolveDocumentResourceAvailability(ctx context.Context, tenantID uuid.UUID, doc model.WhiteboardDocument) map[string]model.ResourceRefInfo {
	out := make(map[string]model.ResourceRefInfo)
	if s.resourceRepo == nil {
		return out
	}
	seen := make(map[uuid.UUID]struct{})
	ids := make([]uuid.UUID, 0)
	for _, page := range doc.Pages {
		for _, obj := range page.Objects {
			if obj.Type != model.WhiteboardObjResourceObject {
				continue
			}
			var rp model.ResourceObjectPayload
			if err := json.Unmarshal(obj.Payload, &rp); err != nil || rp.ResourceID == uuid.Nil {
				continue
			}
			if _, ok := seen[rp.ResourceID]; !ok {
				seen[rp.ResourceID] = struct{}{}
				ids = append(ids, rp.ResourceID)
			}
		}
	}
	if len(ids) == 0 {
		return out
	}
	found, err := s.resourceRepo.GetReadyByIDs(ctx, tenantID, ids)
	if err != nil {
		return out
	}
	for _, id := range ids {
		if res, ok := found[id]; ok {
			out[id.String()] = model.ResourceRefInfo{
				ID:                res.ID,
				Filename:          res.Filename,
				ContentType:       res.ContentType,
				SizeBytes:         res.SizeBytes,
				MalwareScanStatus: res.MalwareScanStatus,
				Available:         res.Status == model.ResourceStatusReady,
			}
		} else {
			out[id.String()] = model.ResourceRefInfo{ID: id, Available: false}
		}
	}
	return out
}
