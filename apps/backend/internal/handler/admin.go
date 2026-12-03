package handler

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/google/uuid"
	"github.com/labstack/echo/v4"

	"github.com/tutorgrid/tutorgrid/internal/errs"
	"github.com/tutorgrid/tutorgrid/internal/middleware"
	"github.com/tutorgrid/tutorgrid/internal/repository"
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

type AdminHandler struct {
	Handler
	adminSvc *service.AdminService
}

func NewAdminHandler(s *server.Server, adminSvc *service.AdminService) *AdminHandler {
	return &AdminHandler{
		Handler:  NewHandler(s),
		adminSvc: adminSvc,
	}
}

type publicContactRequest struct {
	InquiryType  string `json:"inquiry_type"`
	Name         string `json:"name"`
	Email        string `json:"email"`
	Organization string `json:"organization"`
	RoleTitle    string `json:"role_title"`
	Subject      string `json:"subject"`
	Message      string `json:"message"`
}

func (h *AdminHandler) SubmitPublicContact(c echo.Context) error {
	var req publicContactRequest
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid contact submission payload", false, nil, nil, nil)
	}

	created, err := h.adminSvc.SubmitPublicContact(c.Request().Context(), service.SubmitContactInput{
		InquiryType:  req.InquiryType,
		Name:         req.Name,
		Email:        req.Email,
		Organization: req.Organization,
		RoleTitle:    req.RoleTitle,
		Subject:      req.Subject,
		Message:      req.Message,
		ClientIP:     c.RealIP(),
	})
	if err != nil {
		if errors.Is(err, service.ErrContactRateLimited) {
			return echo.NewHTTPError(http.StatusTooManyRequests, err.Error())
		}
		if errors.Is(err, service.ErrInvalidContactInput) {
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		}
		return errs.NewInternalServerError()
	}

	return c.JSON(http.StatusCreated, map[string]any{
		"inquiry": map[string]any{
			"id":           created.ID,
			"inquiry_type": created.InquiryType,
			"status":       created.Status,
			"created_at":   created.CreatedAt,
		},
		"message": "Your message has been received. Our team will respond shortly.",
	})
}

func (h *AdminHandler) GetOverview(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	ov, err := h.adminSvc.GetOverview(c.Request().Context(), user.ID)
	if err != nil {
		return errs.NewInternalServerError()
	}
	return c.JSON(http.StatusOK, map[string]any{"overview": ov})
}

func (h *AdminHandler) GetSystemHealth(c echo.Context) error {
	ctx, cancel := context.WithTimeout(c.Request().Context(), 5*time.Second)
	defer cancel()

	checks := map[string]any{}
	overallHealthy := true

	dbStart := time.Now()
	if err := h.server.DB.Pool.Ping(ctx); err != nil {
		checks["database"] = map[string]any{"status": "unhealthy", "latency_ms": time.Since(dbStart).Milliseconds(), "error": err.Error()}
		overallHealthy = false
	} else {
		checks["database"] = map[string]any{"status": "healthy", "latency_ms": time.Since(dbStart).Milliseconds()}
	}

	if h.server.Redis != nil {
		rStart := time.Now()
		if err := h.server.Redis.Ping(ctx).Err(); err != nil {
			checks["redis"] = map[string]any{"status": "unhealthy", "latency_ms": time.Since(rStart).Milliseconds(), "error": err.Error()}
			overallHealthy = false
		} else {
			checks["redis"] = map[string]any{"status": "healthy", "latency_ms": time.Since(rStart).Milliseconds()}
		}
	} else {
		checks["redis"] = map[string]any{"status": "unconfigured"}
	}

	if h.server.Job != nil && h.server.Job.IsConnected() {
		checks["nats"] = map[string]any{"status": "healthy"}
	} else {
		checks["nats"] = map[string]any{"status": "degraded"}
	}

	checks["storage_b2"] = map[string]any{
		"status": "configured",
		"bucket": h.server.Config.Storage.Bucket,
		"region": h.server.Config.Storage.Region,
	}
	if h.server.Config.Scanner.Configured() {
		checks["malware_scanner"] = map[string]any{
			"status":                   "configured",
			"provider":                 "cloudmersive",
			"enforce_learner_gate":     h.server.Config.Scanner.EnforceLearnerCleanGate,
		}
	} else {
		checks["malware_scanner"] = map[string]any{
			"status":               "disabled",
			"enforce_learner_gate": h.server.Config.Scanner.EnforceLearnerCleanGate,
		}
	}
	checks["billing_bachs"] = map[string]any{
		"status":             h.server.Config.Billing.Mode(),
		"configured":         h.server.Config.Billing.Configured(),
		"webhook_configured": h.server.Config.Billing.WebhookConfigured(),
	}
	checks["livekit"] = map[string]any{
		"configured": h.server.Config.LiveKit.Configured(),
	}

	status := "healthy"
	if !overallHealthy {
		status = "degraded"
	}

	return c.JSON(http.StatusOK, map[string]any{
		"status":      status,
		"environment": h.server.Config.Primary.Env,
		"timestamp":   time.Now().UTC(),
		"checks":      checks,
	})
}

func (h *AdminHandler) ListTenants(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	tenants, err := h.adminSvc.ListTenants(
		c.Request().Context(),
		user.ID,
		c.QueryParam("search"),
		c.QueryParam("status"),
		c.QueryParam("plan"),
		limit,
	)
	if err != nil {
		if errors.Is(err, service.ErrInvalidAdminInput) {
			return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
		}
		return errs.NewInternalServerError()
	}
	return c.JSON(http.StatusOK, map[string]any{"tenants": tenants})
}

func (h *AdminHandler) ListTenantCreditLedger(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	tenantID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid workspace ID", false, nil, nil, nil)
	}
	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	ledger, err := h.adminSvc.ListTenantCreditLedger(c.Request().Context(), user.ID, tenantID, limit)
	if err != nil {
		return errs.NewInternalServerError()
	}
	return c.JSON(http.StatusOK, map[string]any{"ledger": ledger})
}

func (h *AdminHandler) UpdateTenantPlan(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	tenantID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid workspace ID", false, nil, nil, nil)
	}
	var req struct {
		PlanTier string `json:"plan_tier"`
		Reason   string `json:"reason"`
	}
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	updated, err := h.adminSvc.UpdateTenantPlanTier(c.Request().Context(), user.ID, tenantID, req.PlanTier, req.Reason)
	if err != nil {
		return mapAdminServiceError(err)
	}
	return c.JSON(http.StatusOK, map[string]any{"tenant": updated})
}

func (h *AdminHandler) AdjustTenantCredits(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	tenantID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid workspace ID", false, nil, nil, nil)
	}
	var req struct {
		DeltaMinutes int    `json:"delta_minutes"`
		Source       string `json:"source"`
		Reason       string `json:"reason"`
	}
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	entry, newBalance, err := h.adminSvc.AdjustTenantCredits(
		c.Request().Context(),
		user.ID,
		tenantID,
		req.DeltaMinutes,
		req.Source,
		req.Reason,
	)
	if err != nil {
		return mapAdminServiceError(err)
	}
	return c.JSON(http.StatusOK, map[string]any{
		"entry":                       entry,
		"live_credit_minutes_balance": newBalance,
	})
}

func (h *AdminHandler) UpdateTenantStatus(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	tenantID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid workspace ID", false, nil, nil, nil)
	}
	var req struct {
		Status string `json:"status"`
		Reason string `json:"reason"`
	}
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	updated, err := h.adminSvc.SetTenantStatus(c.Request().Context(), user.ID, tenantID, req.Status, req.Reason)
	if err != nil {
		return mapAdminServiceError(err)
	}
	return c.JSON(http.StatusOK, map[string]any{"tenant": updated})
}

func (h *AdminHandler) ListUsers(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	onlyAdmins := c.QueryParam("only_admins") == "true"
	users, err := h.adminSvc.ListUsers(c.Request().Context(), user.ID, c.QueryParam("search"), onlyAdmins, limit)
	if err != nil {
		return errs.NewInternalServerError()
	}
	return c.JSON(http.StatusOK, map[string]any{"users": users})
}

func (h *AdminHandler) SetUserPlatformAdmin(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	targetID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid user ID", false, nil, nil, nil)
	}
	var req struct {
		IsPlatformAdmin bool   `json:"is_platform_admin"`
		Reason          string `json:"reason"`
	}
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	updated, err := h.adminSvc.SetUserPlatformAdmin(c.Request().Context(), user.ID, targetID, req.IsPlatformAdmin, req.Reason)
	if err != nil {
		return mapAdminServiceError(err)
	}
	return c.JSON(http.StatusOK, map[string]any{"user": updated})
}

func (h *AdminHandler) ListSecurityResources(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	items, err := h.adminSvc.ListSecurityResources(c.Request().Context(), user.ID, c.QueryParam("scan_status"), limit)
	if err != nil {
		return mapAdminServiceError(err)
	}
	return c.JSON(http.StatusOK, map[string]any{"resources": items})
}

func (h *AdminHandler) TriggerResourceRescan(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	resourceID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid resource ID", false, nil, nil, nil)
	}
	var req struct {
		Reason string `json:"reason"`
	}
	_ = c.Bind(&req)
	if err := h.adminSvc.TriggerResourceRescan(c.Request().Context(), user.ID, resourceID, req.Reason); err != nil {
		return mapAdminServiceError(err)
	}
	return c.JSON(http.StatusOK, map[string]any{"status": "queued"})
}

func (h *AdminHandler) ListInquiries(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	items, err := h.adminSvc.ListContactInquiries(c.Request().Context(), user.ID, c.QueryParam("status"), limit)
	if err != nil {
		return mapAdminServiceError(err)
	}
	return c.JSON(http.StatusOK, map[string]any{"inquiries": items})
}

func (h *AdminHandler) UpdateInquiry(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	inquiryID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errs.NewBadRequestError("Invalid inquiry ID", false, nil, nil, nil)
	}
	var req struct {
		Status     string `json:"status"`
		AdminNotes string `json:"admin_notes"`
	}
	if err := c.Bind(&req); err != nil {
		return errs.NewBadRequestError("Invalid request body", false, nil, nil, nil)
	}
	updated, err := h.adminSvc.UpdateContactInquiry(c.Request().Context(), user.ID, inquiryID, req.Status, req.AdminNotes)
	if err != nil {
		return mapAdminServiceError(err)
	}
	return c.JSON(http.StatusOK, map[string]any{"inquiry": updated})
}

func (h *AdminHandler) ListAuditLogs(c echo.Context) error {
	user, ok := middleware.GetVerifiedUser(c)
	if !ok {
		return errs.NewUnauthorizedError("Unauthorized", false)
	}
	limit, _ := strconv.Atoi(c.QueryParam("limit"))
	logs, err := h.adminSvc.ListAdminAuditLogs(c.Request().Context(), user.ID, limit)
	if err != nil {
		return errs.NewInternalServerError()
	}
	return c.JSON(http.StatusOK, map[string]any{"audit_logs": logs})
}

func mapAdminServiceError(err error) error {
	switch {
	case errors.Is(err, service.ErrInvalidAdminInput),
		errors.Is(err, service.ErrInvalidAdminAuditReason),
		errors.Is(err, repository.ErrInsufficientCredits),
		errors.Is(err, repository.ErrCannotDemoteSelf):
		return errs.NewBadRequestError(err.Error(), false, nil, nil, nil)
	case errors.Is(err, repository.ErrAdminTenantNotFound),
		errors.Is(err, repository.ErrAdminUserNotFound),
		errors.Is(err, repository.ErrAdminInquiryNotFound),
		errors.Is(err, repository.ErrAdminResourceNotFound):
		return errs.NewNotFoundError(err.Error(), false, nil)
	default:
		return errs.NewInternalServerError()
	}
}
