package service

import (
	"context"
	"time"

	"github.com/tutorgrid/tutorgrid/internal/lib/email"
	"github.com/tutorgrid/tutorgrid/internal/lib/job"
	"github.com/tutorgrid/tutorgrid/internal/lib/scanner"
	"github.com/tutorgrid/tutorgrid/internal/lib/storage"
	"github.com/tutorgrid/tutorgrid/internal/repository"
	"github.com/tutorgrid/tutorgrid/internal/server"
)

type Services struct {
	Auth            *AuthService
	Tenancy         *TenancyService
	Resource        *ResourceService
	Lesson          *LessonService
	ReusableLibrary *ReusableLibraryService
	Whiteboard      *WhiteboardService
	Activity        *ActivityService
	Collab          *CollabService
	Admin           *AdminService
	Billing         *BillingService
	Job             *job.JobService
}

func NewServices(s *server.Server, repos *repository.Repositories) (*Services, error) {
	authService, err := NewAuthService(s)
	if err != nil {
		return nil, err
	}

	if s.Job != nil && repos != nil && repos.Tenancy != nil {
		s.Job.SetInvitationOutboxStore(repos.Tenancy)
	}

	tenancyService := NewTenancyService(repos.Tenancy, s.Job, s.Config.Auth.FrontendBaseURL, s.Logger)
	tenancyService.SetPlatformAdminEmails(s.Config.Admin.PlatformAdminEmailList())

	initCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	b2Store, err := storage.NewB2Store(initCtx, s.Config.Storage)
	if err != nil {
		return nil, err
	}

	resourceService := NewResourceService(repos.Resource, b2Store, s.Job, s.Logger)
	if s.Config.Scanner.Configured() {
		resourceService.ConfigureMalwareScanner(
			scanner.NewCloudmersiveClient(s.Config.Scanner.CloudmersiveAPIKey),
			s.Config.Scanner.EnforceLearnerCleanGate,
		)
	} else {
		resourceService.ConfigureMalwareScanner(nil, s.Config.Scanner.EnforceLearnerCleanGate)
	}
	if s.Job != nil {
		s.Job.SetResourceJobHandler(resourceService)
	}

	lessonService := NewLessonService(repos.Lesson, repos.Resource, s.Logger)
	lessonService.SetWhiteboardRepository(repos.Whiteboard)
	lessonService.SetActivityRepository(repos.Activity)
	reusableService := NewReusableLibraryService(repos.ReusableLibrary, repos.Lesson, repos.Resource, s.Logger)
	whiteboardService := NewWhiteboardService(repos.Whiteboard, repos.Lesson, s.Logger)
	whiteboardService.SetResourceRepository(repos.Resource)
	collabService := NewCollabService(repos.Collab, repos.Whiteboard, repos.Resource, s.Job, s.Centrifugo, s.Media, s.Logger)
	if s.Job != nil {
		s.Job.SetCollabCompactionHandler(collabService)
	}
	activityService := NewActivityService(repos.Activity, repos.Whiteboard, s.Logger)
	activityService.SetCollabService(collabService)
	activityService.SetResourceRepository(repos.Resource)
	activityService.SetCentrifugo(s.Centrifugo)

	var emailClient *email.Client
	if s.Config.Integration.ResendAPIKey != "" {
		emailClient = email.NewClient(s.Config, s.Logger)
	}
	adminService := NewAdminService(
		repos.Admin,
		s.Redis,
		s.Job,
		emailClient,
		s.Config.Admin.ContactNotifyEmail,
		s.Logger,
	)
	billingService := NewBillingService(
		repos.Billing,
		s.Config.Billing,
		s.Config.Auth.FrontendBaseURL,
		s.Logger,
	)

	return &Services{
		Job:             s.Job,
		Auth:            authService,
		Tenancy:         tenancyService,
		Resource:        resourceService,
		Lesson:          lessonService,
		ReusableLibrary: reusableService,
		Whiteboard:      whiteboardService,
		Activity:        activityService,
		Collab:          collabService,
		Admin:           adminService,
		Billing:         billingService,
	}, nil
}
