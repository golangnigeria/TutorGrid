package repository

import "github.com/tutorgrid/tutorgrid/internal/server"

type Repositories struct {
	Tenancy         *TenancyRepository
	Resource        *ResourceRepository
	Lesson          *LessonRepository
	ReusableLibrary *ReusableLibraryRepository
	Whiteboard      *WhiteboardRepository
	Activity        *ActivityRepository
	Collab          *CollabRepository
	Admin           *AdminRepository
	Billing         *BillingRepository
}

func NewRepositories(s *server.Server) *Repositories {
	return &Repositories{
		Tenancy:         NewTenancyRepository(s.DB.Pool),
		Resource:        NewResourceRepository(s.DB.Pool),
		Lesson:          NewLessonRepository(s.DB.Pool),
		ReusableLibrary: NewReusableLibraryRepository(s.DB.Pool),
		Whiteboard:      NewWhiteboardRepository(s.DB.Pool),
		Activity:        NewActivityRepository(s.DB.Pool),
		Collab:          NewCollabRepository(s.DB.Pool),
		Admin:           NewAdminRepository(s.DB.Pool),
		Billing:         NewBillingRepository(s.DB.Pool),
	}
}
