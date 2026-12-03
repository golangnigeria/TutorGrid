package handler

import (
	"errors"
	"io"
	"net/http"

	"github.com/labstack/echo/v4"

	"github.com/tutorgrid/tutorgrid/internal/errs"
	"github.com/tutorgrid/tutorgrid/internal/middleware"
	"github.com/tutorgrid/tutorgrid/internal/repository"
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

type BillingHandler struct {
	Handler
	billingSvc *service.BillingService
}

func NewBillingHandler(s *server.Server, billingSvc *service.BillingService) *BillingHandler {
	return &BillingHandler{
		Handler:    NewHandler(s),
		billingSvc: billingSvc,
	}
}

func (h *BillingHandler) GetSummary(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	summary, err := h.billingSvc.GetSummary(c.Request().Context(), tc)
	if err != nil {
		return errs.NewInternalServerError()
	}
	return c.JSON(http.StatusOK, map[string]any{"billing": summary})
}

func (h *BillingHandler) CreateCheckout(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	var req struct {
		PackSKU string `json:"pack_sku"`
	}
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid checkout request", false, nil, nil, nil)
	}

	session, err := h.billingSvc.CreateCheckout(c.Request().Context(), tc, req.PackSKU)
	if err != nil {
		if errors.Is(err, service.ErrInvalidPackSKU) {
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		}
		if errors.Is(err, service.ErrBillingNotConfigured) {
			return echo.NewHTTPError(http.StatusServiceUnavailable, "Bachs checkout is not configured yet on this server")
		}
		h.server.Logger.Error().Err(err).Str("tenant_id", tc.TenantID.String()).Msg("failed to create bachs checkout session")
		return echo.NewHTTPError(http.StatusBadGateway, "Unable to create Bachs checkout session")
	}

	return c.JSON(http.StatusCreated, map[string]any{"checkout": session})
}

func (h *BillingHandler) VerifyCheckout(c echo.Context) error {
	tc, ok := middleware.GetTenantContext(c)
	if !ok {
		return errs.NewForbiddenError("Tenant context required", false)
	}
	checkoutID := c.Param("checkoutId")
	if checkoutID == "" {
		return errs.NewBadRequestError("Checkout ID is required", false, nil, nil, nil)
	}

	session, newlyCredited, err := h.billingSvc.VerifyCheckout(c.Request().Context(), tc, checkoutID)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCheckoutSessionNotFound):
			return errs.NewNotFoundError("Checkout session not found for this workspace", false, nil)
		case errors.Is(err, service.ErrCheckoutNotYetPaid):
			return c.JSON(http.StatusAccepted, map[string]any{
				"checkout":       session,
				"newly_credited": false,
				"status":         "pending",
			})
		case errors.Is(err, service.ErrBillingNotConfigured):
			return echo.NewHTTPError(http.StatusServiceUnavailable, "Bachs billing is not configured")
		default:
			h.server.Logger.Error().Err(err).Str("checkout_id", checkoutID).Msg("failed to verify bachs checkout session")
			return echo.NewHTTPError(http.StatusBadGateway, "Unable to verify checkout status with Bachs")
		}
	}

	return c.JSON(http.StatusOK, map[string]any{
		"checkout":       session,
		"newly_credited": newlyCredited,
		"status":         "completed",
	})
}

// HandleBachsWebhook receives signed Bachs.io webhook deliveries (no session cookie; HMAC-SHA256 verified).
func (h *BillingHandler) HandleBachsWebhook(c echo.Context) error {
	rawBody, err := io.ReadAll(io.LimitReader(c.Request().Body, 1<<20))
	if err != nil {
		return errs.NewBadRequestError("Unable to read webhook body", false, nil, nil, nil)
	}

	res, err := h.billingSvc.HandleBachsWebhook(
		c.Request().Context(),
		rawBody,
		c.Request().Header.Get("X-Bachs-Signature-V2"),
		c.Request().Header.Get("X-Bachs-Signature"),
		c.Request().Header.Get("X-Bachs-Timestamp"),
	)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrWebhookNotConfigured):
			return echo.NewHTTPError(http.StatusServiceUnavailable, "Bachs webhook secret is not configured")
		case errors.Is(err, service.ErrInvalidWebhookSig), errors.Is(err, service.ErrExpiredWebhookTs):
			return errs.NewUnauthorizedError(err.Error(), false)
		default:
			h.server.Logger.Error().Err(err).Msg("failed to process bachs webhook")
			return errs.NewInternalServerError()
		}
	}

	return c.JSON(http.StatusOK, res)
}
