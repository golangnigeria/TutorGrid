package service

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/big"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/rs/zerolog"

	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/realtime"
	"github.com/tutorgrid/tutorgrid/internal/repository"
)

const joinCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

type ActivityService struct {
	repo           *repository.ActivityRepository
	whiteboardRepo *repository.WhiteboardRepository
	resourceRepo   *repository.ResourceRepository
	collabSvc      *CollabService
	centrifugo     *realtime.CentrifugoClient
	logger         *zerolog.Logger
}

func NewActivityService(
	repo *repository.ActivityRepository,
	whiteboardRepo *repository.WhiteboardRepository,
	logger *zerolog.Logger,
) *ActivityService {
	return &ActivityService{
		repo:           repo,
		whiteboardRepo: whiteboardRepo,
		logger:         logger,
	}
}

func (s *ActivityService) SetCollabService(collabSvc *CollabService) {
	s.collabSvc = collabSvc
}

func (s *ActivityService) SetResourceRepository(resourceRepo *repository.ResourceRepository) {
	s.resourceRepo = resourceRepo
}

func (s *ActivityService) SetCentrifugo(centrifugo *realtime.CentrifugoClient) {
	s.centrifugo = centrifugo
}

func ActivityRunChannel(runID uuid.UUID) string {
	return "collab:activity_run." + runID.String()
}

func generateJoinCode() string {
	b := make([]byte, 6)
	max := big.NewInt(int64(len(joinCodeAlphabet)))
	for i := range b {
		n, err := rand.Int(rand.Reader, max)
		if err != nil {
			b[i] = joinCodeAlphabet[i%len(joinCodeAlphabet)]
			continue
		}
		b[i] = joinCodeAlphabet[n.Int64()]
	}
	return string(b)
}

func (s *ActivityService) publishRunEvent(ctx context.Context, runID uuid.UUID, eventType string, payload any) {
	if s.centrifugo == nil {
		return
	}
	if err := s.centrifugo.Publish(ctx, ActivityRunChannel(runID), map[string]any{
		"type":    eventType,
		"payload": payload,
	}); err != nil && s.logger != nil {
		s.logger.Warn().Err(err).Str("run_id", runID.String()).Str("event", eventType).Msg("failed to publish activity run event")
	}
}

func (s *ActivityService) notifyBoardRunChanged(ctx context.Context, tenantID uuid.UUID, run model.ActivityRun, event string) {
	payload := map[string]any{
		"run_id":           run.ID,
		"host_object_id":   run.HostObjectID,
		"state":            run.State,
		"interaction_mode": run.InteractionMode,
	}
	if s.collabSvc != nil && run.HostType == model.ActivityHostWhiteboard && run.HostID != nil && *run.HostID != uuid.Nil {
		s.collabSvc.BroadcastBoardActivityEvent(ctx, tenantID, *run.HostID, event, payload)
	}
	s.publishRunEvent(ctx, run.ID, event, map[string]any{"run": run})
}

func canEditActivity(tc model.TenantContext, a model.Activity) bool {
	return isWorkspaceAdmin(tc.Role) || a.CreatedByUserID == tc.UserID
}

func canManageRun(tc model.TenantContext, r model.ActivityRun) bool {
	return isWorkspaceAdmin(tc.Role) || (model.Can(tc.Role, model.PermissionLessonAuthor) && r.LaunchedByUserID == tc.UserID)
}

func canParticipantSubmit(tc model.TenantContext, r model.ActivityRun) bool {
	if canManageRun(tc, r) {
		return true
	}
	switch r.InteractionMode {
	case model.InteractionAllLearners:
		return true
	case model.InteractionSelectedLearners:
		for _, id := range r.AllowedParticipantIDs {
			if id == tc.UserID {
				return true
			}
		}
		return false
	default:
		return false
	}
}

func (s *ActivityService) verifyConfigResources(ctx context.Context, tenantID uuid.UUID, actType model.ActivityType, cfgRaw json.RawMessage) error {
	if actType != model.ActivityTypeDiagramLabel || s.resourceRepo == nil {
		return nil
	}
	var cfg model.DiagramLabelConfig
	if err := json.Unmarshal(cfgRaw, &cfg); err != nil {
		return nil
	}
	if cfg.BackgroundResourceID == nil || *cfg.BackgroundResourceID == uuid.Nil {
		return nil
	}
	readyMap, err := s.resourceRepo.GetReadyByIDs(ctx, tenantID, []uuid.UUID{*cfg.BackgroundResourceID})
	if err != nil {
		return err
	}
	res, ok := readyMap[*cfg.BackgroundResourceID]
	if !ok || !strings.HasPrefix(strings.ToLower(res.ContentType), "image/") {
		return fmt.Errorf("%w: background_resource_id must reference a ready image resource in your workspace", ErrInvalidActivityInput)
	}
	return nil
}

// --- Authoring & Library Lifecycle ---

func (s *ActivityService) CreateActivity(
	ctx context.Context,
	tc model.TenantContext,
	in model.CreateActivityInput,
) (model.ActivityDetail, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.ActivityDetail{}, ErrActivityForbidden
	}
	title, desc, subj, grade, density, err := ValidateAndNormalizeActivityMeta(
		in.Title, in.Description, in.Subject, in.GradeBand, in.DensityMode,
	)
	if err != nil {
		return model.ActivityDetail{}, err
	}
	cleanConfig, err := ValidateActivityConfig(in.ActivityType, in.Config)
	if err != nil {
		return model.ActivityDetail{}, err
	}
	if err := s.verifyConfigResources(ctx, tc.TenantID, in.ActivityType, cleanConfig); err != nil {
		return model.ActivityDetail{}, err
	}

	created, err := s.repo.CreateActivity(ctx, tc, model.Activity{
		ID:            uuid.New(),
		Title:         title,
		Description:   desc,
		ActivityType:  in.ActivityType,
		Subject:       subj,
		GradeBand:     grade,
		DensityMode:   density,
		SchemaVersion: 1,
		Config:        cleanConfig,
	})
	if err != nil {
		return model.ActivityDetail{}, err
	}
	return model.ActivityDetail{Activity: created, CanEdit: true}, nil
}

func (s *ActivityService) ListActivities(
	ctx context.Context,
	tc model.TenantContext,
	filter model.ListActivitiesFilter,
) ([]model.ActivityDetail, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return nil, ErrActivityForbidden
	}
	items, err := s.repo.ListActivities(ctx, tc, filter, isWorkspaceAdmin(tc.Role))
	if err != nil {
		return nil, err
	}
	out := make([]model.ActivityDetail, 0, len(items))
	for _, a := range items {
		out = append(out, model.ActivityDetail{
			Activity: a,
			CanEdit:  canEditActivity(tc, a),
		})
	}
	return out, nil
}

func (s *ActivityService) GetActivity(
	ctx context.Context,
	tc model.TenantContext,
	activityID uuid.UUID,
) (model.ActivityDetail, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.ActivityDetail{}, ErrActivityForbidden
	}
	act, err := s.repo.GetActivity(ctx, tc.TenantID, activityID)
	if err != nil {
		return model.ActivityDetail{}, err
	}
	editable := canEditActivity(tc, act)
	if !editable {
		if act.LatestPublishedVersionID == nil || act.Status == model.ActivityStatusArchived {
			return model.ActivityDetail{}, repository.ErrActivityNotFound
		}
		_, snap, err := s.repo.GetVersionByID(ctx, tc.TenantID, *act.LatestPublishedVersionID)
		if err != nil {
			return model.ActivityDetail{}, err
		}
		act.Title = snap.Title
		act.Description = snap.Description
		act.Subject = snap.Subject
		act.GradeBand = snap.GradeBand
		act.DensityMode = snap.DensityMode
		act.Config = snap.Config
	}
	return model.ActivityDetail{Activity: act, CanEdit: editable}, nil
}

func (s *ActivityService) SaveDraft(
	ctx context.Context,
	tc model.TenantContext,
	activityID uuid.UUID,
	in model.SaveActivityDraftInput,
) (model.ActivityDetail, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.ActivityDetail{}, ErrActivityForbidden
	}
	if in.ExpectedDraftRevision < 1 {
		return model.ActivityDetail{}, fmt.Errorf("%w: expected_draft_revision must be >= 1", ErrInvalidActivityInput)
	}
	existing, err := s.repo.GetActivity(ctx, tc.TenantID, activityID)
	if err != nil {
		return model.ActivityDetail{}, err
	}
	if !canEditActivity(tc, existing) {
		return model.ActivityDetail{}, ErrActivityForbidden
	}

	title, desc, subj, grade, density, err := ValidateAndNormalizeActivityMeta(
		in.Title, in.Description, in.Subject, in.GradeBand, in.DensityMode,
	)
	if err != nil {
		return model.ActivityDetail{}, err
	}
	cleanConfig, err := ValidateActivityConfig(existing.ActivityType, in.Config)
	if err != nil {
		return model.ActivityDetail{}, err
	}
	if err := s.verifyConfigResources(ctx, tc.TenantID, existing.ActivityType, cleanConfig); err != nil {
		return model.ActivityDetail{}, err
	}

	updated, err := s.repo.SaveDraft(ctx, tc, activityID, in.ExpectedDraftRevision, model.Activity{
		Title:       title,
		Description: desc,
		Subject:     subj,
		GradeBand:   grade,
		DensityMode: density,
		Config:      cleanConfig,
	})
	if err != nil {
		return model.ActivityDetail{}, err
	}
	return model.ActivityDetail{Activity: updated, CanEdit: true}, nil
}

func (s *ActivityService) PublishActivity(
	ctx context.Context,
	tc model.TenantContext,
	activityID uuid.UUID,
	in model.PublishActivityInput,
) (model.Activity, model.ActivityVersionSummary, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.Activity{}, model.ActivityVersionSummary{}, ErrActivityForbidden
	}
	existing, err := s.repo.GetActivity(ctx, tc.TenantID, activityID)
	if err != nil {
		return model.Activity{}, model.ActivityVersionSummary{}, err
	}
	if !canEditActivity(tc, existing) {
		return model.Activity{}, model.ActivityVersionSummary{}, ErrActivityForbidden
	}
	summary := strings.TrimSpace(in.ChangeSummary)
	if utf8.RuneCountInString(summary) > 500 {
		return model.Activity{}, model.ActivityVersionSummary{}, fmt.Errorf("%w: change_summary exceeds 500 chars", ErrInvalidActivityInput)
	}
	snap := model.ActivitySnapshot{
		Title:         existing.Title,
		Description:   existing.Description,
		ActivityType:  existing.ActivityType,
		Subject:       existing.Subject,
		GradeBand:     existing.GradeBand,
		DensityMode:   existing.DensityMode,
		SchemaVersion: existing.SchemaVersion,
		Config:        existing.Config,
	}
	return s.repo.PublishVersion(ctx, tc, activityID, in.ExpectedDraftRevision, summary, snap)
}

func (s *ActivityService) ListVersions(
	ctx context.Context,
	tc model.TenantContext,
	activityID uuid.UUID,
) ([]model.ActivityVersionSummary, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return nil, ErrActivityForbidden
	}
	if _, err := s.GetActivity(ctx, tc, activityID); err != nil {
		return nil, err
	}
	return s.repo.ListVersions(ctx, tc.TenantID, activityID)
}

func (s *ActivityService) GetVersion(
	ctx context.Context,
	tc model.TenantContext,
	activityID uuid.UUID,
	versionNumber int,
) (model.ActivityVersionDetail, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.ActivityVersionDetail{}, ErrActivityForbidden
	}
	if versionNumber < 1 {
		return model.ActivityVersionDetail{}, repository.ErrActivityVersionNotFound
	}
	if _, err := s.GetActivity(ctx, tc, activityID); err != nil {
		return model.ActivityVersionDetail{}, err
	}
	ver, snap, err := s.repo.GetVersionByNumber(ctx, tc.TenantID, activityID, versionNumber)
	if err != nil {
		return model.ActivityVersionDetail{}, err
	}
	return model.ActivityVersionDetail{Version: ver, Snapshot: snap}, nil
}

func (s *ActivityService) RestoreVersionToDraft(
	ctx context.Context,
	tc model.TenantContext,
	activityID uuid.UUID,
	versionNumber int,
	expectedDraftRevision int,
) (model.ActivityDetail, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.ActivityDetail{}, ErrActivityForbidden
	}
	if expectedDraftRevision < 1 {
		return model.ActivityDetail{}, fmt.Errorf("%w: expected_draft_revision must be >= 1", ErrInvalidActivityInput)
	}
	existing, err := s.repo.GetActivity(ctx, tc.TenantID, activityID)
	if err != nil {
		return model.ActivityDetail{}, err
	}
	if !canEditActivity(tc, existing) {
		return model.ActivityDetail{}, ErrActivityForbidden
	}
	_, snap, err := s.repo.GetVersionByNumber(ctx, tc.TenantID, activityID, versionNumber)
	if err != nil {
		return model.ActivityDetail{}, err
	}
	updated, err := s.repo.SaveDraft(ctx, tc, activityID, expectedDraftRevision, model.Activity{
		Title:       snap.Title,
		Description: snap.Description,
		Subject:     snap.Subject,
		GradeBand:   snap.GradeBand,
		DensityMode: snap.DensityMode,
		Config:      snap.Config,
	})
	if err != nil {
		return model.ActivityDetail{}, err
	}
	return model.ActivityDetail{Activity: updated, CanEdit: true}, nil
}

func (s *ActivityService) DuplicateActivity(
	ctx context.Context,
	tc model.TenantContext,
	activityID uuid.UUID,
) (model.ActivityDetail, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.ActivityDetail{}, ErrActivityForbidden
	}
	src, err := s.GetActivity(ctx, tc, activityID)
	if err != nil {
		return model.ActivityDetail{}, err
	}
	newTitle := strings.TrimSpace(src.Activity.Title) + " (Copy)"
	if utf8.RuneCountInString(newTitle) > MaxActivityTitleLen {
		r := []rune(src.Activity.Title)
		newTitle = string(r[:MaxActivityTitleLen-7]) + " (Copy)"
	}
	created, err := s.repo.CreateActivity(ctx, tc, model.Activity{
		ID:            uuid.New(),
		Title:         newTitle,
		Description:   src.Activity.Description,
		ActivityType:  src.Activity.ActivityType,
		Subject:       src.Activity.Subject,
		GradeBand:     src.Activity.GradeBand,
		DensityMode:   src.Activity.DensityMode,
		SchemaVersion: src.Activity.SchemaVersion,
		Config:        src.Activity.Config,
	})
	if err != nil {
		return model.ActivityDetail{}, err
	}
	return model.ActivityDetail{Activity: created, CanEdit: true}, nil
}

func (s *ActivityService) ArchiveActivity(ctx context.Context, tc model.TenantContext, activityID uuid.UUID) (model.Activity, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.Activity{}, ErrActivityForbidden
	}
	existing, err := s.repo.GetActivity(ctx, tc.TenantID, activityID)
	if err != nil {
		return model.Activity{}, err
	}
	if !canEditActivity(tc, existing) {
		return model.Activity{}, ErrActivityForbidden
	}
	return s.repo.SetActivityStatus(ctx, tc, activityID, model.ActivityStatusArchived)
}

func (s *ActivityService) UnarchiveActivity(ctx context.Context, tc model.TenantContext, activityID uuid.UUID) (model.Activity, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.Activity{}, ErrActivityForbidden
	}
	existing, err := s.repo.GetActivity(ctx, tc.TenantID, activityID)
	if err != nil {
		return model.Activity{}, err
	}
	if !canEditActivity(tc, existing) {
		return model.Activity{}, ErrActivityForbidden
	}
	nextStatus := model.ActivityStatusDraft
	if existing.LatestPublishedVersionNumber > 0 {
		nextStatus = model.ActivityStatusPublished
	}
	return s.repo.SetActivityStatus(ctx, tc, activityID, nextStatus)
}

func (s *ActivityService) DeleteActivity(ctx context.Context, tc model.TenantContext, activityID uuid.UUID) error {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return ErrActivityForbidden
	}
	existing, err := s.repo.GetActivity(ctx, tc.TenantID, activityID)
	if err != nil {
		return err
	}
	if !canEditActivity(tc, existing) {
		return ErrActivityForbidden
	}
	if existing.LatestPublishedVersionNumber > 0 {
		return fmt.Errorf("%w: published activities must be archived instead of deleted", ErrInvalidActivityInput)
	}
	return s.repo.DeleteUnpublishedActivity(ctx, tc.TenantID, activityID)
}

// --- Live Game Run Engine (Classic Focus, Live Arena, Mastery Summit) ---

func (s *ActivityService) LaunchRun(
	ctx context.Context,
	tc model.TenantContext,
	in model.LaunchActivityRunInput,
) (model.ActivityRunDetail, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.ActivityRunDetail{}, ErrActivityForbidden
	}
	if in.ActivityID == uuid.Nil {
		return model.ActivityRunDetail{}, fmt.Errorf("%w: activity_id is required", ErrInvalidActivityInput)
	}
	if !in.HostType.Valid() {
		return model.ActivityRunDetail{}, fmt.Errorf("%w: invalid host_type %q", ErrInvalidActivityInput, in.HostType)
	}
	if in.HostType == model.ActivityHostWhiteboard {
		if in.HostID == nil || *in.HostID == uuid.Nil {
			return model.ActivityRunDetail{}, fmt.Errorf("%w: host_id (board_id) is required for whiteboard runs", ErrInvalidActivityInput)
		}
		if s.whiteboardRepo != nil {
			if _, err := s.whiteboardRepo.GetBoardSummary(ctx, tc.TenantID, *in.HostID); err != nil {
				if errors.Is(err, repository.ErrWhiteboardNotFound) {
					return model.ActivityRunDetail{}, fmt.Errorf("%w: host whiteboard not found", ErrInvalidActivityInput)
				}
				return model.ActivityRunDetail{}, err
			}
		}
	}

	mode := in.InteractionMode
	if mode == "" {
		mode = model.InteractionAllLearners
	}
	if !mode.Valid() {
		return model.ActivityRunDetail{}, fmt.Errorf("%w: invalid interaction_mode %q", ErrInvalidActivityInput, mode)
	}

	gameplayMode := in.GameplayMode
	if gameplayMode == "" {
		gameplayMode = model.GameplayClassicFocus
	}
	if !gameplayMode.Valid() {
		return model.ActivityRunDetail{}, fmt.Errorf("%w: invalid gameplay_mode %q", ErrInvalidActivityInput, gameplayMode)
	}

	pacingMode := in.PacingMode
	if pacingMode == "" {
		pacingMode = model.PacingSelfPaced
	}
	if !pacingMode.Valid() {
		return model.ActivityRunDetail{}, fmt.Errorf("%w: invalid pacing_mode %q", ErrInvalidActivityInput, pacingMode)
	}

	masteryGoal := in.MasteryGoalPercent
	if masteryGoal == 0 {
		masteryGoal = 80
	}
	if masteryGoal < 50 || masteryGoal > 100 {
		return model.ActivityRunDetail{}, fmt.Errorf("%w: mastery_goal_percent must be between 50 and 100", ErrInvalidActivityInput)
	}
	if in.TimeLimitSeconds < 0 || in.TimeLimitSeconds > 3600 {
		return model.ActivityRunDetail{}, fmt.Errorf("%w: time_limit_seconds must be between 0 and 3600", ErrInvalidActivityInput)
	}

	act, err := s.repo.GetActivity(ctx, tc.TenantID, in.ActivityID)
	if err != nil {
		return model.ActivityRunDetail{}, err
	}

	var verID *uuid.UUID
	title := act.Title
	density := act.DensityMode
	configSnap := act.Config

	if in.ActivityVersionID != nil && *in.ActivityVersionID != uuid.Nil {
		ver, snap, err := s.repo.GetVersionByID(ctx, tc.TenantID, *in.ActivityVersionID)
		if err != nil {
			return model.ActivityRunDetail{}, err
		}
		if ver.ActivityID != act.ID {
			return model.ActivityRunDetail{}, fmt.Errorf("%w: version does not belong to activity", ErrInvalidActivityInput)
		}
		verID = &ver.ID
		title = snap.Title
		density = snap.DensityMode
		configSnap = snap.Config
	} else if !canEditActivity(tc, act) {
		if act.LatestPublishedVersionID == nil {
			return model.ActivityRunDetail{}, repository.ErrActivityNotFound
		}
		ver, snap, err := s.repo.GetVersionByID(ctx, tc.TenantID, *act.LatestPublishedVersionID)
		if err != nil {
			return model.ActivityRunDetail{}, err
		}
		verID = &ver.ID
		title = snap.Title
		density = snap.DensityMode
		configSnap = snap.Config
	}

	state := model.ActivityRunReady
	var startedAt *time.Time
	if in.StartImmediately {
		state = model.ActivityRunActive
		now := time.Now().UTC()
		startedAt = &now
	}

	powerupsEnabled := in.PowerUpsEnabled
	showLeaderboard := in.ShowLeaderboard
	if gameplayMode == model.GameplayClassicFocus {
		powerupsEnabled = false
	}

	run, err := s.repo.CreateRun(ctx, tc, model.ActivityRun{
		ID:                    uuid.New(),
		ActivityID:            act.ID,
		ActivityVersionID:     verID,
		HostType:              in.HostType,
		HostID:                in.HostID,
		HostObjectID:          in.HostObjectID,
		ActivityType:          act.ActivityType,
		Title:                 title,
		DensityMode:           density,
		State:                 state,
		InteractionMode:       mode,
		AllowedParticipantIDs: in.AllowedParticipantIDs,
		GameplayMode:          gameplayMode,
		PacingMode:            pacingMode,
		MasteryGoalPercent:    masteryGoal,
		PowerUpsEnabled:       powerupsEnabled,
		ShowLeaderboard:       showLeaderboard,
		TimeLimitSeconds:      in.TimeLimitSeconds,
		CurrentStepIndex:      0,
		JoinCode:              generateJoinCode(),
		ConfigSnapshot:        configSnap,
		StartedAt:             startedAt,
	})
	if err != nil {
		return model.ActivityRunDetail{}, err
	}

	s.notifyBoardRunChanged(ctx, tc.TenantID, run, "activity.run_launched")

	steps, _ := ExtractActivitySteps(run.ActivityType, run.ConfigSnapshot)
	return model.ActivityRunDetail{
		Run:          run,
		CanManage:    true,
		CanSubmit:    true,
		MyResponses:  []model.ActivityResponseRecord{},
		Participants: []model.ActivityRunParticipant{},
		Heatmap:      buildActivityHeatmap(steps, nil),
		TotalSteps:   len(steps),
	}, nil
}

func (s *ActivityService) ListHostRuns(
	ctx context.Context,
	tc model.TenantContext,
	hostType model.ActivityHostType,
	hostID uuid.UUID,
	hostObjectID *uuid.UUID,
) ([]model.ActivityRun, error) {
	if !hostType.Valid() || hostID == uuid.Nil {
		return nil, fmt.Errorf("%w: valid host_type and host_id required", ErrInvalidActivityInput)
	}
	runs, err := s.repo.ListRunsByHost(ctx, tc.TenantID, hostType, hostID, hostObjectID)
	if err != nil {
		return nil, err
	}
	return redactRunsForRole(tc, runs), nil
}

func (s *ActivityService) ListActiveTenantRuns(
	ctx context.Context,
	tc model.TenantContext,
) ([]model.ActivityRun, error) {
	runs, err := s.repo.ListActiveTenantRuns(ctx, tc.TenantID)
	if err != nil {
		return nil, err
	}
	return redactRunsForRole(tc, runs), nil
}

func (s *ActivityService) GetRunByJoinCode(
	ctx context.Context,
	tc model.TenantContext,
	joinCode string,
) (model.ActivityRunDetail, error) {
	clean := strings.ToUpper(strings.TrimSpace(joinCode))
	if len(clean) < 4 || len(clean) > 12 {
		return model.ActivityRunDetail{}, fmt.Errorf("%w: invalid join code", ErrInvalidActivityInput)
	}
	run, err := s.repo.GetRunByJoinCode(ctx, tc.TenantID, clean)
	if err != nil {
		return model.ActivityRunDetail{}, err
	}
	return s.GetRunDetail(ctx, tc, run.ID)
}

func redactRunsForRole(tc model.TenantContext, runs []model.ActivityRun) []model.ActivityRun {
	if model.Can(tc.Role, model.PermissionLessonAuthor) {
		return runs
	}
	for i := range runs {
		reveal := runs[i].State == model.ActivityRunReviewing
		if redacted, rErr := RedactActivityConfigForLearner(runs[i].ActivityType, runs[i].ConfigSnapshot, reveal); rErr == nil {
			runs[i].ConfigSnapshot = redacted
		}
	}
	return runs
}

func buildActivityHeatmap(steps []ActivityStepDescriptor, participants []model.ActivityRunParticipant) []model.ActivityItemHeatmap {
	out := make([]model.ActivityItemHeatmap, 0, len(steps))
	for _, st := range steps {
		attempts := 0
		correct := 0
		for _, p := range participants {
			if ok, attempted := p.StepOutcomes[st.ID]; attempted {
				attempts++
				if ok {
					correct++
				}
			}
		}
		pct := 0
		if attempts > 0 {
			pct = int(math.Round(float64(correct) * 100.0 / float64(attempts)))
		}
		out = append(out, model.ActivityItemHeatmap{
			StepID:       st.ID,
			Label:        st.Label,
			Attempts:     attempts,
			CorrectCount: correct,
			AccuracyPct:  pct,
		})
	}
	return out
}

func (s *ActivityService) GetRunDetail(
	ctx context.Context,
	tc model.TenantContext,
	runID uuid.UUID,
) (model.ActivityRunDetail, error) {
	run, err := s.repo.GetRun(ctx, tc.TenantID, runID)
	if err != nil {
		return model.ActivityRunDetail{}, err
	}
	steps, _ := ExtractActivitySteps(run.ActivityType, run.ConfigSnapshot)
	manage := canManageRun(tc, run)

	if !manage {
		reveal := run.State == model.ActivityRunReviewing
		redacted, rErr := RedactActivityConfigForLearner(run.ActivityType, run.ConfigSnapshot, reveal)
		if rErr != nil {
			return model.ActivityRunDetail{}, rErr
		}
		run.ConfigSnapshot = redacted
	} else {
		// Still populate convenience label_bank / shuffled cards for teacher preview
		if enriched, eErr := RedactActivityConfigForLearner(run.ActivityType, run.ConfigSnapshot, true); eErr == nil {
			run.ConfigSnapshot = enriched
		}
	}

	myResps, err := s.repo.ListRunResponses(ctx, tc.TenantID, runID, &tc.UserID)
	if err != nil {
		return model.ActivityRunDetail{}, err
	}
	myPart, _ := s.repo.GetRunParticipant(ctx, tc.TenantID, runID, tc.UserID)

	var participants []model.ActivityRunParticipant
	var heatmap []model.ActivityItemHeatmap
	if manage || run.ShowLeaderboard || run.GameplayMode == model.GameplayMasterySummit || run.State == model.ActivityRunReviewing {
		if list, lErr := s.repo.ListRunParticipants(ctx, tc.TenantID, runID); lErr == nil {
			participants = list
		}
	}
	if manage || run.State == model.ActivityRunReviewing {
		heatmap = buildActivityHeatmap(steps, participants)
	}

	count := len(myResps)
	if manage {
		if total, cErr := s.repo.CountRunResponses(ctx, tc.TenantID, runID); cErr == nil {
			count = total
		}
	}
	return model.ActivityRunDetail{
		Run:           run,
		CanManage:     manage,
		CanSubmit:     run.State == model.ActivityRunActive && canParticipantSubmit(tc, run),
		MyResponses:   myResps,
		MyParticipant: myPart,
		Participants:  participants,
		Heatmap:       heatmap,
		ResponseCount: count,
		TotalSteps:    len(steps),
	}, nil
}

func (s *ActivityService) MintRunTokens(
	ctx context.Context,
	tc model.TenantContext,
	runID uuid.UUID,
) (model.ActivityRunTokensResponse, error) {
	if !model.Can(tc.Role, model.PermissionClassroomJoin) {
		return model.ActivityRunTokensResponse{}, ErrActivityForbidden
	}
	if s.centrifugo == nil {
		return model.ActivityRunTokensResponse{}, fmt.Errorf("centrifugo client is not configured")
	}
	if _, err := s.repo.GetRun(ctx, tc.TenantID, runID); err != nil {
		return model.ActivityRunTokensResponse{}, err
	}

	ttl := 15 * time.Minute
	info := map[string]any{
		"role":      string(tc.Role),
		"tenant_id": tc.TenantID.String(),
	}
	connToken, err := s.centrifugo.MintConnectionToken(tc.UserID.String(), info, ttl)
	if err != nil {
		return model.ActivityRunTokensResponse{}, err
	}
	ch := ActivityRunChannel(runID)
	subToken, err := s.centrifugo.MintSubscriptionToken(tc.UserID.String(), ch, info, ttl)
	if err != nil {
		return model.ActivityRunTokensResponse{}, err
	}
	return model.ActivityRunTokensResponse{
		WSURL:            s.centrifugo.WSURL(),
		ConnectionToken:  connToken,
		RunChannel:       ch,
		RunToken:         subToken,
		ExpiresInSeconds: int(ttl.Seconds()),
	}, nil
}

func (s *ActivityService) TransitionRunState(
	ctx context.Context,
	tc model.TenantContext,
	runID uuid.UUID,
	target model.ActivityRunState,
) (model.ActivityRun, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.ActivityRun{}, ErrActivityForbidden
	}
	existing, err := s.repo.GetRun(ctx, tc.TenantID, runID)
	if err != nil {
		return model.ActivityRun{}, err
	}
	if !canManageRun(tc, existing) {
		return model.ActivityRun{}, ErrActivityForbidden
	}
	if !CanTransitionRunState(existing.State, target) {
		return model.ActivityRun{}, fmt.Errorf("%w: cannot transition from %s to %s", ErrInvalidActivityTransition, existing.State, target)
	}
	updated, err := s.repo.UpdateRunState(ctx, tc.TenantID, runID, target)
	if err == nil {
		s.notifyBoardRunChanged(ctx, tc.TenantID, updated, "activity.run_updated")
	}
	return updated, err
}

func (s *ActivityService) AdvanceRunStep(
	ctx context.Context,
	tc model.TenantContext,
	runID uuid.UUID,
	in model.AdvanceRunStepInput,
) (model.ActivityRun, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.ActivityRun{}, ErrActivityForbidden
	}
	existing, err := s.repo.GetRun(ctx, tc.TenantID, runID)
	if err != nil {
		return model.ActivityRun{}, err
	}
	if !canManageRun(tc, existing) {
		return model.ActivityRun{}, ErrActivityForbidden
	}
	steps, err := ExtractActivitySteps(existing.ActivityType, existing.ConfigSnapshot)
	if err != nil || len(steps) == 0 {
		return model.ActivityRun{}, fmt.Errorf("%w: unable to determine activity steps", ErrInvalidActivityInput)
	}
	nextIdx := existing.CurrentStepIndex + 1
	if in.StepIndex != nil {
		nextIdx = *in.StepIndex
	}
	if nextIdx < 0 || nextIdx >= len(steps) {
		return model.ActivityRun{}, fmt.Errorf("%w: step_index %d out of range (0..%d)", ErrInvalidActivityInput, nextIdx, len(steps)-1)
	}
	updated, err := s.repo.AdvanceRunStep(ctx, tc.TenantID, runID, nextIdx)
	if err == nil {
		s.publishRunEvent(ctx, runID, "run.step_advanced", map[string]any{
			"run_id":             runID,
			"current_step_index": updated.CurrentStepIndex,
			"step_id":            steps[nextIdx].ID,
		})
	}
	return updated, err
}

func (s *ActivityService) UpdateRunPermissions(
	ctx context.Context,
	tc model.TenantContext,
	runID uuid.UUID,
	in model.UpdateRunPermissionsInput,
) (model.ActivityRun, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return model.ActivityRun{}, ErrActivityForbidden
	}
	if !in.InteractionMode.Valid() {
		return model.ActivityRun{}, fmt.Errorf("%w: invalid interaction_mode %q", ErrInvalidActivityInput, in.InteractionMode)
	}
	existing, err := s.repo.GetRun(ctx, tc.TenantID, runID)
	if err != nil {
		return model.ActivityRun{}, err
	}
	if !canManageRun(tc, existing) {
		return model.ActivityRun{}, ErrActivityForbidden
	}
	updated, err := s.repo.UpdateRunPermissions(ctx, tc.TenantID, runID, in.InteractionMode, in.AllowedParticipantIDs)
	if err == nil {
		s.notifyBoardRunChanged(ctx, tc.TenantID, updated, "activity.run_updated")
	}
	return updated, err
}

// SubmitStep processes one live Wayground-style question/blank/item/pair/pin answer atomically,
// tracking true accuracy separately from competitive game points, Power-Ups & Mastery Summit climb.
func (s *ActivityService) SubmitStep(
	ctx context.Context,
	tc model.TenantContext,
	runID uuid.UUID,
	displayName string,
	in model.SubmitActivityStepInput,
) (model.SubmitActivityStepResult, error) {
	key := strings.TrimSpace(in.IdempotencyKey)
	if key == "" || len(key) > 128 {
		return model.SubmitActivityStepResult{}, fmt.Errorf("%w: idempotency_key is required (max 128 chars)", ErrInvalidActivityInput)
	}
	if in.DurationMS < 0 || in.DurationMS > 86400000 {
		return model.SubmitActivityStepResult{}, fmt.Errorf("%w: duration_ms out of bounds", ErrInvalidActivityInput)
	}

	run, err := s.repo.GetRun(ctx, tc.TenantID, runID)
	if err != nil {
		return model.SubmitActivityStepResult{}, err
	}
	if run.State != model.ActivityRunActive {
		return model.SubmitActivityStepResult{}, fmt.Errorf("%w: run state is %s", ErrActivityNotAcceptingAnswers, run.State)
	}
	if !canParticipantSubmit(tc, run) {
		return model.SubmitActivityStepResult{}, ErrActivityForbidden
	}

	steps, err := ExtractActivitySteps(run.ActivityType, run.ConfigSnapshot)
	if err != nil {
		return model.SubmitActivityStepResult{}, err
	}
	stepPointsByID := make(map[string]int, len(steps))
	totalMaxRaw := 0
	for _, st := range steps {
		stepPointsByID[st.ID] = st.MaxPoints
		totalMaxRaw += st.MaxPoints
	}

	grade, err := GradeActivityStep(run.ActivityType, run.ConfigSnapshot, in.StepID, in.Answer)
	if err != nil {
		return model.SubmitActivityStepResult{}, err
	}

	var shieldAbsorbed bool
	var pointsEarned int
	var earnedPowerUp string

	participant, dedup, err := s.repo.RunParticipantMutationTx(
		ctx,
		tc.TenantID,
		runID,
		tc.UserID,
		strings.TrimSpace(displayName),
		key,
		func(p *model.ActivityRunParticipant) error {
			// Streak Shield absorbs one wrong attempt without breaking streak or failing the step
			if !grade.IsCorrect && p.ActivePowerUp == string(model.PowerUpStreakShield) {
				shieldAbsorbed = true
				p.ActivePowerUp = ""
				return nil
			}

			if !containsString(p.CompletedStepIDs, grade.StepID) {
				p.CompletedStepIDs = append(p.CompletedStepIDs, grade.StepID)
			}
			p.StepOutcomes[grade.StepID] = grade.IsCorrect

			// Mastery Summit spaced-repetition redemption queue
			if run.GameplayMode == model.GameplayMasterySummit {
				if !grade.IsCorrect {
					if !containsString(p.RedemptionQueue, grade.StepID) {
						p.RedemptionQueue = append(p.RedemptionQueue, grade.StepID)
					}
				} else {
					p.RedemptionQueue = removeString(p.RedemptionQueue, grade.StepID)
				}
			}

			if grade.IsCorrect {
				p.CurrentStreak++
				if p.CurrentStreak > p.BestStreak {
					p.BestStreak = p.CurrentStreak
				}
			} else {
				p.CurrentStreak = 0
			}

			pointsEarned = ComputeStepGamePoints(
				run.GameplayMode,
				grade.IsCorrect,
				grade.RawPoints,
				p.CurrentStreak,
				in.DurationMS,
				p.ActivePowerUp,
			)
			p.GamePoints += pointsEarned
			p.ActivePowerUp = ""

			if run.PowerUpsEnabled && grade.IsCorrect {
				if awarded := NextMilestonePowerUp(p.CurrentStreak, run.ActivityType); awarded != "" {
					earnedPowerUp = string(awarded)
					incrementPowerUp(p, awarded)
				}
			}

			// Recompute TRUE academic accuracy across all steps (never inflated by Power-Ups!)
			rawEarned := 0
			correctCount := 0
			for sid, ok := range p.StepOutcomes {
				if ok {
					correctCount++
					rawEarned += stepPointsByID[sid]
				}
			}
			p.RawScore = rawEarned
			p.MaxRawScore = totalMaxRaw
			if totalMaxRaw > 0 {
				p.AccuracyPercent = int(math.Round(float64(rawEarned) * 100.0 / float64(totalMaxRaw)))
			}
			p.SummitTier = ComputeSummitTier(correctCount, len(steps), run.MasteryGoalPercent)

			if len(p.CompletedStepIDs) >= len(steps) {
				if run.GameplayMode != model.GameplayMasterySummit || p.SummitTier >= 100 || len(p.RedemptionQueue) == 0 {
					now := time.Now().UTC()
					p.FinishedAt = &now
				}
			}
			return nil
		},
	)
	if err != nil {
		return model.SubmitActivityStepResult{}, err
	}

	if !dedup {
		s.publishRunEvent(ctx, runID, "run.participant_progressed", map[string]any{
			"run_id":      runID,
			"participant": participant,
		})
	}

	return model.SubmitActivityStepResult{
		StepID:          grade.StepID,
		IsCorrect:       grade.IsCorrect,
		PointsEarned:    pointsEarned,
		RawPointsEarned: grade.RawPoints,
		MaxStepPoints:   grade.MaxPoints,
		ShieldAbsorbed:  shieldAbsorbed,
		EarnedPowerUp:   earnedPowerUp,
		CorrectAnswer:   grade.CorrectAnswer,
		Explanation:     grade.Explanation,
		Deduplicated:    dedup,
		Participant:     participant,
	}, nil
}

// ActivatePowerUp consumes one server-verified earned Power-Up for the active learner.
func (s *ActivityService) ActivatePowerUp(
	ctx context.Context,
	tc model.TenantContext,
	runID uuid.UUID,
	displayName string,
	in model.ActivatePowerUpInput,
) (model.ActivatePowerUpResult, error) {
	if !in.PowerUp.Valid() {
		return model.ActivatePowerUpResult{}, fmt.Errorf("%w: unsupported powerup %q", ErrInvalidActivityInput, in.PowerUp)
	}
	run, err := s.repo.GetRun(ctx, tc.TenantID, runID)
	if err != nil {
		return model.ActivatePowerUpResult{}, err
	}
	if run.State != model.ActivityRunActive {
		return model.ActivatePowerUpResult{}, fmt.Errorf("%w: run state is %s", ErrActivityNotAcceptingAnswers, run.State)
	}
	if !run.PowerUpsEnabled {
		return model.ActivatePowerUpResult{}, fmt.Errorf("%w: power-ups are disabled for this game run", ErrActivityPowerUpUnavailable)
	}
	if !canParticipantSubmit(tc, run) {
		return model.ActivatePowerUpResult{}, ErrActivityForbidden
	}

	var eliminated []string
	var timeBonus int
	if in.PowerUp == model.PowerUpFiftyFifty {
		eliminated, err = ResolveFiftyFiftyEliminations(run.ActivityType, run.ConfigSnapshot, in.StepID)
		if err != nil {
			return model.ActivatePowerUpResult{}, err
		}
	}
	if in.PowerUp == model.PowerUpTimeFreeze {
		timeBonus = 15
	}

	participant, _, err := s.repo.RunParticipantMutationTx(
		ctx,
		tc.TenantID,
		runID,
		tc.UserID,
		strings.TrimSpace(displayName),
		"",
		func(p *model.ActivityRunParticipant) error {
			if !consumePowerUp(p, in.PowerUp) {
				return fmt.Errorf("%w: you do not have an available %s power-up", ErrActivityPowerUpUnavailable, in.PowerUp)
			}
			if in.PowerUp != model.PowerUpFiftyFifty {
				p.ActivePowerUp = string(in.PowerUp)
			}
			return nil
		},
	)
	if err != nil {
		return model.ActivatePowerUpResult{}, err
	}

	s.publishRunEvent(ctx, runID, "run.powerup_activated", map[string]any{
		"run_id":       runID,
		"user_id":      tc.UserID,
		"display_name": participant.DisplayName,
		"powerup":      in.PowerUp,
	})

	return model.ActivatePowerUpResult{
		PowerUp:             in.PowerUp,
		EliminatedOptionIDs: eliminated,
		TimeBonusSeconds:    timeBonus,
		Participant:         participant,
	}, nil
}

// SubmitResponse preserves full backward-compatible whole-activity submission (Whiteboard cards + Classic Focus)
// while also synchronizing the learner's participant summary for teacher analytics & Mastery Summit views.
func (s *ActivityService) SubmitResponse(
	ctx context.Context,
	tc model.TenantContext,
	runID uuid.UUID,
	in model.SubmitActivityResponseInput,
) (model.ActivityResponseRecord, bool, error) {
	key := strings.TrimSpace(in.IdempotencyKey)
	if key == "" || len(key) > 128 {
		return model.ActivityResponseRecord{}, false, fmt.Errorf("%w: idempotency_key is required (max 128 chars)", ErrInvalidActivityInput)
	}
	if in.DurationMS < 0 || in.DurationMS > 86400000 {
		return model.ActivityResponseRecord{}, false, fmt.Errorf("%w: duration_ms out of bounds", ErrInvalidActivityInput)
	}

	run, err := s.repo.GetRun(ctx, tc.TenantID, runID)
	if err != nil {
		return model.ActivityResponseRecord{}, false, err
	}
	if run.State != model.ActivityRunActive {
		return model.ActivityResponseRecord{}, false, fmt.Errorf("%w: run state is %s", ErrActivityNotAcceptingAnswers, run.State)
	}
	if !canParticipantSubmit(tc, run) {
		return model.ActivityResponseRecord{}, false, ErrActivityForbidden
	}

	existingMine, err := s.repo.ListRunResponses(ctx, tc.TenantID, runID, &tc.UserID)
	if err != nil {
		return model.ActivityResponseRecord{}, false, err
	}
	for _, prev := range existingMine {
		if prev.IdempotencyKey == key {
			return prev, true, nil
		}
	}
	if len(existingMine) > 0 && !canManageRun(tc, run) {
		allowRetry := true
		var flagCheck struct {
			AllowRetry bool `json:"allow_retry"`
		}
		if jsonErr := json.Unmarshal(run.ConfigSnapshot, &flagCheck); jsonErr == nil {
			allowRetry = flagCheck.AllowRetry
		}
		if !allowRetry {
			return model.ActivityResponseRecord{}, false, fmt.Errorf("%w: retries are disabled for this activity", ErrActivityForbidden)
		}
	}

	cleanResp, score, maxScore, isCorrect, err := GradeActivitySubmission(run.ActivityType, run.ConfigSnapshot, in.Response)
	if err != nil {
		return model.ActivityResponseRecord{}, false, err
	}

	rec, dedup, err := s.repo.SubmitResponseIdempotent(ctx, tc, model.ActivityResponseRecord{
		ID:             uuid.New(),
		RunID:          runID,
		IdempotencyKey: key,
		Response:       cleanResp,
		Score:          score,
		MaxScore:       maxScore,
		IsCorrect:      isCorrect,
		DurationMS:     in.DurationMS,
	})
	if err == nil && !dedup {
		// Mirror whole-run submission into live participant leaderboard/summit state
		_, _, _ = s.repo.RunParticipantMutationTx(
			ctx,
			tc.TenantID,
			runID,
			tc.UserID,
			rec.ParticipantName,
			"",
			func(p *model.ActivityRunParticipant) error {
				p.RawScore = score
				p.MaxRawScore = maxScore
				if maxScore > 0 {
					p.AccuracyPercent = int(math.Round(float64(score) * 100.0 / float64(maxScore)))
				}
				if score*10 > p.GamePoints {
					if run.GameplayMode == model.GameplayClassicFocus {
						p.GamePoints = score
					} else {
						p.GamePoints = score * 10
					}
				}
				p.SummitTier = ComputeSummitTier(p.AccuracyPercent, 100, run.MasteryGoalPercent)
				now := time.Now().UTC()
				p.FinishedAt = &now
				return nil
			},
		)
		s.notifyBoardRunChanged(ctx, tc.TenantID, run, "activity.response_submitted")
	}
	return rec, dedup, err
}

func (s *ActivityService) ListRunResponses(
	ctx context.Context,
	tc model.TenantContext,
	runID uuid.UUID,
) ([]model.ActivityResponseRecord, error) {
	if !model.Can(tc.Role, model.PermissionLessonAuthor) {
		return nil, ErrActivityForbidden
	}
	run, err := s.repo.GetRun(ctx, tc.TenantID, runID)
	if err != nil {
		return nil, err
	}
	if !canManageRun(tc, run) {
		return nil, ErrActivityForbidden
	}
	return s.repo.ListRunResponses(ctx, tc.TenantID, runID, nil)
}

func containsString(list []string, target string) bool {
	for _, s := range list {
		if s == target {
			return true
		}
	}
	return false
}

func removeString(list []string, target string) []string {
	out := make([]string, 0, len(list))
	for _, s := range list {
		if s != target {
			out = append(out, s)
		}
	}
	return out
}

func incrementPowerUp(p *model.ActivityRunParticipant, kind model.ActivityPowerUpType) {
	for i := range p.PowerUps {
		if p.PowerUps[i].Type == kind {
			if p.PowerUps[i].Quantity < 3 {
				p.PowerUps[i].Quantity++
			}
			return
		}
	}
	p.PowerUps = append(p.PowerUps, model.ActivityParticipantPowerUp{Type: kind, Quantity: 1})
}

func consumePowerUp(p *model.ActivityRunParticipant, kind model.ActivityPowerUpType) bool {
	for i := range p.PowerUps {
		if p.PowerUps[i].Type == kind && p.PowerUps[i].Quantity > 0 {
			p.PowerUps[i].Quantity--
			return true
		}
	}
	return false
}
