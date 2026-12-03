package handler

import (
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

type Handlers struct {
	Health          *HealthHandler
	OpenAPI         *OpenAPIHandler
	Tenancy         *TenancyHandler
	Resource        *ResourceHandler
	Lesson          *LessonHandler
	ReusableLibrary *ReusableLibraryHandler
	Whiteboard      *WhiteboardHandler
	Activity        *ActivityHandler
	Collab          *CollabHandler
	Admin           *AdminHandler
	Billing         *BillingHandler
}

func NewHandlers(s *server.Server, services *service.Services) *Handlers {
	return &Handlers{
		Health:          NewHealthHandler(s),
		OpenAPI:         NewOpenAPIHandler(s),
		Tenancy:         NewTenancyHandler(s, services.Tenancy, services.Auth),
		Resource:        NewResourceHandler(s, services.Resource),
		Lesson:          NewLessonHandler(s, services.Lesson),
		ReusableLibrary: NewReusableLibraryHandler(s, services.ReusableLibrary),
		Whiteboard:      NewWhiteboardHandler(s, services.Whiteboard),
		Activity:        NewActivityHandler(s, services.Activity),
		Collab:          NewCollabHandler(s, services.Collab),
		Admin:           NewAdminHandler(s, services.Admin),
		Billing:         NewBillingHandler(s, services.Billing),
	}
}
