package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tutorgrid/tutorgrid/internal/database"
	"github.com/tutorgrid/tutorgrid/internal/model"
)

var (
	ErrActivityNotFound        = errors.New("activity: not found")
	ErrActivityVersionNotFound = errors.New("activity: version not found")
	ErrActivityRunNotFound     = errors.New("activity: run not found")
)

const activitySelectColumns = `
	id, tenant_id, created_by_user_id, updated_by_user_id,
	title, description, activity_type, subject, grade_band, density_mode,
	schema_version, status, draft_revision,
	latest_published_version_number, latest_published_version_id,
	config_json, created_at, updated_at
`

const activityRunSelectColumns = `
	id, tenant_id, activity_id, activity_version_id, launched_by_user_id,
	host_type, host_id, host_object_id, activity_type, title, density_mode,
	state, interaction_mode, allowed_participant_ids,
	gameplay_mode, pacing_mode, mastery_goal_percent, powerups_enabled,
	show_leaderboard, time_limit_seconds, current_step_index, COALESCE(join_code, ''),
	config_snapshot, started_at, paused_at, ended_at, created_at, updated_at
`

const activityParticipantSelectColumns = `
	id, tenant_id, run_id, user_id, display_name,
	game_points, raw_score, max_raw_score, accuracy_percent,
	current_streak, best_streak, summit_tier,
	completed_step_ids, step_outcomes, redemption_queue,
	powerups_json, active_powerup, finished_at, created_at, updated_at
`

type ActivityRepository struct {
	pool *pgxpool.Pool
}

func NewActivityRepository(pool *pgxpool.Pool) *ActivityRepository {
	return &ActivityRepository{pool: pool}
}

func scanActivity(row pgx.Row) (model.Activity, error) {
	var a model.Activity
	var typeStr, densityStr, statusStr string
	var cfgRaw []byte
	err := row.Scan(
		&a.ID,
		&a.TenantID,
		&a.CreatedByUserID,
		&a.UpdatedByUserID,
		&a.Title,
		&a.Description,
		&typeStr,
		&a.Subject,
		&a.GradeBand,
		&densityStr,
		&a.SchemaVersion,
		&statusStr,
		&a.DraftRevision,
		&a.LatestPublishedVersionNumber,
		&a.LatestPublishedVersionID,
		&cfgRaw,
		&a.CreatedAt,
		&a.UpdatedAt,
	)
	if err != nil {
		return model.Activity{}, err
	}
	a.ActivityType = model.ActivityType(typeStr)
	a.DensityMode = model.DensityMode(densityStr)
	a.Status = model.ActivityStatus(statusStr)
	a.Config = cfgRaw
	return a, nil
}

func scanActivityRun(row pgx.Row) (model.ActivityRun, error) {
	var r model.ActivityRun
	var hostStr, typeStr, densityStr, stateStr, modeStr, gameplayStr, pacingStr string
	var snapRaw []byte
	err := row.Scan(
		&r.ID,
		&r.TenantID,
		&r.ActivityID,
		&r.ActivityVersionID,
		&r.LaunchedByUserID,
		&hostStr,
		&r.HostID,
		&r.HostObjectID,
		&typeStr,
		&r.Title,
		&densityStr,
		&stateStr,
		&modeStr,
		&r.AllowedParticipantIDs,
		&gameplayStr,
		&pacingStr,
		&r.MasteryGoalPercent,
		&r.PowerUpsEnabled,
		&r.ShowLeaderboard,
		&r.TimeLimitSeconds,
		&r.CurrentStepIndex,
		&r.JoinCode,
		&snapRaw,
		&r.StartedAt,
		&r.PausedAt,
		&r.EndedAt,
		&r.CreatedAt,
		&r.UpdatedAt,
	)
	if err != nil {
		return model.ActivityRun{}, err
	}
	r.HostType = model.ActivityHostType(hostStr)
	r.ActivityType = model.ActivityType(typeStr)
	r.DensityMode = model.DensityMode(densityStr)
	r.State = model.ActivityRunState(stateStr)
	r.InteractionMode = model.ActivityInteractionMode(modeStr)
	r.GameplayMode = model.ActivityGameplayMode(gameplayStr)
	r.PacingMode = model.ActivityPacingMode(pacingStr)
	if r.AllowedParticipantIDs == nil {
		r.AllowedParticipantIDs = []uuid.UUID{}
	}
	r.ConfigSnapshot = snapRaw
	return r, nil
}

func scanActivityParticipant(row pgx.Row) (model.ActivityRunParticipant, error) {
	var p model.ActivityRunParticipant
	var completedRaw, outcomesRaw, redemptionRaw, powerupsRaw []byte
	err := row.Scan(
		&p.ID,
		&p.TenantID,
		&p.RunID,
		&p.UserID,
		&p.DisplayName,
		&p.GamePoints,
		&p.RawScore,
		&p.MaxRawScore,
		&p.AccuracyPercent,
		&p.CurrentStreak,
		&p.BestStreak,
		&p.SummitTier,
		&completedRaw,
		&outcomesRaw,
		&redemptionRaw,
		&powerupsRaw,
		&p.ActivePowerUp,
		&p.FinishedAt,
		&p.CreatedAt,
		&p.UpdatedAt,
	)
	if err != nil {
		return model.ActivityRunParticipant{}, err
	}
	_ = json.Unmarshal(completedRaw, &p.CompletedStepIDs)
	_ = json.Unmarshal(outcomesRaw, &p.StepOutcomes)
	_ = json.Unmarshal(redemptionRaw, &p.RedemptionQueue)
	_ = json.Unmarshal(powerupsRaw, &p.PowerUps)
	if p.CompletedStepIDs == nil {
		p.CompletedStepIDs = []string{}
	}
	if p.StepOutcomes == nil {
		p.StepOutcomes = map[string]bool{}
	}
	if p.RedemptionQueue == nil {
		p.RedemptionQueue = []string{}
	}
	if p.PowerUps == nil {
		p.PowerUps = []model.ActivityParticipantPowerUp{}
	}
	return p, nil
}

func (r *ActivityRepository) CreateActivity(
	ctx context.Context,
	tc model.TenantContext,
	act model.Activity,
) (model.Activity, error) {
	var created model.Activity
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		created, err = scanActivity(tx.QueryRow(ctx, `
			INSERT INTO public.activities (
				id, tenant_id, created_by_user_id, updated_by_user_id,
				title, description, activity_type, subject, grade_band, density_mode,
				schema_version, status, config_json
			)
			VALUES (
				@id, @tenant_id, @created_by_user_id, @updated_by_user_id,
				@title, @description, @activity_type, @subject, @grade_band, @density_mode,
				@schema_version, 'draft', @config_json
			)
			RETURNING `+activitySelectColumns, pgx.StrictNamedArgs{
			"id":                 act.ID,
			"tenant_id":          tc.TenantID,
			"created_by_user_id": tc.UserID,
			"updated_by_user_id": tc.UserID,
			"title":              act.Title,
			"description":        act.Description,
			"activity_type":      string(act.ActivityType),
			"subject":            act.Subject,
			"grade_band":         act.GradeBand,
			"density_mode":       string(act.DensityMode),
			"schema_version":     act.SchemaVersion,
			"config_json":        []byte(act.Config),
		}))
		return err
	})
	if err != nil {
		return model.Activity{}, fmt.Errorf("repository: create activity: %w", err)
	}
	return created, nil
}

func (r *ActivityRepository) ListActivities(
	ctx context.Context,
	tc model.TenantContext,
	filter model.ListActivitiesFilter,
	isAdmin bool,
) ([]model.Activity, error) {
	limit := filter.Limit
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}
	searchPattern := "%"
	if s := strings.TrimSpace(filter.Search); s != "" {
		searchPattern = "%" + s + "%"
	}
	typeFilter := strings.ToLower(strings.TrimSpace(filter.ActivityType))
	statusFilter := strings.ToLower(strings.TrimSpace(filter.Status))

	items := make([]model.Activity, 0)
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT `+activitySelectColumns+`
			FROM public.activities
			WHERE (
				@is_admin
				OR created_by_user_id = @user_id
				OR (latest_published_version_number > 0 AND status <> 'archived')
			)
			  AND (title ILIKE @search OR subject ILIKE @search OR description ILIKE @search)
			  AND (@activity_type = '' OR activity_type = @activity_type)
			  AND (
				(@status = '' AND status <> 'archived')
				OR (@status = 'all')
				OR (@status <> '' AND @status <> 'all' AND status = @status)
			  )
			ORDER BY updated_at DESC, id DESC
			LIMIT @limit OFFSET @offset
		`, pgx.StrictNamedArgs{
			"is_admin":      isAdmin,
			"user_id":       tc.UserID,
			"search":        searchPattern,
			"activity_type": typeFilter,
			"status":        statusFilter,
			"limit":         limit,
			"offset":        offset,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			a, err := scanActivity(rows)
			if err != nil {
				return err
			}
			items = append(items, a)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list activities: %w", err)
	}
	return items, nil
}

func (r *ActivityRepository) GetActivity(
	ctx context.Context,
	tenantID, activityID uuid.UUID,
) (model.Activity, error) {
	var a model.Activity
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		a, err = scanActivity(tx.QueryRow(ctx, `
			SELECT `+activitySelectColumns+`
			FROM public.activities
			WHERE id = @id
		`, pgx.StrictNamedArgs{
			"id": activityID,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrActivityNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.Activity{}, err
	}
	return a, nil
}

func (r *ActivityRepository) SaveDraft(
	ctx context.Context,
	tc model.TenantContext,
	activityID uuid.UUID,
	expectedRevision int,
	update model.Activity,
) (model.Activity, error) {
	var updated model.Activity
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var currentRev int
		if err := tx.QueryRow(ctx, `
			SELECT draft_revision
			FROM public.activities
			WHERE id = @id
			FOR UPDATE
		`, pgx.StrictNamedArgs{
			"id": activityID,
		}).Scan(&currentRev); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrActivityNotFound
			}
			return err
		}
		if currentRev != expectedRevision {
			return ErrDraftRevisionConflict
		}

		var err error
		updated, err = scanActivity(tx.QueryRow(ctx, `
			UPDATE public.activities
			SET title = @title,
				description = @description,
				subject = @subject,
				grade_band = @grade_band,
				density_mode = @density_mode,
				config_json = @config_json,
				draft_revision = draft_revision + 1,
				updated_by_user_id = @updated_by_user_id,
				updated_at = NOW()
			WHERE id = @id
			RETURNING `+activitySelectColumns, pgx.StrictNamedArgs{
			"id":                 activityID,
			"title":              update.Title,
			"description":        update.Description,
			"subject":            update.Subject,
			"grade_band":         update.GradeBand,
			"density_mode":       string(update.DensityMode),
			"config_json":        []byte(update.Config),
			"updated_by_user_id": tc.UserID,
		}))
		return err
	})
	if err != nil {
		return model.Activity{}, err
	}
	return updated, nil
}

func (r *ActivityRepository) PublishVersion(
	ctx context.Context,
	tc model.TenantContext,
	activityID uuid.UUID,
	expectedRevision int,
	changeSummary string,
	snapshot model.ActivitySnapshot,
) (model.Activity, model.ActivityVersionSummary, error) {
	snapBytes, err := json.Marshal(snapshot)
	if err != nil {
		return model.Activity{}, model.ActivityVersionSummary{}, fmt.Errorf("repository: marshal activity snapshot: %w", err)
	}

	var updatedAct model.Activity
	var version model.ActivityVersionSummary

	err = database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var currentRev, latestVerNum int
		if err := tx.QueryRow(ctx, `
			SELECT draft_revision, latest_published_version_number
			FROM public.activities
			WHERE id = @id
			FOR UPDATE
		`, pgx.StrictNamedArgs{
			"id": activityID,
		}).Scan(&currentRev, &latestVerNum); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrActivityNotFound
			}
			return err
		}
		if expectedRevision > 0 && currentRev != expectedRevision {
			return ErrDraftRevisionConflict
		}

		nextVerNum := latestVerNum + 1
		versionID := uuid.New()
		if err := tx.QueryRow(ctx, `
			INSERT INTO public.activity_versions (
				id, tenant_id, activity_id, version_number, published_by_user_id,
				change_summary, snapshot_schema_version, snapshot
			)
			VALUES (
				@id, @tenant_id, @activity_id, @version_number, @published_by_user_id,
				@change_summary, @snapshot_schema_version, @snapshot
			)
			RETURNING id, tenant_id, activity_id, version_number, published_by_user_id,
				change_summary, snapshot_schema_version, created_at
		`, pgx.StrictNamedArgs{
			"id":                      versionID,
			"tenant_id":               tc.TenantID,
			"activity_id":             activityID,
			"version_number":          nextVerNum,
			"published_by_user_id":    tc.UserID,
			"change_summary":          changeSummary,
			"snapshot_schema_version": snapshot.SchemaVersion,
			"snapshot":                snapBytes,
		}).Scan(
			&version.ID,
			&version.TenantID,
			&version.ActivityID,
			&version.VersionNumber,
			&version.PublishedByUser,
			&version.ChangeSummary,
			&version.SchemaVersion,
			&version.CreatedAt,
		); err != nil {
			return err
		}

		var uErr error
		updatedAct, uErr = scanActivity(tx.QueryRow(ctx, `
			UPDATE public.activities
			SET status = CASE WHEN status = 'archived' THEN status ELSE 'published' END,
				latest_published_version_number = @ver_num,
				latest_published_version_id = @ver_id,
				updated_by_user_id = @updated_by_user_id,
				updated_at = NOW()
			WHERE id = @id
			RETURNING `+activitySelectColumns, pgx.StrictNamedArgs{
			"id":                 activityID,
			"ver_num":            nextVerNum,
			"ver_id":             versionID,
			"updated_by_user_id": tc.UserID,
		}))
		return uErr
	})
	if err != nil {
		return model.Activity{}, model.ActivityVersionSummary{}, err
	}
	return updatedAct, version, nil
}

func (r *ActivityRepository) GetVersionByID(
	ctx context.Context,
	tenantID, versionID uuid.UUID,
) (model.ActivityVersionSummary, model.ActivitySnapshot, error) {
	var v model.ActivityVersionSummary
	var snap model.ActivitySnapshot
	var snapRaw []byte
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT id, tenant_id, activity_id, version_number, published_by_user_id,
				change_summary, snapshot_schema_version, snapshot, created_at
			FROM public.activity_versions
			WHERE id = @id
		`, pgx.StrictNamedArgs{
			"id": versionID,
		}).Scan(
			&v.ID,
			&v.TenantID,
			&v.ActivityID,
			&v.VersionNumber,
			&v.PublishedByUser,
			&v.ChangeSummary,
			&v.SchemaVersion,
			&snapRaw,
			&v.CreatedAt,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrActivityVersionNotFound
			}
			return err
		}
		return json.Unmarshal(snapRaw, &snap)
	})
	if err != nil {
		return model.ActivityVersionSummary{}, model.ActivitySnapshot{}, err
	}
	return v, snap, nil
}

func (r *ActivityRepository) CreateRun(
	ctx context.Context,
	tc model.TenantContext,
	run model.ActivityRun,
) (model.ActivityRun, error) {
	allowed := run.AllowedParticipantIDs
	if allowed == nil {
		allowed = []uuid.UUID{}
	}
	gameplayMode := run.GameplayMode
	if gameplayMode == "" {
		gameplayMode = model.GameplayClassicFocus
	}
	pacingMode := run.PacingMode
	if pacingMode == "" {
		pacingMode = model.PacingSelfPaced
	}
	masteryGoal := run.MasteryGoalPercent
	if masteryGoal < 50 || masteryGoal > 100 {
		masteryGoal = 80
	}
	var created model.ActivityRun
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		created, err = scanActivityRun(tx.QueryRow(ctx, `
			INSERT INTO public.activity_runs (
				id, tenant_id, activity_id, activity_version_id, launched_by_user_id,
				host_type, host_id, host_object_id, activity_type, title, density_mode,
				state, interaction_mode, allowed_participant_ids,
				gameplay_mode, pacing_mode, mastery_goal_percent, powerups_enabled,
				show_leaderboard, time_limit_seconds, current_step_index, join_code,
				config_snapshot, started_at
			)
			VALUES (
				@id, @tenant_id, @activity_id, @activity_version_id, @launched_by_user_id,
				@host_type, @host_id, @host_object_id, @activity_type, @title, @density_mode,
				@state, @interaction_mode, @allowed_participant_ids,
				@gameplay_mode, @pacing_mode, @mastery_goal_percent, @powerups_enabled,
				@show_leaderboard, @time_limit_seconds, @current_step_index, NULLIF(@join_code, ''),
				@config_snapshot, @started_at
			)
			RETURNING `+activityRunSelectColumns, pgx.StrictNamedArgs{
			"id":                      run.ID,
			"tenant_id":               tc.TenantID,
			"activity_id":             run.ActivityID,
			"activity_version_id":     run.ActivityVersionID,
			"launched_by_user_id":     tc.UserID,
			"host_type":               string(run.HostType),
			"host_id":                 run.HostID,
			"host_object_id":          run.HostObjectID,
			"activity_type":           string(run.ActivityType),
			"title":                   run.Title,
			"density_mode":            string(run.DensityMode),
			"state":                   string(run.State),
			"interaction_mode":        string(run.InteractionMode),
			"allowed_participant_ids": allowed,
			"gameplay_mode":           string(gameplayMode),
			"pacing_mode":             string(pacingMode),
			"mastery_goal_percent":    masteryGoal,
			"powerups_enabled":        run.PowerUpsEnabled,
			"show_leaderboard":        run.ShowLeaderboard,
			"time_limit_seconds":      run.TimeLimitSeconds,
			"current_step_index":      run.CurrentStepIndex,
			"join_code":               run.JoinCode,
			"config_snapshot":         []byte(run.ConfigSnapshot),
			"started_at":              run.StartedAt,
		}))
		return err
	})
	if err != nil {
		return model.ActivityRun{}, fmt.Errorf("repository: create activity run: %w", err)
	}
	return created, nil
}

func (r *ActivityRepository) ListRunsByHost(
	ctx context.Context,
	tenantID uuid.UUID,
	hostType model.ActivityHostType,
	hostID uuid.UUID,
	hostObjectID *uuid.UUID,
) ([]model.ActivityRun, error) {
	runs := make([]model.ActivityRun, 0)
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT `+activityRunSelectColumns+`
			FROM public.activity_runs
			WHERE host_type = @host_type
			  AND host_id = @host_id
			  AND (@host_object_id::uuid IS NULL OR host_object_id = @host_object_id::uuid)
			ORDER BY created_at DESC
			LIMIT 50
		`, pgx.StrictNamedArgs{
			"host_type":      string(hostType),
			"host_id":        hostID,
			"host_object_id": hostObjectID,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			run, err := scanActivityRun(rows)
			if err != nil {
				return err
			}
			runs = append(runs, run)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list activity runs: %w", err)
	}
	return runs, nil
}

func (r *ActivityRepository) GetRun(
	ctx context.Context,
	tenantID, runID uuid.UUID,
) (model.ActivityRun, error) {
	var run model.ActivityRun
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		run, err = scanActivityRun(tx.QueryRow(ctx, `
			SELECT `+activityRunSelectColumns+`
			FROM public.activity_runs
			WHERE id = @id
		`, pgx.StrictNamedArgs{
			"id": runID,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrActivityRunNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.ActivityRun{}, err
	}
	return run, nil
}

func (r *ActivityRepository) UpdateRunState(
	ctx context.Context,
	tenantID, runID uuid.UUID,
	nextState model.ActivityRunState,
) (model.ActivityRun, error) {
	var updated model.ActivityRun
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		updated, err = scanActivityRun(tx.QueryRow(ctx, `
			UPDATE public.activity_runs
			SET state = @state,
				started_at = CASE WHEN @state = 'active' AND started_at IS NULL THEN NOW() ELSE started_at END,
				paused_at = CASE WHEN @state = 'paused' THEN NOW() WHEN @state = 'active' THEN NULL ELSE paused_at END,
				ended_at = CASE WHEN @state = 'ended' AND ended_at IS NULL THEN NOW() ELSE ended_at END,
				updated_at = NOW()
			WHERE id = @id
			RETURNING `+activityRunSelectColumns, pgx.StrictNamedArgs{
			"id":    runID,
			"state": string(nextState),
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrActivityRunNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.ActivityRun{}, err
	}
	return updated, nil
}

func (r *ActivityRepository) UpdateRunPermissions(
	ctx context.Context,
	tenantID, runID uuid.UUID,
	mode model.ActivityInteractionMode,
	allowed []uuid.UUID,
) (model.ActivityRun, error) {
	if allowed == nil {
		allowed = []uuid.UUID{}
	}
	var updated model.ActivityRun
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		updated, err = scanActivityRun(tx.QueryRow(ctx, `
			UPDATE public.activity_runs
			SET interaction_mode = @interaction_mode,
				allowed_participant_ids = @allowed_participant_ids,
				updated_at = NOW()
			WHERE id = @id
			RETURNING `+activityRunSelectColumns, pgx.StrictNamedArgs{
			"id":                      runID,
			"interaction_mode":        string(mode),
			"allowed_participant_ids": allowed,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrActivityRunNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.ActivityRun{}, err
	}
	return updated, nil
}

func scanActivityResponse(row pgx.Row) (model.ActivityResponseRecord, error) {
	var rec model.ActivityResponseRecord
	var respRaw []byte
	err := row.Scan(
		&rec.ID,
		&rec.TenantID,
		&rec.RunID,
		&rec.ParticipantUserID,
		&rec.ParticipantName,
		&rec.IdempotencyKey,
		&rec.AttemptNumber,
		&respRaw,
		&rec.Score,
		&rec.MaxScore,
		&rec.IsCorrect,
		&rec.DurationMS,
		&rec.SubmittedAt,
	)
	if err != nil {
		return model.ActivityResponseRecord{}, err
	}
	rec.Response = respRaw
	return rec, nil
}

// SubmitResponseIdempotent inserts a graded response or returns the prior row atomically if
// (run_id, participant_user_id, idempotency_key) already exists.
func (r *ActivityRepository) SubmitResponseIdempotent(
	ctx context.Context,
	tc model.TenantContext,
	rec model.ActivityResponseRecord,
) (model.ActivityResponseRecord, bool, error) {
	var saved model.ActivityResponseRecord
	var deduplicated bool

	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var prevCount int
		if err := tx.QueryRow(ctx, `
			SELECT COUNT(*)::int
			FROM public.activity_responses
			WHERE run_id = @run_id
			  AND participant_user_id = @participant_user_id
		`, pgx.StrictNamedArgs{
			"run_id":              rec.RunID,
			"participant_user_id": tc.UserID,
		}).Scan(&prevCount); err != nil {
			return err
		}

		var insertedID uuid.UUID
		err := tx.QueryRow(ctx, `
			INSERT INTO public.activity_responses (
				id, tenant_id, run_id, participant_user_id, idempotency_key,
				attempt_number, response_json, score, max_score, is_correct, duration_ms
			)
			VALUES (
				@id, @tenant_id, @run_id, @participant_user_id, @idempotency_key,
				@attempt_number, @response_json, @score, @max_score, @is_correct, @duration_ms
			)
			ON CONFLICT (run_id, participant_user_id, idempotency_key) DO NOTHING
			RETURNING id
		`, pgx.StrictNamedArgs{
			"id":                  rec.ID,
			"tenant_id":           tc.TenantID,
			"run_id":              rec.RunID,
			"participant_user_id": tc.UserID,
			"idempotency_key":     rec.IdempotencyKey,
			"attempt_number":      prevCount + 1,
			"response_json":       []byte(rec.Response),
			"score":               rec.Score,
			"max_score":           rec.MaxScore,
			"is_correct":          rec.IsCorrect,
			"duration_ms":         rec.DurationMS,
		}).Scan(&insertedID)

		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		deduplicated = errors.Is(err, pgx.ErrNoRows)

		var fetchErr error
		saved, fetchErr = scanActivityResponse(tx.QueryRow(ctx, `
			SELECT r.id, r.tenant_id, r.run_id, r.participant_user_id,
				COALESCE(u.display_name, ''), r.idempotency_key, r.attempt_number,
				r.response_json, r.score, r.max_score, r.is_correct, r.duration_ms, r.submitted_at
			FROM public.activity_responses r
			LEFT JOIN public.users u ON u.id = r.participant_user_id
			WHERE r.run_id = @run_id
			  AND r.participant_user_id = @participant_user_id
			  AND r.idempotency_key = @idempotency_key
		`, pgx.StrictNamedArgs{
			"run_id":              rec.RunID,
			"participant_user_id": tc.UserID,
			"idempotency_key":     rec.IdempotencyKey,
		}))
		return fetchErr
	})
	if err != nil {
		return model.ActivityResponseRecord{}, false, fmt.Errorf("repository: submit activity response: %w", err)
	}
	return saved, deduplicated, nil
}

func (r *ActivityRepository) ListRunResponses(
	ctx context.Context,
	tenantID, runID uuid.UUID,
	onlyParticipantID *uuid.UUID,
) ([]model.ActivityResponseRecord, error) {
	items := make([]model.ActivityResponseRecord, 0)
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT r.id, r.tenant_id, r.run_id, r.participant_user_id,
				COALESCE(u.display_name, ''),
				r.idempotency_key, r.attempt_number,
				r.response_json, r.score, r.max_score, r.is_correct, r.duration_ms, r.submitted_at
			FROM public.activity_responses r
			LEFT JOIN public.users u ON u.id = r.participant_user_id
			WHERE r.run_id = @run_id
			  AND (@participant_id::uuid IS NULL OR r.participant_user_id = @participant_id::uuid)
			ORDER BY r.submitted_at DESC, r.attempt_number DESC
			LIMIT 200
		`, pgx.StrictNamedArgs{
			"run_id":         runID,
			"participant_id": onlyParticipantID,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			rec, err := scanActivityResponse(rows)
			if err != nil {
				return err
			}
			items = append(items, rec)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list activity responses: %w", err)
	}
	return items, nil
}

func (r *ActivityRepository) CountRunResponses(
	ctx context.Context,
	tenantID, runID uuid.UUID,
) (int, error) {
	var count int
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		return tx.QueryRow(ctx, `
			SELECT COUNT(*)::int
			FROM public.activity_responses
			WHERE run_id = @run_id
		`, pgx.StrictNamedArgs{
			"run_id": runID,
		}).Scan(&count)
	})
	return count, err
}

func (r *ActivityRepository) ListVersions(
	ctx context.Context,
	tenantID, activityID uuid.UUID,
) ([]model.ActivityVersionSummary, error) {
	items := make([]model.ActivityVersionSummary, 0)
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT id, tenant_id, activity_id, version_number, published_by_user_id,
				change_summary, snapshot_schema_version, created_at
			FROM public.activity_versions
			WHERE activity_id = @activity_id
			ORDER BY version_number DESC
			LIMIT 50
		`, pgx.StrictNamedArgs{"activity_id": activityID})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var v model.ActivityVersionSummary
			if err := rows.Scan(
				&v.ID,
				&v.TenantID,
				&v.ActivityID,
				&v.VersionNumber,
				&v.PublishedByUser,
				&v.ChangeSummary,
				&v.SchemaVersion,
				&v.CreatedAt,
			); err != nil {
				return err
			}
			items = append(items, v)
		}
		return rows.Err()
	})
	return items, err
}

func (r *ActivityRepository) GetVersionByNumber(
	ctx context.Context,
	tenantID, activityID uuid.UUID,
	versionNumber int,
) (model.ActivityVersionSummary, model.ActivitySnapshot, error) {
	var v model.ActivityVersionSummary
	var snap model.ActivitySnapshot
	var snapRaw []byte
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT id, tenant_id, activity_id, version_number, published_by_user_id,
				change_summary, snapshot_schema_version, snapshot, created_at
			FROM public.activity_versions
			WHERE activity_id = @activity_id
			  AND version_number = @version_number
		`, pgx.StrictNamedArgs{
			"activity_id":    activityID,
			"version_number": versionNumber,
		}).Scan(
			&v.ID,
			&v.TenantID,
			&v.ActivityID,
			&v.VersionNumber,
			&v.PublishedByUser,
			&v.ChangeSummary,
			&v.SchemaVersion,
			&snapRaw,
			&v.CreatedAt,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrActivityVersionNotFound
			}
			return err
		}
		return json.Unmarshal(snapRaw, &snap)
	})
	if err != nil {
		return model.ActivityVersionSummary{}, model.ActivitySnapshot{}, err
	}
	return v, snap, nil
}

func (r *ActivityRepository) SetActivityStatus(
	ctx context.Context,
	tc model.TenantContext,
	activityID uuid.UUID,
	status model.ActivityStatus,
) (model.Activity, error) {
	var updated model.Activity
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		updated, err = scanActivity(tx.QueryRow(ctx, `
			UPDATE public.activities
			SET status = @status,
				updated_by_user_id = @updated_by_user_id,
				updated_at = NOW()
			WHERE id = @id
			RETURNING `+activitySelectColumns, pgx.StrictNamedArgs{
			"id":                 activityID,
			"status":             string(status),
			"updated_by_user_id": tc.UserID,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrActivityNotFound
			}
			return err
		}
		return nil
	})
	return updated, err
}

func (r *ActivityRepository) DeleteUnpublishedActivity(
	ctx context.Context,
	tenantID, activityID uuid.UUID,
) error {
	return database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			DELETE FROM public.activities
			WHERE id = @id
			  AND latest_published_version_number = 0
		`, pgx.StrictNamedArgs{"id": activityID})
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrActivityNotFound
		}
		return nil
	})
}

func (r *ActivityRepository) ListActiveTenantRuns(
	ctx context.Context,
	tenantID uuid.UUID,
) ([]model.ActivityRun, error) {
	runs := make([]model.ActivityRun, 0)
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT `+activityRunSelectColumns+`
			FROM public.activity_runs
			WHERE state IN ('ready', 'active', 'paused', 'reviewing')
			ORDER BY updated_at DESC
			LIMIT 25
		`)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			run, err := scanActivityRun(rows)
			if err != nil {
				return err
			}
			runs = append(runs, run)
		}
		return rows.Err()
	})
	return runs, err
}

func (r *ActivityRepository) GetRunByJoinCode(
	ctx context.Context,
	tenantID uuid.UUID,
	joinCode string,
) (model.ActivityRun, error) {
	var run model.ActivityRun
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		run, err = scanActivityRun(tx.QueryRow(ctx, `
			SELECT `+activityRunSelectColumns+`
			FROM public.activity_runs
			WHERE join_code = @join_code
			  AND state <> 'ended'
			ORDER BY created_at DESC
			LIMIT 1
		`, pgx.StrictNamedArgs{
			"join_code": strings.ToUpper(strings.TrimSpace(joinCode)),
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrActivityRunNotFound
			}
			return err
		}
		return nil
	})
	return run, err
}

func (r *ActivityRepository) AdvanceRunStep(
	ctx context.Context,
	tenantID, runID uuid.UUID,
	nextStepIndex int,
) (model.ActivityRun, error) {
	var updated model.ActivityRun
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		updated, err = scanActivityRun(tx.QueryRow(ctx, `
			UPDATE public.activity_runs
			SET current_step_index = @step_index,
				updated_at = NOW()
			WHERE id = @id
			RETURNING `+activityRunSelectColumns, pgx.StrictNamedArgs{
			"id":         runID,
			"step_index": nextStepIndex,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrActivityRunNotFound
			}
			return err
		}
		return nil
	})
	return updated, err
}

func (r *ActivityRepository) ListRunParticipants(
	ctx context.Context,
	tenantID, runID uuid.UUID,
) ([]model.ActivityRunParticipant, error) {
	items := make([]model.ActivityRunParticipant, 0)
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT `+activityParticipantSelectColumns+`
			FROM public.activity_run_participants
			WHERE run_id = @run_id
			ORDER BY game_points DESC, accuracy_percent DESC, updated_at ASC
			LIMIT 200
		`, pgx.StrictNamedArgs{"run_id": runID})
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			p, err := scanActivityParticipant(rows)
			if err != nil {
				return err
			}
			items = append(items, p)
		}
		return rows.Err()
	})
	return items, err
}

func (r *ActivityRepository) GetRunParticipant(
	ctx context.Context,
	tenantID, runID, userID uuid.UUID,
) (*model.ActivityRunParticipant, error) {
	var found *model.ActivityRunParticipant
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		p, err := scanActivityParticipant(tx.QueryRow(ctx, `
			SELECT `+activityParticipantSelectColumns+`
			FROM public.activity_run_participants
			WHERE run_id = @run_id AND user_id = @user_id
		`, pgx.StrictNamedArgs{
			"run_id":  runID,
			"user_id": userID,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			return err
		}
		found = &p
		return nil
	})
	return found, err
}

// RunParticipantMutationTx ensures the participant row exists, acquires FOR UPDATE row lock,
// checks idempotency keys (when non-empty), invokes mutate, and persists the updated state atomically.
func (r *ActivityRepository) RunParticipantMutationTx(
	ctx context.Context,
	tenantID, runID, userID uuid.UUID,
	displayName, idempotencyKey string,
	mutate func(p *model.ActivityRunParticipant) error,
) (model.ActivityRunParticipant, bool, error) {
	var saved model.ActivityRunParticipant
	var deduplicated bool

	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO public.activity_run_participants (tenant_id, run_id, user_id, display_name)
			VALUES (@tenant_id, @run_id, @user_id, @display_name)
			ON CONFLICT (run_id, user_id) DO NOTHING
		`, pgx.StrictNamedArgs{
			"tenant_id":    tenantID,
			"run_id":       runID,
			"user_id":      userID,
			"display_name": displayName,
		}); err != nil {
			return err
		}

		var p model.ActivityRunParticipant
		var completedRaw, outcomesRaw, redemptionRaw, powerupsRaw, idemRaw []byte
		if err := tx.QueryRow(ctx, `
			SELECT id, tenant_id, run_id, user_id, display_name,
				game_points, raw_score, max_raw_score, accuracy_percent,
				current_streak, best_streak, summit_tier,
				completed_step_ids, step_outcomes, redemption_queue,
				powerups_json, active_powerup, idempotency_keys,
				finished_at, created_at, updated_at
			FROM public.activity_run_participants
			WHERE run_id = @run_id AND user_id = @user_id
			FOR UPDATE
		`, pgx.StrictNamedArgs{
			"run_id":  runID,
			"user_id": userID,
		}).Scan(
			&p.ID,
			&p.TenantID,
			&p.RunID,
			&p.UserID,
			&p.DisplayName,
			&p.GamePoints,
			&p.RawScore,
			&p.MaxRawScore,
			&p.AccuracyPercent,
			&p.CurrentStreak,
			&p.BestStreak,
			&p.SummitTier,
			&completedRaw,
			&outcomesRaw,
			&redemptionRaw,
			&powerupsRaw,
			&p.ActivePowerUp,
			&idemRaw,
			&p.FinishedAt,
			&p.CreatedAt,
			&p.UpdatedAt,
		); err != nil {
			return err
		}

		_ = json.Unmarshal(completedRaw, &p.CompletedStepIDs)
		_ = json.Unmarshal(outcomesRaw, &p.StepOutcomes)
		_ = json.Unmarshal(redemptionRaw, &p.RedemptionQueue)
		_ = json.Unmarshal(powerupsRaw, &p.PowerUps)
		var idemKeys []string
		_ = json.Unmarshal(idemRaw, &idemKeys)

		if p.CompletedStepIDs == nil {
			p.CompletedStepIDs = []string{}
		}
		if p.StepOutcomes == nil {
			p.StepOutcomes = map[string]bool{}
		}
		if p.RedemptionQueue == nil {
			p.RedemptionQueue = []string{}
		}
		if p.PowerUps == nil {
			p.PowerUps = []model.ActivityParticipantPowerUp{}
		}
		if displayName != "" && p.DisplayName == "" {
			p.DisplayName = displayName
		}

		if idempotencyKey != "" {
			for _, k := range idemKeys {
				if k == idempotencyKey {
					deduplicated = true
					saved = p
					return nil
				}
			}
		}

		if err := mutate(&p); err != nil {
			return err
		}

		if idempotencyKey != "" {
			idemKeys = append(idemKeys, idempotencyKey)
			if len(idemKeys) > 150 {
				idemKeys = idemKeys[len(idemKeys)-150:]
			}
		}

		compBytes, _ := json.Marshal(p.CompletedStepIDs)
		outBytes, _ := json.Marshal(p.StepOutcomes)
		redBytes, _ := json.Marshal(p.RedemptionQueue)
		powBytes, _ := json.Marshal(p.PowerUps)
		idemBytes, _ := json.Marshal(idemKeys)

		var uErr error
		saved, uErr = scanActivityParticipant(tx.QueryRow(ctx, `
			UPDATE public.activity_run_participants
			SET display_name = @display_name,
				game_points = @game_points,
				raw_score = @raw_score,
				max_raw_score = @max_raw_score,
				accuracy_percent = @accuracy_percent,
				current_streak = @current_streak,
				best_streak = @best_streak,
				summit_tier = @summit_tier,
				completed_step_ids = @completed_step_ids,
				step_outcomes = @step_outcomes,
				redemption_queue = @redemption_queue,
				powerups_json = @powerups_json,
				active_powerup = @active_powerup,
				idempotency_keys = @idempotency_keys,
				finished_at = @finished_at,
				updated_at = NOW()
			WHERE id = @id
			RETURNING `+activityParticipantSelectColumns, pgx.StrictNamedArgs{
			"id":                 p.ID,
			"display_name":       p.DisplayName,
			"game_points":        p.GamePoints,
			"raw_score":          p.RawScore,
			"max_raw_score":      p.MaxRawScore,
			"accuracy_percent":   p.AccuracyPercent,
			"current_streak":     p.CurrentStreak,
			"best_streak":        p.BestStreak,
			"summit_tier":        p.SummitTier,
			"completed_step_ids": compBytes,
			"step_outcomes":      outBytes,
			"redemption_queue":   redBytes,
			"powerups_json":      powBytes,
			"active_powerup":     p.ActivePowerUp,
			"idempotency_keys":   idemBytes,
			"finished_at":        p.FinishedAt,
		}))
		return uErr
	})
	return saved, deduplicated, err
}
