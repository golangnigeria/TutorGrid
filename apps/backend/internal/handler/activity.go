package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/labstack/echo/v4"

	"github.com/tutorgrid/tutorgrid/internal/errs"
	"github.com/tutorgrid/tutorgrid/internal/middleware"
	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/repository"
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

type ActivityHandler struct {
	Handler
	activitySvc *service.ActivityService
}

func NewActivityHandler(s *server.Server, activitySvc *service.ActivityService) *ActivityHandler {
	return &ActivityHandler{
		Handler:     NewHandler(s),
		activitySvc: activitySvc,
	}
}

func (h *ActivityHandler) mapActivityError(err error, fallbackMsg string) error {
	switch {
	case errors.Is(err, repository.ErrActivityNotFound):
		return errs.NewNotFoundError("Activity not found", false, nil)
	case errors.Is(err, repository.ErrActivityVersionNotFound):
		return errs.NewNotFoundError("Activity version not found", false, nil)
	case errors.Is(err, repository.ErrActivityRunNotFound):
		return errs.NewNotFoundError("Activity run not found", false, nil)
	case errors.Is(err, service.ErrActivityForbidden):
		return errs.NewForbiddenError("You do not have permission for this activity action", false)
	case errors.Is(err, repository.ErrDraftRevisionConflict):
		code := "ACTIVITY_REVISION_CONFLICT"
		return errs.NewConflictError("This activity was updated in another session. Reload before saving.", false, &code)
	case errors.Is(err, service.ErrInvalidActivityTransition):
		code := "INVALID_ACTIVITY_TRANSITION"
		return errs.NewConflictError(err.Error(), false, &code)
	case errors.Is(err, service.ErrActivityNotAcceptingAnswers):
		code := "ACTIVITY_NOT_ACTIVE"
		return errs.NewConflictError(err.Error(), false, &code)
	case errors.Is(err, service.ErrActivityPowerUpUnavailable):
		code := "POWERUP_UNAVAILABLE"
		return errs.NewConflictError(err.Error(), false, &code)
	case errors.Is(err, service.ErrInvalidActivityInput):
		return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
	default:
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg(fallbackMsg)
		}
		return errs.NewInternalServerError()
	}
}

func (h *ActivityHandler) List(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	offset, _ := strconv.Atoi(c.QueryParam("offset"))

	items, err := h.activitySvc.ListActivities(c.Request().Context(), tc, model.ListActivitiesFilter{
		Search:       c.QueryParam("search"),
		ActivityType: c.QueryParam("activity_type"),
		Status:       c.QueryParam("status"),
		Limit:        limit,
		Offset:       offset,
	})
	if err != nil {
		return h.mapActivityError(err, "failed to list activities")
	}
	return c.JSON(http.StatusOK, map[string]any{"activities": items})
}

func (h *ActivityHandler) Create(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	var req model.CreateActivityInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	detail, err := h.activitySvc.CreateActivity(c.Request().Context(), tc, req)
	if err != nil {
		return h.mapActivityError(err, "failed to create activity")
	}
	return c.JSON(http.StatusCreated, detail)
}

func (h *ActivityHandler) Get(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	activityID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid activity ID", false, nil, nil, nil)
	}
	detail, err := h.activitySvc.GetActivity(c.Request().Context(), tc, activityID)
	if err != nil {
		return h.mapActivityError(err, "failed to get activity")
	}
	return c.JSON(http.StatusOK, detail)
}

func (h *ActivityHandler) SaveDraft(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	activityID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid activity ID", false, nil, nil, nil)
	}
	var req model.SaveActivityDraftInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	detail, err := h.activitySvc.SaveDraft(c.Request().Context(), tc, activityID, req)
	if err != nil {
		return h.mapActivityError(err, "failed to save activity draft")
	}
	return c.JSON(http.StatusOK, detail)
}

func (h *ActivityHandler) Publish(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	activityID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid activity ID", false, nil, nil, nil)
	}
	var req model.PublishActivityInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	act, ver, err := h.activitySvc.PublishActivity(c.Request().Context(), tc, activityID, req)
	if err != nil {
		return h.mapActivityError(err, "failed to publish activity")
	}
	return c.JSON(http.StatusOK, map[string]any{
		"activity": act,
		"version":  ver,
	})
}

func (h *ActivityHandler) LaunchRun(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	var req model.LaunchActivityRunInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	detail, err := h.activitySvc.LaunchRun(c.Request().Context(), tc, req)
	if err != nil {
		return h.mapActivityError(err, "failed to launch activity run")
	}
	return c.JSON(http.StatusCreated, detail)
}

func (h *ActivityHandler) ListHostRuns(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	hostType := model.ActivityHostType(c.QueryParam("host_type"))
	hostID, err := uuid.Parse(c.QueryParam("host_id"))
	if err != nil {
		return errs.NewBadRequestError("Valid host_id UUID required", false, nil, nil, nil)
	}
	var hostObjID *uuid.UUID
	if raw := c.QueryParam("host_object_id"); raw != "" {
		parsed, pErr := uuid.Parse(raw)
		if pErr != nil {
			return errs.NewBadRequestError("Invalid host_object_id UUID", false, nil, nil, nil)
		}
		hostObjID = &parsed
	}
	runs, err := h.activitySvc.ListHostRuns(c.Request().Context(), tc, hostType, hostID, hostObjID)
	if err != nil {
		return h.mapActivityError(err, "failed to list activity runs")
	}
	return c.JSON(http.StatusOK, map[string]any{"runs": runs})
}

func (h *ActivityHandler) GetRun(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	runID, err := uuid.Parse(c.Param("runId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid run ID", false, nil, nil, nil)
	}
	detail, err := h.activitySvc.GetRunDetail(c.Request().Context(), tc, runID)
	if err != nil {
		return h.mapActivityError(err, "failed to get activity run")
	}
	return c.JSON(http.StatusOK, detail)
}

func (h *ActivityHandler) TransitionRunState(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	runID, err := uuid.Parse(c.Param("runId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid run ID", false, nil, nil, nil)
	}
	var req model.TransitionRunStateInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	run, err := h.activitySvc.TransitionRunState(c.Request().Context(), tc, runID, req.TargetState)
	if err != nil {
		return h.mapActivityError(err, "failed to transition activity run state")
	}
	return c.JSON(http.StatusOK, map[string]any{"run": run})
}

func (h *ActivityHandler) UpdateRunPermissions(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	runID, err := uuid.Parse(c.Param("runId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid run ID", false, nil, nil, nil)
	}
	var req model.UpdateRunPermissionsInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	run, err := h.activitySvc.UpdateRunPermissions(c.Request().Context(), tc, runID, req)
	if err != nil {
		return h.mapActivityError(err, "failed to update activity run permissions")
	}
	return c.JSON(http.StatusOK, map[string]any{"run": run})
}

func (h *ActivityHandler) SubmitResponse(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	runID, err := uuid.Parse(c.Param("runId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid run ID", false, nil, nil, nil)
	}
	var req model.SubmitActivityResponseInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	if strings.TrimSpace(req.IdempotencyKey) == "" {
		req.IdempotencyKey = c.Request().Header.Get("Idempotency-Key")
	}
	rec, deduplicated, err := h.activitySvc.SubmitResponse(c.Request().Context(), tc, runID, req)
	if err != nil {
		return h.mapActivityError(err, "failed to submit activity response")
	}
	status := http.StatusCreated
	if deduplicated {
		status = http.StatusOK
	}
	return c.JSON(status, map[string]any{
		"response":     rec,
		"deduplicated": deduplicated,
	})
}

func (h *ActivityHandler) ListRunResponses(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	runID, err := uuid.Parse(c.Param("runId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid run ID", false, nil, nil, nil)
	}
	items, err := h.activitySvc.ListRunResponses(c.Request().Context(), tc, runID)
	if err != nil {
		return h.mapActivityError(err, "failed to list activity responses")
	}
	return c.JSON(http.StatusOK, map[string]any{"responses": items})
}

func (h *ActivityHandler) ListVersions(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	activityID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid activity ID", false, nil, nil, nil)
	}
	versions, err := h.activitySvc.ListVersions(c.Request().Context(), tc, activityID)
	if err != nil {
		return h.mapActivityError(err, "failed to list activity versions")
	}
	return c.JSON(http.StatusOK, map[string]any{"versions": versions})
}

func (h *ActivityHandler) GetVersion(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	activityID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid activity ID", false, nil, nil, nil)
	}
	verNum, err := strconv.Atoi(c.Param("versionNumber"))
	if err != nil || verNum < 1 {
		return errs.NewBadRequestError("Invalid version number", false, nil, nil, nil)
	}
	detail, err := h.activitySvc.GetVersion(c.Request().Context(), tc, activityID, verNum)
	if err != nil {
		return h.mapActivityError(err, "failed to get activity version")
	}
	return c.JSON(http.StatusOK, detail)
}

func (h *ActivityHandler) RestoreVersion(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	activityID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid activity ID", false, nil, nil, nil)
	}
	verNum, err := strconv.Atoi(c.Param("versionNumber"))
	if err != nil || verNum < 1 {
		return errs.NewBadRequestError("Invalid version number", false, nil, nil, nil)
	}
	var req model.RestoreActivityVersionInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	detail, err := h.activitySvc.RestoreVersionToDraft(c.Request().Context(), tc, activityID, verNum, req.ExpectedDraftRevision)
	if err != nil {
		return h.mapActivityError(err, "failed to restore activity version")
	}
	return c.JSON(http.StatusOK, detail)
}

func (h *ActivityHandler) Duplicate(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	activityID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid activity ID", false, nil, nil, nil)
	}
	detail, err := h.activitySvc.DuplicateActivity(c.Request().Context(), tc, activityID)
	if err != nil {
		return h.mapActivityError(err, "failed to duplicate activity")
	}
	return c.JSON(http.StatusCreated, detail)
}

func (h *ActivityHandler) Archive(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	activityID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid activity ID", false, nil, nil, nil)
	}
	act, err := h.activitySvc.ArchiveActivity(c.Request().Context(), tc, activityID)
	if err != nil {
		return h.mapActivityError(err, "failed to archive activity")
	}
	return c.JSON(http.StatusOK, map[string]any{"activity": act})
}

func (h *ActivityHandler) Unarchive(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	activityID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid activity ID", false, nil, nil, nil)
	}
	act, err := h.activitySvc.UnarchiveActivity(c.Request().Context(), tc, activityID)
	if err != nil {
		return h.mapActivityError(err, "failed to unarchive activity")
	}
	return c.JSON(http.StatusOK, map[string]any{"activity": act})
}

func (h *ActivityHandler) Delete(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	activityID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid activity ID", false, nil, nil, nil)
	}
	if err := h.activitySvc.DeleteActivity(c.Request().Context(), tc, activityID); err != nil {
		return h.mapActivityError(err, "failed to delete activity")
	}
	return c.NoContent(http.StatusNoContent)
}

func (h *ActivityHandler) ListActiveRuns(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	runs, err := h.activitySvc.ListActiveTenantRuns(c.Request().Context(), tc)
	if err != nil {
		return h.mapActivityError(err, "failed to list active activity runs")
	}
	return c.JSON(http.StatusOK, map[string]any{"runs": runs})
}

func (h *ActivityHandler) GetRunByCode(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	detail, err := h.activitySvc.GetRunByJoinCode(c.Request().Context(), tc, c.Param("code"))
	if err != nil {
		return h.mapActivityError(err, "failed to look up run by join code")
	}
	return c.JSON(http.StatusOK, detail)
}

func (h *ActivityHandler) MintRunTokens(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	runID, err := uuid.Parse(c.Param("runId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid run ID", false, nil, nil, nil)
	}
	tokens, err := h.activitySvc.MintRunTokens(c.Request().Context(), tc, runID)
	if err != nil {
		return h.mapActivityError(err, "failed to mint activity run tokens")
	}
	return c.JSON(http.StatusOK, tokens)
}

func (h *ActivityHandler) AdvanceRunStep(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	runID, err := uuid.Parse(c.Param("runId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid run ID", false, nil, nil, nil)
	}
	var req model.AdvanceRunStepInput
	if c.Request().ContentLength > 0 {
		if err := c.Bind(&req); err != nil {
			return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
		}
	}
	run, err := h.activitySvc.AdvanceRunStep(c.Request().Context(), tc, runID, req)
	if err != nil {
		return h.mapActivityError(err, "failed to advance activity run step")
	}
	return c.JSON(http.StatusOK, map[string]any{"run": run})
}

func (h *ActivityHandler) SubmitStep(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	runID, err := uuid.Parse(c.Param("runId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid run ID", false, nil, nil, nil)
	}
	var req model.SubmitActivityStepInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	if strings.TrimSpace(req.IdempotencyKey) == "" {
		req.IdempotencyKey = c.Request().Header.Get("Idempotency-Key")
	}
	displayName := ""
	if user, hasUser := middleware.GetVerifiedUser(c); hasUser {
		displayName = user.DisplayName
	}
	res, err := h.activitySvc.SubmitStep(c.Request().Context(), tc, runID, displayName, req)
	if err != nil {
		return h.mapActivityError(err, "failed to submit activity step")
	}
	return c.JSON(http.StatusOK, res)
}

func (h *ActivityHandler) ActivatePowerUp(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	runID, err := uuid.Parse(c.Param("runId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid run ID", false, nil, nil, nil)
	}
	var req model.ActivatePowerUpInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	displayName := ""
	if user, hasUser := middleware.GetVerifiedUser(c); hasUser {
		displayName = user.DisplayName
	}
	res, err := h.activitySvc.ActivatePowerUp(c.Request().Context(), tc, runID, displayName, req)
	if err != nil {
		return h.mapActivityError(err, "failed to activate power-up")
	}
	return c.JSON(http.StatusOK, res)
}
