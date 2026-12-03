package handler

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/google/uuid"
	"github.com/labstack/echo/v4"

	"github.com/tutorgrid/tutorgrid/internal/errs"
	"github.com/tutorgrid/tutorgrid/internal/middleware"
	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/repository"
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

type WhiteboardHandler struct {
	Handler
	whiteboardSvc *service.WhiteboardService
}

func NewWhiteboardHandler(s *server.Server, whiteboardSvc *service.WhiteboardService) *WhiteboardHandler {
	return &WhiteboardHandler{
		Handler:       NewHandler(s),
		whiteboardSvc: whiteboardSvc,
	}
}

func (h *WhiteboardHandler) List(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	offset, _ := strconv.Atoi(c.QueryParam("offset"))

	var lessonIDPtr *uuid.UUID
	if rawLessonID := c.QueryParam("lesson_id"); rawLessonID != "" {
		parsed, err := uuid.Parse(rawLessonID)
		if err != nil {
			return errs.NewBadRequestError("Invalid lesson_id query parameter", false, nil, nil, nil)
		}
		lessonIDPtr = &parsed
	}

	items, err := h.whiteboardSvc.ListBoards(c.Request().Context(), tc, model.ListWhiteboardsFilter{
		Search:    c.QueryParam("search"),
		Subject:   c.QueryParam("subject"),
		GradeBand: c.QueryParam("grade_band"),
		Status:    c.QueryParam("status"),
		LessonID:  lessonIDPtr,
		Limit:     limit,
		Offset:    offset,
	})
	if err != nil {
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to list whiteboards")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusOK, map[string]any{"boards": items})
}

func (h *WhiteboardHandler) Create(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	var req model.CreateWhiteboardInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}

	detail, err := h.whiteboardSvc.CreateBoard(c.Request().Context(), tc, req)
	if err != nil {
		if errors.Is(err, service.ErrInvalidWhiteboardInput) || errors.Is(err, service.ErrLinkedLessonInvalid) {
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		}
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to create whiteboard")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusCreated, detail)
}

func (h *WhiteboardHandler) Get(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid whiteboard ID", false, nil, nil, nil)
	}

	detail, err := h.whiteboardSvc.GetBoard(c.Request().Context(), tc, boardID)
	if err != nil {
		if errors.Is(err, repository.ErrWhiteboardNotFound) {
			return errs.NewNotFoundError("Whiteboard not found", false, nil)
		}
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to load whiteboard")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusOK, detail)
}

func (h *WhiteboardHandler) SaveDraft(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid whiteboard ID", false, nil, nil, nil)
	}

	var req model.SaveWhiteboardDraftInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}

	detail, err := h.whiteboardSvc.SaveDraft(c.Request().Context(), tc, boardID, req)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrWhiteboardNotFound):
			return errs.NewNotFoundError("Whiteboard not found", false, nil)
		case errors.Is(err, service.ErrWhiteboardForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		case errors.Is(err, repository.ErrDraftRevisionConflict):
			code := "DRAFT_REVISION_CONFLICT"
			return errs.NewConflictError(
				"This whiteboard was modified elsewhere. Reload to get the latest draft before saving.",
				false,
				&code,
			)
		case errors.Is(err, service.ErrInvalidWhiteboardInput),
			errors.Is(err, service.ErrLinkedLessonInvalid):
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to save whiteboard draft")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, detail)
}

func (h *WhiteboardHandler) Publish(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid whiteboard ID", false, nil, nil, nil)
	}

	var req model.PublishWhiteboardInput
	if c.Request().ContentLength != 0 {
		if err := c.Bind(&req); err != nil {
			return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
		}
	}

	board, version, err := h.whiteboardSvc.PublishBoard(c.Request().Context(), tc, boardID, req)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrWhiteboardNotFound):
			return errs.NewNotFoundError("Whiteboard not found", false, nil)
		case errors.Is(err, service.ErrWhiteboardForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		case errors.Is(err, repository.ErrDraftRevisionConflict):
			code := "DRAFT_REVISION_CONFLICT"
			return errs.NewConflictError(
				"This whiteboard was modified elsewhere. Save or reload before publishing.",
				false,
				&code,
			)
		case errors.Is(err, service.ErrInvalidWhiteboardInput):
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to publish whiteboard version")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusCreated, map[string]any{
		"board":   board,
		"version": version,
	})
}

func (h *WhiteboardHandler) ListVersions(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid whiteboard ID", false, nil, nil, nil)
	}

	versions, err := h.whiteboardSvc.ListVersions(c.Request().Context(), tc, boardID)
	if err != nil {
		if errors.Is(err, repository.ErrWhiteboardNotFound) {
			return errs.NewNotFoundError("Whiteboard not found", false, nil)
		}
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to list whiteboard versions")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusOK, map[string]any{"versions": versions})
}

func (h *WhiteboardHandler) GetVersion(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid whiteboard ID", false, nil, nil, nil)
	}

	versionNumber, err := strconv.Atoi(c.Param("versionNumber"))
	if err != nil || versionNumber < 1 {
		return errs.NewBadRequestError("Invalid version number", false, nil, nil, nil)
	}

	detail, err := h.whiteboardSvc.GetVersion(c.Request().Context(), tc, boardID, versionNumber)
	if err != nil {
		if errors.Is(err, repository.ErrWhiteboardNotFound) || errors.Is(err, repository.ErrWhiteboardVersionNotFound) {
			return errs.NewNotFoundError("Whiteboard version not found", false, nil)
		}
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to load whiteboard version")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusOK, detail)
}

func (h *WhiteboardHandler) RestoreVersion(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid whiteboard ID", false, nil, nil, nil)
	}

	versionNumber, err := strconv.Atoi(c.Param("versionNumber"))
	if err != nil || versionNumber < 1 {
		return errs.NewBadRequestError("Invalid version number", false, nil, nil, nil)
	}

	var req model.RestoreWhiteboardVersionInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}

	detail, err := h.whiteboardSvc.RestoreVersionToDraft(
		c.Request().Context(),
		tc,
		boardID,
		versionNumber,
		req.ExpectedDraftRevision,
	)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrWhiteboardNotFound),
			errors.Is(err, repository.ErrWhiteboardVersionNotFound):
			return errs.NewNotFoundError("Whiteboard version not found", false, nil)
		case errors.Is(err, service.ErrWhiteboardForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		case errors.Is(err, repository.ErrDraftRevisionConflict):
			code := "DRAFT_REVISION_CONFLICT"
			return errs.NewConflictError(
				"This whiteboard was modified elsewhere. Reload before restoring a version.",
				false,
				&code,
			)
		case errors.Is(err, service.ErrInvalidWhiteboardInput):
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to restore whiteboard version")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, detail)
}

func (h *WhiteboardHandler) Duplicate(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid whiteboard ID", false, nil, nil, nil)
	}

	detail, err := h.whiteboardSvc.DuplicateBoard(c.Request().Context(), tc, boardID)
	if err != nil {
		if errors.Is(err, repository.ErrWhiteboardNotFound) {
			return errs.NewNotFoundError("Whiteboard not found", false, nil)
		}
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to duplicate whiteboard")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusCreated, detail)
}

func (h *WhiteboardHandler) Archive(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid whiteboard ID", false, nil, nil, nil)
	}

	board, err := h.whiteboardSvc.ArchiveBoard(c.Request().Context(), tc, boardID)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrWhiteboardNotFound):
			return errs.NewNotFoundError("Whiteboard not found", false, nil)
		case errors.Is(err, service.ErrWhiteboardForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to archive whiteboard")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, map[string]any{"board": board})
}

func (h *WhiteboardHandler) Unarchive(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid whiteboard ID", false, nil, nil, nil)
	}

	board, err := h.whiteboardSvc.UnarchiveBoard(c.Request().Context(), tc, boardID)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrWhiteboardNotFound):
			return errs.NewNotFoundError("Whiteboard not found", false, nil)
		case errors.Is(err, service.ErrWhiteboardForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to unarchive whiteboard")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, map[string]any{"board": board})
}

func (h *WhiteboardHandler) Delete(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	boardID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid whiteboard ID", false, nil, nil, nil)
	}

	if err := h.whiteboardSvc.DeleteBoard(c.Request().Context(), tc, boardID); err != nil {
		switch {
		case errors.Is(err, repository.ErrWhiteboardNotFound):
			return errs.NewNotFoundError("Whiteboard not found", false, nil)
		case errors.Is(err, service.ErrWhiteboardForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		case errors.Is(err, service.ErrWhiteboardPublishedDel):
			code := "WHITEBOARD_ALREADY_PUBLISHED"
			return errs.NewConflictError(err.Error(), false, &code)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to delete whiteboard")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, map[string]string{"status": "deleted"})
}
