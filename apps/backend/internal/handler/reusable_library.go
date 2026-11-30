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

type ReusableLibraryHandler struct {
	Handler
	reusableSvc *service.ReusableLibraryService
}

func NewReusableLibraryHandler(s *server.Server, reusableSvc *service.ReusableLibraryService) *ReusableLibraryHandler {
	return &ReusableLibraryHandler{
		Handler:     NewHandler(s),
		reusableSvc: reusableSvc,
	}
}

func (h *ReusableLibraryHandler) ListCuratedTemplates(c echo.Context) error {
	if _, ok := middleware.GetTenantContext(c); !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	return c.JSON(http.StatusOK, map[string]any{
		"templates": h.reusableSvc.ListCuratedTemplates(),
	})
}

func (h *ReusableLibraryHandler) CreateLessonFromTemplate(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	var req model.CreateLessonFromTemplateInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}

	doc, err := h.reusableSvc.CreateLessonFromTemplate(c.Request().Context(), tc, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrTemplateNotFound):
			return errs.NewNotFoundError("Template not found", false, nil)
		case errors.Is(err, service.ErrInvalidLessonInput),
			errors.Is(err, service.ErrInvalidBlockPayload):
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to create lesson from template")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusCreated, doc)
}

func (h *ReusableLibraryHandler) List(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	offset, _ := strconv.Atoi(c.QueryParam("offset"))

	items, err := h.reusableSvc.ListItems(c.Request().Context(), tc, model.ListReusableItemsFilter{
		ItemType: c.QueryParam("item_type"),
		Scope:    c.QueryParam("scope"),
		Search:   c.QueryParam("search"),
		Limit:    limit,
		Offset:   offset,
	})
	if err != nil {
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to list reusable library items")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusOK, map[string]any{"items": items})
}

func (h *ReusableLibraryHandler) Create(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	var req model.CreateReusableItemInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}

	item, err := h.reusableSvc.CreateItem(c.Request().Context(), tc, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrInvalidLessonInput),
			errors.Is(err, service.ErrLessonOutlineDepth),
			errors.Is(err, service.ErrInvalidBlockPayload),
			errors.Is(err, service.ErrAttachedResourceInvalid):
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to create reusable library item")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusCreated, item)
}

func (h *ReusableLibraryHandler) Get(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid item ID", false, nil, nil, nil)
	}

	item, err := h.reusableSvc.GetItem(c.Request().Context(), tc, itemID)
	if err != nil {
		if errors.Is(err, repository.ErrReusableItemNotFound) {
			return errs.NewNotFoundError("Library item not found", false, nil)
		}
		if h.server != nil && h.server.Logger != nil {
			h.server.Logger.Error().Err(err).Msg("failed to load reusable library item")
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusOK, item)
}

func (h *ReusableLibraryHandler) Update(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid item ID", false, nil, nil, nil)
	}

	var req model.UpdateReusableItemInput
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}

	item, err := h.reusableSvc.UpdateItem(c.Request().Context(), tc, itemID, req)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrReusableItemNotFound):
			return errs.NewNotFoundError("Library item not found", false, nil)
		case errors.Is(err, service.ErrReusableItemForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		case errors.Is(err, service.ErrInvalidLessonInput):
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to update reusable library item")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, item)
}

func (h *ReusableLibraryHandler) Delete(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}

	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid item ID", false, nil, nil, nil)
	}

	if err := h.reusableSvc.DeleteItem(c.Request().Context(), tc, itemID); err != nil {
		switch {
		case errors.Is(err, repository.ErrReusableItemNotFound):
			return errs.NewNotFoundError("Library item not found", false, nil)
		case errors.Is(err, service.ErrReusableItemForbidden):
			return errs.NewForbiddenError(err.Error(), false)
		default:
			if h.server != nil && h.server.Logger != nil {
				h.server.Logger.Error().Err(err).Msg("failed to delete reusable library item")
			}
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, map[string]string{"status": "deleted"})
}
