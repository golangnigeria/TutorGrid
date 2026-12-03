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

type LessonHandler struct {
	Handler
	lessonSvc *service.LessonService
}

func NewLessonHandler(s *server.Server, lessonSvc *service.LessonService) *LessonHandler {
	return &LessonHandler{
		Handler:   NewHandler(s),
		lessonSvc: lessonSvc,
	}
}

func (h *LessonHandler) List(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	offset, _ := strconv.Atoi(c.QueryParam("offset"))

	items, err := h.lessonSvc.ListLessons(c.Request().Context(), tc, model.ListLessonsFilter{
		Search:    c.QueryParam("search"),
		Subject:   c.QueryParam("subject"),
		GradeBand: c.QueryParam("grade_band"),
		Status:    c.QueryParam("status"),
		Limit:     limit,
		Offset:    offset,
	})
	if err != nil {
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to list lessons")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusOK, map[string]any{"lessons": items})
}

func (h *LessonHandler) Create(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	var req model.CreateLessonInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}

	doc, err := h.lessonSvc.CreateLesson(c.Request().Context(), tc, req)
	if err != nil {
		if errors.Is(err, service.ErrInvalidLessonInput) {
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		}
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to create lesson")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusCreated, doc)
}

func (h *LessonHandler) Get(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	lessonID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid lesson ID", false, nil, nil, nil)
	}

	doc, err := h.lessonSvc.GetLesson(c.Request().Context(), tc, lessonID)
	if err != nil {
		if errors.Is(err, repository.ErrLessonNotFound) {
			return errs.NewNotFoundError("Lesson not found", false, nil)
		}
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to load lesson")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusOK, doc)
}

func (h *LessonHandler) SaveDraft(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	lessonID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid lesson ID", false, nil, nil, nil)
	}

	var req model.SaveLessonDraftInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}

	doc, err := h.lessonSvc.SaveDraft(c.Request().Context(), tc, lessonID, req)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrLessonNotFound):
			return errs.NewNotFoundError("Lesson not found", false, nil)
		case errors.Is(err, service.ErrLessonForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		case errors.Is(err, repository.ErrDraftRevisionConflict):
			code := "DRAFT_REVISION_CONFLICT"
			return errs.NewConflictError(
				"This lesson was modified elsewhere. Reload to get the latest draft before saving.",
				false,
				&code,
			)
		case errors.Is(err, service.ErrInvalidLessonInput),
			errors.Is(err, service.ErrLessonOutlineDepth),
			errors.Is(err, service.ErrInvalidBlockPayload),
			errors.Is(err, service.ErrAttachedResourceInvalid),
			errors.Is(err, service.ErrLinkedBoardInvalid):
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to save lesson draft")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, doc)
}

func (h *LessonHandler) Duplicate(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	lessonID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid lesson ID", false, nil, nil, nil)
	}

	doc, err := h.lessonSvc.DuplicateLesson(c.Request().Context(), tc, lessonID)
	if err != nil {
		if errors.Is(err, repository.ErrLessonNotFound) {
			return errs.NewNotFoundError("Lesson not found", false, nil)
		}
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to duplicate lesson")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusCreated, doc)
}

func (h *LessonHandler) Archive(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	lessonID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid lesson ID", false, nil, nil, nil)
	}

	lesson, err := h.lessonSvc.ArchiveLesson(c.Request().Context(), tc, lessonID)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrLessonNotFound):
			return errs.NewNotFoundError("Lesson not found", false, nil)
		case errors.Is(err, service.ErrLessonForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to archive lesson")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, map[string]any{"lesson": lesson})
}

func (h *LessonHandler) Unarchive(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	lessonID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid lesson ID", false, nil, nil, nil)
	}

	lesson, err := h.lessonSvc.UnarchiveLesson(c.Request().Context(), tc, lessonID)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrLessonNotFound):
			return errs.NewNotFoundError("Lesson not found", false, nil)
		case errors.Is(err, service.ErrLessonForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to unarchive lesson")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, map[string]any{"lesson": lesson})
}

func (h *LessonHandler) Delete(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	lessonID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid lesson ID", false, nil, nil, nil)
	}

	if err := h.lessonSvc.DeleteLesson(c.Request().Context(), tc, lessonID); err != nil {
		switch {
		case errors.Is(err, repository.ErrLessonNotFound):
			return errs.NewNotFoundError("Lesson not found", false, nil)
		case errors.Is(err, service.ErrLessonForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		case errors.Is(err, service.ErrLessonAlreadyPublished):
			code := "LESSON_ALREADY_PUBLISHED"
			return errs.NewConflictError(err.Error(), false, &code)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to delete lesson")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, map[string]string{"status": "deleted"})
}

func (h *LessonHandler) Publish(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	lessonID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid lesson ID", false, nil, nil, nil)
	}

	var req model.PublishLessonInput
	if c.Request().ContentLength != 0 {
		if err := c.Bind(&req); err != nil {
			return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
		}
	}

	lesson, version, err := h.lessonSvc.PublishLesson(c.Request().Context(), tc, lessonID, req)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrLessonNotFound):
			return errs.NewNotFoundError("Lesson not found", false, nil)
		case errors.Is(err, service.ErrLessonForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		case errors.Is(err, repository.ErrDraftRevisionConflict):
			code := "DRAFT_REVISION_CONFLICT"
			return errs.NewConflictError(
				"This lesson was modified elsewhere. Save or reload before publishing.",
				false,
				&code,
			)
		case errors.Is(err, service.ErrLessonEmptyOutline),
			errors.Is(err, service.ErrInvalidLessonInput):
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to publish lesson version")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusCreated, map[string]any{
		"lesson":  lesson,
		"version": version,
	})
}

func (h *LessonHandler) ListVersions(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	lessonID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid lesson ID", false, nil, nil, nil)
	}

	versions, err := h.lessonSvc.ListVersions(c.Request().Context(), tc, lessonID)
	if err != nil {
		if errors.Is(err, repository.ErrLessonNotFound) {
			return errs.NewNotFoundError("Lesson not found", false, nil)
		}
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to list lesson versions")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusOK, map[string]any{"versions": versions})
}

func (h *LessonHandler) GetVersion(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	lessonID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid lesson ID", false, nil, nil, nil)
	}

	versionNumber, err := strconv.Atoi(c.Param("versionNumber"))
	if err != nil || versionNumber < 1 {
		return errs.NewBadRequestError("Invalid version number", false, nil, nil, nil)
	}

	detail, err := h.lessonSvc.GetVersion(c.Request().Context(), tc, lessonID, versionNumber)
	if err != nil {
		if errors.Is(err, repository.ErrLessonNotFound) || errors.Is(err, repository.ErrLessonVersionNotFound) {
			return errs.NewNotFoundError("Lesson version not found", false, nil)
		}
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to load lesson version")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusOK, detail)
}

func (h *LessonHandler) RestoreVersion(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	lessonID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid lesson ID", false, nil, nil, nil)
	}

	versionNumber, err := strconv.Atoi(c.Param("versionNumber"))
	if err != nil || versionNumber < 1 {
		return errs.NewBadRequestError("Invalid version number", false, nil, nil, nil)
	}

	var req model.RestoreLessonVersionInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}

	doc, err := h.lessonSvc.RestoreVersionToDraft(
		c.Request().Context(),
		tc,
		lessonID,
		versionNumber,
		req.ExpectedDraftRevision,
	)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrLessonNotFound),
			errors.Is(err, repository.ErrLessonVersionNotFound):
			return errs.NewNotFoundError("Lesson version not found", false, nil)
		case errors.Is(err, service.ErrLessonForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		case errors.Is(err, repository.ErrDraftRevisionConflict):
			code := "DRAFT_REVISION_CONFLICT"
			return errs.NewConflictError(
				"This lesson was modified elsewhere. Reload before restoring a version.",
				false,
				&code,
			)
		case errors.Is(err, service.ErrInvalidLessonInput):
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to restore lesson version")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, doc)
}
