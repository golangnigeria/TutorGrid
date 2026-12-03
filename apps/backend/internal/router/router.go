package router

import (
	"net/http"

	"github.com/labstack/echo/v4"
	echoMiddleware "github.com/labstack/echo/v4/middleware"
	"github.com/tutorgrid/tutorgrid/internal/handler"
	"github.com/tutorgrid/tutorgrid/internal/middleware"
	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
	"golang.org/x/time/rate"
)

func NewRouter(s *server.Server, h *handler.Handlers, services *service.Services) *echo.Echo {
	middlewares := middleware.NewMiddlewares(s, services.Auth, services.Tenancy)

	router := echo.New()

	router.HTTPErrorHandler = middlewares.Global.GlobalErrorHandler

	// global middlewares
	router.Use(
		echoMiddleware.RateLimiterWithConfig(echoMiddleware.RateLimiterConfig{
			Store: echoMiddleware.NewRateLimiterMemoryStore(rate.Limit(20)),
			DenyHandler: func(c echo.Context, identifier string, err error) error {
				if rateLimitMiddleware := middlewares.RateLimit; rateLimitMiddleware != nil {
					rateLimitMiddleware.RecordRateLimitHit(c.Path())
				}

				s.Logger.Warn().
					Str("request_id", middleware.GetRequestID(c)).
					Str("identifier", identifier).
					Str("path", c.Path()).
					Str("method", c.Request().Method).
					Str("ip", c.RealIP()).
					Msg("rate limit exceeded")

				return echo.NewHTTPError(http.StatusTooManyRequests, "Rate limit exceeded")
			},
		}),
		middlewares.Global.CORS(),
		middlewares.Global.Secure(),
		middleware.RequestID(),
		middlewares.Tracing.NewRelicMiddleware(),
		middlewares.Tracing.EnhanceTracing(),
		middlewares.ContextEnhancer.EnhanceContext(),
		middlewares.Global.RequestLogger(),
		middlewares.Global.Recover(),
	)

	// register system routes
	registerSystemRoutes(router, h)

	// mount embedded Limen OAuth (Google & GitHub) and session routes
	if services != nil && services.Auth != nil {
		router.Any("/auth/*", echo.WrapHandler(services.Auth.Handler()))
	}

	// register versioned routes
	v1 := router.Group("/api/v1")

	// Public unauthenticated endpoints (rate-limited contact/pilot form & HMAC-verified Bachs webhooks)
	if h.Admin != nil {
		v1.POST("/public/contact", h.Admin.SubmitPublicContact)
	}
	if h.Billing != nil {
		v1.POST("/webhooks/bachs", h.Billing.HandleBachsWebhook)
	}

	authed := v1.Group("", middlewares.Auth.RequireAuth)

	authed.GET("/me", h.Tenancy.Me)
	authed.PATCH("/me", h.Tenancy.UpdateMe)
	authed.GET("/me/invitations", h.Tenancy.ListMyPendingInvitations)
	authed.POST("/me/invitations/:id/accept", h.Tenancy.AcceptMyInvitation)
	authed.POST("/auth/logout", h.Tenancy.Logout)
	authed.POST("/tenants", h.Tenancy.CreateTenant)
	authed.POST("/session/active-tenant", h.Tenancy.SetActiveTenant)
	authed.POST("/invitations/accept", h.Tenancy.AcceptInvitation)

	// tenant-scoped RLS + RBAC routes
	tenantScoped := authed.Group("/tenants/current", middlewares.Auth.RequireTenant)
	tenantScoped.PATCH("", h.Tenancy.UpdateCurrentTenant,
		middlewares.Auth.RequirePermission(model.PermissionTenantManageSettings))
	tenantScoped.GET("/members", h.Tenancy.ListCurrentMembers,
		middlewares.Auth.RequirePermission(model.PermissionTenantReadMembers))
	tenantScoped.GET("/invitations", h.Tenancy.ListCurrentInvitations,
		middlewares.Auth.RequirePermission(model.PermissionTenantInviteMember))
	tenantScoped.POST("/invitations", h.Tenancy.CreateInvitation,
		middlewares.Auth.RequirePermission(model.PermissionTenantInviteMember))
	tenantScoped.DELETE("/invitations/:id", h.Tenancy.RevokeInvitation,
		middlewares.Auth.RequirePermission(model.PermissionTenantRevokeInvite))

	// tenant-scoped Resource Library routes (Backblaze B2 direct presigned upload/download)
	resources := authed.Group("/resources", middlewares.Auth.RequireTenant)
	resources.GET("", h.Resource.List,
		middlewares.Auth.RequirePermission(model.PermissionResourceRead))
	resources.POST("/upload-url", h.Resource.RequestUploadURL,
		middlewares.Auth.RequirePermission(model.PermissionResourceWrite))
	resources.POST("/:id/complete", h.Resource.CompleteUpload,
		middlewares.Auth.RequirePermission(model.PermissionResourceWrite))
	resources.POST("/:id/rescan", h.Resource.Rescan,
		middlewares.Auth.RequirePermission(model.PermissionResourceWrite))
	resources.GET("/:id/download-url", h.Resource.GetDownloadURL,
		middlewares.Auth.RequirePermission(model.PermissionClassroomJoin))
	resources.DELETE("/:id", h.Resource.Delete,
		middlewares.Auth.RequirePermission(model.PermissionResourceWrite))

	// tenant-scoped Lesson Studio routes (Slices 4a–4c: teacher & admin authoring; learners receive 403)
	lessons := authed.Group("/lessons",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionLessonAuthor),
	)
	lessons.GET("", h.Lesson.List)
	lessons.POST("", h.Lesson.Create)
	lessons.POST("/from-template", h.ReusableLibrary.CreateLessonFromTemplate)
	lessons.GET("/:id", h.Lesson.Get)
	lessons.PUT("/:id/draft", h.Lesson.SaveDraft)
	lessons.POST("/:id/publish", h.Lesson.Publish)
	lessons.GET("/:id/versions", h.Lesson.ListVersions)
	lessons.GET("/:id/versions/:versionNumber", h.Lesson.GetVersion)
	lessons.POST("/:id/versions/:versionNumber/restore", h.Lesson.RestoreVersion)
	lessons.POST("/:id/duplicate", h.Lesson.Duplicate)
	lessons.POST("/:id/archive", h.Lesson.Archive)
	lessons.POST("/:id/unarchive", h.Lesson.Unarchive)
	lessons.DELETE("/:id", h.Lesson.Delete)

	// tenant-scoped Reusable Library routes (curated templates, personal & workspace templates/sections/blocks)
	reusable := authed.Group("/reusable-library",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionLessonAuthor),
	)
	reusable.GET("/curated-templates", h.ReusableLibrary.ListCuratedTemplates)
	reusable.GET("", h.ReusableLibrary.List)
	reusable.POST("", h.ReusableLibrary.Create)
	reusable.GET("/:id", h.ReusableLibrary.Get)
	reusable.PATCH("/:id", h.ReusableLibrary.Update)
	reusable.DELETE("/:id", h.ReusableLibrary.Delete)

	// tenant-scoped Educational Whiteboard routes (Phase 3 / Slice 5a + board-direct live mode)
	// Read routes allow workspace learners (PermissionClassroomJoin) to view published/live boards.
	whiteboardsRead := authed.Group("/whiteboards",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionClassroomJoin),
	)
	whiteboardsRead.GET("", h.Whiteboard.List)
	whiteboardsRead.GET("/:id", h.Whiteboard.Get)

	whiteboards := authed.Group("/whiteboards",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionLessonAuthor),
	)
	whiteboards.POST("", h.Whiteboard.Create)
	whiteboards.PUT("/:id/draft", h.Whiteboard.SaveDraft)
	whiteboards.POST("/:id/publish", h.Whiteboard.Publish)
	whiteboards.GET("/:id/versions", h.Whiteboard.ListVersions)
	whiteboards.GET("/:id/versions/:versionNumber", h.Whiteboard.GetVersion)
	whiteboards.POST("/:id/versions/:versionNumber/restore", h.Whiteboard.RestoreVersion)
	whiteboards.POST("/:id/duplicate", h.Whiteboard.Duplicate)
	whiteboards.POST("/:id/archive", h.Whiteboard.Archive)
	whiteboards.POST("/:id/unarchive", h.Whiteboard.Unarchive)
	whiteboards.DELETE("/:id", h.Whiteboard.Delete)

	// tenant-scoped Decoupled Activity & Game Engine routes (Phase 5 / Slice 7: 5 types, 3 game modes, versions, runs, live steps & Power-Ups)
	activities := authed.Group("/activities",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionLessonAuthor),
	)
	activities.GET("", h.Activity.List)
	activities.POST("", h.Activity.Create)
	activities.GET("/:id", h.Activity.Get)
	activities.PUT("/:id/draft", h.Activity.SaveDraft)
	activities.POST("/:id/publish", h.Activity.Publish)
	activities.GET("/:id/versions", h.Activity.ListVersions)
	activities.GET("/:id/versions/:versionNumber", h.Activity.GetVersion)
	activities.POST("/:id/versions/:versionNumber/restore", h.Activity.RestoreVersion)
	activities.POST("/:id/duplicate", h.Activity.Duplicate)
	activities.POST("/:id/archive", h.Activity.Archive)
	activities.POST("/:id/unarchive", h.Activity.Unarchive)
	activities.DELETE("/:id", h.Activity.Delete)

	activityRunsAuthor := authed.Group("/activity-runs",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionLessonAuthor),
	)
	activityRunsAuthor.POST("", h.Activity.LaunchRun)
	activityRunsAuthor.POST("/:runId/state", h.Activity.TransitionRunState)
	activityRunsAuthor.POST("/:runId/advance", h.Activity.AdvanceRunStep)
	activityRunsAuthor.PATCH("/:runId/permissions", h.Activity.UpdateRunPermissions)
	activityRunsAuthor.GET("/:runId/responses", h.Activity.ListRunResponses)

	// Participant-accessible Activity Run routes (teachers & learners inside verified tenant)
	activityRunsParticipant := authed.Group("/activity-runs",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionClassroomJoin),
	)
	activityRunsParticipant.GET("", h.Activity.ListHostRuns)
	activityRunsParticipant.GET("/active", h.Activity.ListActiveRuns)
	activityRunsParticipant.GET("/by-code/:code", h.Activity.GetRunByCode)
	activityRunsParticipant.GET("/:runId", h.Activity.GetRun)
	activityRunsParticipant.POST("/:runId/tokens", h.Activity.MintRunTokens)
	activityRunsParticipant.POST("/:runId/step", h.Activity.SubmitStep)
	activityRunsParticipant.POST("/:runId/powerup", h.Activity.ActivatePowerUp)
	activityRunsParticipant.POST("/:runId/responses", h.Activity.SubmitResponse)

	// Reusable Go Collaboration Core & Live Whiteboard Sessions (Slice 5d: ADR 0008)
	wbSessionHost := authed.Group("/whiteboards",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionClassroomHost),
	)
	wbSessionHost.POST("/:id/sessions", h.Collab.LaunchBoardSession)

	wbSessionParticipant := authed.Group("/whiteboards",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionClassroomJoin),
	)
	wbSessionParticipant.GET("/:id/sessions", h.Collab.ListBoardSessions)

	collabHost := authed.Group("/collab",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionClassroomHost),
	)
	collabHost.PATCH("/sessions/:sessionId/mode", h.Collab.UpdateSessionMode)
	collabHost.POST("/sessions/:sessionId/workspaces", h.Collab.CreateWorkspace)
	collabHost.POST("/sessions/:sessionId/end", h.Collab.EndSession)
	collabHost.POST("/sessions/:sessionId/save-back", h.Collab.SaveCopyBack)
	collabHost.POST("/workspaces/:workspaceId/lock", h.Collab.SetWorkspaceLocked)

	collabParticipant := authed.Group("/collab",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionClassroomJoin),
	)
	collabParticipant.GET("/sessions/:sessionId", h.Collab.GetSession)
	collabParticipant.POST("/sessions/:sessionId/tokens", h.Collab.MintSessionTokens)
	collabParticipant.GET("/workspaces/:workspaceId/catchup", h.Collab.GetWorkspaceCatchup)
	collabParticipant.POST("/workspaces/:workspaceId/commands", h.Collab.SubmitCommand)
	collabParticipant.POST("/workspaces/:workspaceId/undo", h.Collab.UndoWorkspace)
	collabParticipant.POST("/workspaces/:workspaceId/ephemeral", h.Collab.BroadcastEphemeral)

	// Tenant-scoped Billing & Live Teaching Credits (Bachs.io — ADR 0010)
	if h.Billing != nil {
		billingRead := authed.Group("/billing", middlewares.Auth.RequireTenant)
		billingRead.GET("/summary", h.Billing.GetSummary,
			middlewares.Auth.RequirePermission(model.PermissionTenantReadMembers))

		billingManage := authed.Group("/billing", middlewares.Auth.RequireTenant)
		billingManage.POST("/checkout", h.Billing.CreateCheckout,
			middlewares.Auth.RequirePermission(model.PermissionTenantManageSettings))
		billingManage.POST("/checkout/:checkoutId/verify", h.Billing.VerifyCheckout,
			middlewares.Auth.RequirePermission(model.PermissionTenantManageSettings))
	}

	// Global Platform Operator Admin Portal routes (strictly gated by users.is_platform_admin + DB RLS)
	if h.Admin != nil {
		adminGroup := authed.Group("/admin", middlewares.Auth.RequirePlatformAdmin)
		adminGroup.GET("/overview", h.Admin.GetOverview)
		adminGroup.GET("/health", h.Admin.GetSystemHealth)
		adminGroup.GET("/tenants", h.Admin.ListTenants)
		adminGroup.GET("/tenants/:id/credits", h.Admin.ListTenantCreditLedger)
		adminGroup.PATCH("/tenants/:id/plan", h.Admin.UpdateTenantPlan)
		adminGroup.POST("/tenants/:id/credits", h.Admin.AdjustTenantCredits)
		adminGroup.PATCH("/tenants/:id/status", h.Admin.UpdateTenantStatus)
		adminGroup.GET("/users", h.Admin.ListUsers)
		adminGroup.PATCH("/users/:id/platform-admin", h.Admin.SetUserPlatformAdmin)
		adminGroup.GET("/security/resources", h.Admin.ListSecurityResources)
		adminGroup.POST("/security/resources/:id/rescan", h.Admin.TriggerResourceRescan)
		adminGroup.GET("/inquiries", h.Admin.ListInquiries)
		adminGroup.PATCH("/inquiries/:id", h.Admin.UpdateInquiry)
		adminGroup.GET("/audit-logs", h.Admin.ListAuditLogs)
	}

	return router
}
