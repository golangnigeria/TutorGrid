package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/labstack/echo/v4"

	"github.com/tutorgrid/tutorgrid/internal/collab"
	"github.com/tutorgrid/tutorgrid/internal/errs"
	"github.com/tutorgrid/tutorgrid/internal/middleware"
	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/repository"
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

type CollabHandler struct {
	Handler
	collabSvc *service.CollabService
}

func NewCollabHandler(s *server.Server, collabSvc *service.CollabService) *CollabHandler {
	return &CollabHandler{
		Handler:   NewHandler(s),
		collabSvc: collabSvc,
	}
}

func (h *CollabHandler) mapCollabError(err error, fallbackMsg string) error {
	switch {
	case errors.Is(err, repository.ErrWhiteboardNotFound),
		errors.Is(err, repository.ErrWhiteboardVersionNotFound),
		errors.Is(err, repository.ErrCollabSessionNotFound),
		errors.Is(err, repository.ErrCollabWorkspaceNotFound):
		return errs.NewNotFoundError("Collaboration session or workspace not found", false, nil)
	case errors.Is(err, collab.ErrCollabForbidden):
		return errs.NewForbiddenError(err.Error(), false)
	case errors.Is(err, service.ErrCollabSessionEnded),
		errors.Is(err, repository.ErrCollabNothingToUndo),
		errors.Is(err, collab.ErrCollabConflict):
		code := "COLLAB_STATE_CONFLICT"
		return errs.NewConflictError(err.Error(), false, &code)
	case errors.Is(err, service.ErrCollabInvalidInput),
		errors.Is(err, collab.ErrCollabInvalid),
		errors.Is(err, service.ErrInvalidWhiteboardInput):
		return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
	default:
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg(fallbackMsg)
		}
		return errs.NewInternalServerError()
	}
}

func (h *CollabHandler) LaunchBoardSession(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid board ID", false, nil, nil, nil)
	}
	var in model.LaunchWhiteboardSessionInput
	if c.Request().ContentLength > 0 {
		if err := c.Bind(&in); err != nil {
			return errs.NewBadRequestError("Invalid request payload", false, nil, nil, nil)
		}
	}
	detail, err := h.collabSvc.LaunchSession(c.Request().Context(), tc, boardID, in)
	if err != nil {
		return h.mapCollabError(err, "failed to launch live whiteboard session")
	}
	return c.JSON(http.StatusCreated, detail)
}

func (h *CollabHandler) ListBoardSessions(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid board ID", false, nil, nil, nil)
	}
	sessions, err := h.collabSvc.ListBoardSessions(c.Request().Context(), tc, boardID)
	if err != nil {
		return h.mapCollabError(err, "failed to list board sessions")
	}
	if sessions == nil {
		sessions = []model.WhiteboardSession{}
	}
	return c.JSON(http.StatusOK, map[string]any{"sessions": sessions})
}

func (h *CollabHandler) GetSession(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	sessionID, err := uuid.Parse(c.Param("sessionId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid session ID", false, nil, nil, nil)
	}
	detail, err := h.collabSvc.GetSessionDetail(c.Request().Context(), tc, sessionID)
	if err != nil {
		return h.mapCollabError(err, "failed to get collaboration session")
	}
	return c.JSON(http.StatusOK, detail)
}

func (h *CollabHandler) UpdateSessionMode(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	sessionID, err := uuid.Parse(c.Param("sessionId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid session ID", false, nil, nil, nil)
	}
	var in model.UpdateSessionModeInput
	if err := c.Bind(&in); err != nil {
		return errs.NewBadRequestError("Invalid request payload", false, nil, nil, nil)
	}
	sess, err := h.collabSvc.UpdateSessionMode(c.Request().Context(), tc, sessionID, in)
	if err != nil {
		return h.mapCollabError(err, "failed to update session collaboration mode")
	}
	return c.JSON(http.StatusOK, map[string]any{"session": sess})
}

func (h *CollabHandler) CreateWorkspace(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	sessionID, err := uuid.Parse(c.Param("sessionId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid session ID", false, nil, nil, nil)
	}
	var in model.CreateSessionWorkspaceInput
	if err := c.Bind(&in); err != nil {
		return errs.NewBadRequestError("Invalid request payload", false, nil, nil, nil)
	}
	ws, err := h.collabSvc.CreateWorkspace(c.Request().Context(), tc, sessionID, in)
	if err != nil {
		return h.mapCollabError(err, "failed to create session workspace")
	}
	return c.JSON(http.StatusCreated, map[string]any{"workspace": ws})
}

func (h *CollabHandler) SetWorkspaceLocked(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	wsID, err := uuid.Parse(c.Param("workspaceId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid workspace ID", false, nil, nil, nil)
	}
	var in struct {
		Locked bool `json:"locked"`
	}
	if err := c.Bind(&in); err != nil {
		return errs.NewBadRequestError("Invalid request payload", false, nil, nil, nil)
	}
	ws, err := h.collabSvc.SetWorkspaceLocked(c.Request().Context(), tc, wsID, in.Locked)
	if err != nil {
		return h.mapCollabError(err, "failed to update workspace lock")
	}
	return c.JSON(http.StatusOK, map[string]any{"workspace": ws})
}

func (h *CollabHandler) EndSession(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	sessionID, err := uuid.Parse(c.Param("sessionId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid session ID", false, nil, nil, nil)
	}
	sess, err := h.collabSvc.EndSession(c.Request().Context(), tc, sessionID)
	if err != nil {
		return h.mapCollabError(err, "failed to end session")
	}
	return c.JSON(http.StatusOK, map[string]any{"session": sess})
}

func (h *CollabHandler) SaveCopyBack(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	sessionID, err := uuid.Parse(c.Param("sessionId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid session ID", false, nil, nil, nil)
	}
	var in model.SaveBackSessionWorkspaceInput
	if c.Request().ContentLength > 0 {
		if err := c.Bind(&in); err != nil {
			return errs.NewBadRequestError("Invalid request payload", false, nil, nil, nil)
		}
	}
	detail, err := h.collabSvc.SaveCopyBack(c.Request().Context(), tc, sessionID, in)
	if err != nil {
		return h.mapCollabError(err, "failed to save live copy back")
	}
	return c.JSON(http.StatusCreated, detail)
}

func (h *CollabHandler) MintSessionTokens(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	sessionID, err := uuid.Parse(c.Param("sessionId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid session ID", false, nil, nil, nil)
	}
	displayName := ""
	if user, hasUser := middleware.GetVerifiedUser(c); hasUser {
		displayName = user.DisplayName
	}
	tokens, err := h.collabSvc.MintSessionTokens(c.Request().Context(), tc, sessionID, displayName)
	if err != nil {
		return h.mapCollabError(err, "failed to mint collaboration and media tokens")
	}
	return c.JSON(http.StatusOK, tokens)
}

func (h *CollabHandler) GetWorkspaceCatchup(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	wsID, err := uuid.Parse(c.Param("workspaceId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid workspace ID", false, nil, nil, nil)
	}
	var sinceSeq int64
	if raw := strings.TrimSpace(c.QueryParam("since_seq")); raw != "" {
		if parsed, parseErr := strconv.ParseInt(raw, 10, 64); parseErr == nil && parsed >= 0 {
			sinceSeq = parsed
		}
	}
	catchup, err := h.collabSvc.GetWorkspaceCatchup(c.Request().Context(), tc, wsID, sinceSeq)
	if err != nil {
		return h.mapCollabError(err, "failed to get workspace catch-up")
	}
	return c.JSON(http.StatusOK, catchup)
}

func (h *CollabHandler) SubmitCommand(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	wsID, err := uuid.Parse(c.Param("workspaceId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid workspace ID", false, nil, nil, nil)
	}
	var in model.SubmitCollabCommandInput
	if err := c.Bind(&in); err != nil {
		return errs.NewBadRequestError("Invalid command payload", false, nil, nil, nil)
	}
	res, err := h.collabSvc.SubmitCommand(c.Request().Context(), tc, wsID, in)
	if err != nil {
		return h.mapCollabError(err, "failed to apply collaboration command")
	}
	return c.JSON(http.StatusOK, res)
}

func (h *CollabHandler) UndoWorkspace(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	wsID, err := uuid.Parse(c.Param("workspaceId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid workspace ID", false, nil, nil, nil)
	}
	var in model.CollabUndoInput
	if c.Request().ContentLength > 0 {
		if err := c.Bind(&in); err != nil {
			return errs.NewBadRequestError("Invalid undo payload", false, nil, nil, nil)
		}
	}
	res, err := h.collabSvc.UndoWorkspace(c.Request().Context(), tc, wsID, in)
	if err != nil {
		return h.mapCollabError(err, "failed to undo workspace operation")
	}
	return c.JSON(http.StatusOK, res)
}

func (h *CollabHandler) BroadcastEphemeral(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewUnauthorizedError("Tenant context missing", false)
	}
	wsID, err := uuid.Parse(c.Param("workspaceId"))
	if err != nil {
		return errs.NewBadRequestError("Invalid workspace ID", false, nil, nil, nil)
	}
	var in model.CollabEphemeralInput
	if err := c.Bind(&in); err != nil {
		return errs.NewBadRequestError("Invalid ephemeral payload", false, nil, nil, nil)
	}
	if err := h.collabSvc.BroadcastEphemeral(c.Request().Context(), tc, wsID, in); err != nil {
		return h.mapCollabError(err, "failed to broadcast ephemeral event")
	}
	return c.NoContent(http.StatusAccepted)
}
