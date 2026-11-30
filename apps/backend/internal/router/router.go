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

	// register versioned authenticated routes
	v1 := router.Group("/api/v1")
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
	resources.GET("/:id/download-url", h.Resource.GetDownloadURL,
		middlewares.Auth.RequirePermission(model.PermissionResourceRead))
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

	// tenant-scoped Educational Whiteboard routes (Phase 3 / Slice 5a: prepared boards & immutable versions)
	whiteboards := authed.Group("/whiteboards",
		middlewares.Auth.RequireTenant,
		middlewares.Auth.RequirePermission(model.PermissionLessonAuthor),
	)
	whiteboards.GET("", h.Whiteboard.List)
	whiteboards.POST("", h.Whiteboard.Create)
	whiteboards.GET("/:id", h.Whiteboard.Get)
	whiteboards.PUT("/:id/draft", h.Whiteboard.SaveDraft)
	whiteboards.POST("/:id/publish", h.Whiteboard.Publish)
	whiteboards.GET("/:id/versions", h.Whiteboard.ListVersions)
	whiteboards.GET("/:id/versions/:versionNumber", h.Whiteboard.GetVersion)
	whiteboards.POST("/:id/versions/:versionNumber/restore", h.Whiteboard.RestoreVersion)
	whiteboards.POST("/:id/duplicate", h.Whiteboard.Duplicate)
	whiteboards.POST("/:id/archive", h.Whiteboard.Archive)
	whiteboards.POST("/:id/unarchive", h.Whiteboard.Unarchive)
	whiteboards.DELETE("/:id", h.Whiteboard.Delete)

	return router
}
