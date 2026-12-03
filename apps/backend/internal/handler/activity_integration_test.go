package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/labstack/echo/v4"
	"github.com/rs/zerolog"
	"github.com/thecodearcher/limen"

	"github.com/tutorgrid/tutorgrid/internal/database"
	"github.com/tutorgrid/tutorgrid/internal/handler"
	"github.com/tutorgrid/tutorgrid/internal/middleware"
	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/realtime"
	"github.com/tutorgrid/tutorgrid/internal/repository"
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

func TestActivityEngineLifecycleRedactionIdempotencyAndRLS(t *testing.T) {
	migrationDSN := os.Getenv("TUTORGRID_TEST_DATABASE_MIGRATION_URL")
	appDSN := os.Getenv("TUTORGRID_TEST_DATABASE_URL")
	if migrationDSN == "" || appDSN == "" {
		t.Skip("set TUTORGRID_TEST_DATABASE_MIGRATION_URL and TUTORGRID_TEST_DATABASE_URL to run activity integration tests")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	migratorConn, err := pgx.Connect(ctx, migrationDSN)
	if err != nil {
		t.Fatalf("connect migrator: %v", err)
	}
	defer migratorConn.Close(ctx)

	testLog := zerolog.New(zerolog.NewTestWriter(t)).Level(zerolog.ErrorLevel)
	if err := database.MigrateConn(ctx, &testLog, migratorConn); err != nil {
		t.Fatalf("migrate test db: %v", err)
	}

	if _, err := migratorConn.Exec(ctx, "TRUNCATE activity_responses, activity_runs, activity_versions, activities, whiteboard_versions, whiteboard_documents, lesson_versions, lesson_blocks, lesson_sections, lessons, resources, invitation_email_outbox, tenant_invitations, user_active_tenants, tenant_memberships, users, tenants CASCADE"); err != nil {
		t.Fatalf("truncate fixtures: %v", err)
	}

	appPool, err := pgxpool.New(ctx, appDSN)
	if err != nil {
		t.Fatalf("open app pool: %v", err)
	}
	defer appPool.Close()

	tenancyRepo := repository.NewTenancyRepository(appPool)
	tenancySvc := service.NewTenancyService(tenancyRepo, nil, "http://localhost:5173", &testLog)
	resourceRepo := repository.NewResourceRepository(appPool)
	lessonRepo := repository.NewLessonRepository(appPool)
	whiteboardRepo := repository.NewWhiteboardRepository(appPool)
	activityRepo := repository.NewActivityRepository(appPool)

	whiteboardSvc := service.NewWhiteboardService(whiteboardRepo, lessonRepo, &testLog)
	whiteboardSvc.SetResourceRepository(resourceRepo)
	activitySvc := service.NewActivityService(activityRepo, whiteboardRepo, &testLog)

	validator := &stubSessionValidator{
		sessions: map[string]*limen.ValidatedSession{
			"admin-a":   {User: &limen.User{ID: "act-admin-a", Email: "act-admin-a@example.com"}},
			"teacher-a": {User: &limen.User{ID: "act-teacher-a", Email: "act-teacher-a@example.com"}},
			"learner-a": {User: &limen.User{ID: "act-learner-a", Email: "act-learner-a@example.com"}},
			"admin-b":   {User: &limen.User{ID: "act-admin-b", Email: "act-admin-b@example.com"}},
		},
	}

	srv := &server.Server{Logger: &testLog}
	authMW := middleware.NewAuthMiddleware(srv, validator, tenancySvc)
	tenancyHandler := handler.NewTenancyHandler(srv, tenancySvc, nil)
	whiteboardHandler := handler.NewWhiteboardHandler(srv, whiteboardSvc)
	activityHandler := handler.NewActivityHandler(srv, activitySvc)

	e := echo.New()
	e.HTTPErrorHandler = middleware.NewGlobalMiddlewares(srv).GlobalErrorHandler
	v1 := e.Group("/api/v1")
	authed := v1.Group("", authMW.RequireAuth)
	authed.POST("/tenants", tenancyHandler.CreateTenant)
	authed.GET("/me", tenancyHandler.Me)

	wbGroup := authed.Group("/whiteboards", authMW.RequireTenant, authMW.RequirePermission(model.PermissionLessonAuthor))
	wbGroup.POST("", whiteboardHandler.Create)
	wbGroup.PUT("/:id/draft", whiteboardHandler.SaveDraft)

	actGroup := authed.Group("/activities", authMW.RequireTenant, authMW.RequirePermission(model.PermissionLessonAuthor))
	actGroup.GET("", activityHandler.List)
	actGroup.POST("", activityHandler.Create)
	actGroup.GET("/:id", activityHandler.Get)
	actGroup.PUT("/:id/draft", activityHandler.SaveDraft)
	actGroup.POST("/:id/publish", activityHandler.Publish)

	runAuthor := authed.Group("/activity-runs", authMW.RequireTenant, authMW.RequirePermission(model.PermissionLessonAuthor))
	runAuthor.POST("", activityHandler.LaunchRun)
	runAuthor.POST("/:runId/state", activityHandler.TransitionRunState)
	runAuthor.PATCH("/:runId/permissions", activityHandler.UpdateRunPermissions)
	runAuthor.GET("/:runId/responses", activityHandler.ListRunResponses)

	runPart := authed.Group("/activity-runs", authMW.RequireTenant, authMW.RequirePermission(model.PermissionClassroomJoin))
	runPart.GET("", activityHandler.ListHostRuns)
	runPart.GET("/:runId", activityHandler.GetRun)
	runPart.POST("/:runId/responses", activityHandler.SubmitResponse)

	doJSON := func(method, path, sess string, body any) *httptest.ResponseRecorder {
		var buf bytes.Buffer
		if body != nil {
			_ = json.NewEncoder(&buf).Encode(body)
		}
		req := httptest.NewRequest(method, path, &buf)
		req.Header.Set("Content-Type", "application/json")
		if sess != "" {
			req.AddCookie(&http.Cookie{Name: "test_session", Value: sess})
		}
		rec := httptest.NewRecorder()
		e.ServeHTTP(rec, req)
		return rec
	}

	// Provision Tenant A (admin-a, teacher-a, learner-a) and Tenant B (admin-b)
	rec := doJSON(http.MethodPost, "/api/v1/tenants", "admin-a", map[string]string{"name": "Activity Alpha", "slug": "activity-alpha"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create tenant A: %d %s", rec.Code, rec.Body.String())
	}
	var tenantAResp struct {
		Membership model.Membership `json:"membership"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &tenantAResp)
	tenantAID := tenantAResp.Membership.TenantID

	rec = doJSON(http.MethodPost, "/api/v1/tenants", "admin-b", map[string]string{"name": "Activity Beta", "slug": "activity-beta"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create tenant B: %d %s", rec.Code, rec.Body.String())
	}

	addMember := func(sess string, role model.Role) uuid.UUID {
		meRec := doJSON(http.MethodGet, "/api/v1/me", sess, nil)
		if meRec.Code != http.StatusOK {
			t.Fatalf("me %s: %d %s", sess, meRec.Code, meRec.Body.String())
		}
		var me struct {
			User struct {
				ID uuid.UUID `json:"id"`
			} `json:"user"`
		}
		_ = json.Unmarshal(meRec.Body.Bytes(), &me)
		if _, err := migratorConn.Exec(ctx, `
			INSERT INTO public.tenant_memberships (tenant_id, user_id, role)
			VALUES ($1, $2, $3)
		`, tenantAID, me.User.ID, string(role)); err != nil {
			t.Fatalf("seed membership %s: %v", sess, err)
		}
		if _, err := migratorConn.Exec(ctx, `
			INSERT INTO public.user_active_tenants (user_id, active_tenant_id)
			VALUES ($1, $2)
			ON CONFLICT (user_id) DO UPDATE SET active_tenant_id = EXCLUDED.active_tenant_id
		`, me.User.ID, tenantAID); err != nil {
			t.Fatalf("seed active tenant %s: %v", sess, err)
		}
		return me.User.ID
	}

	addMember("teacher-a", model.RoleTeacher)
	learnerAID := addMember("learner-a", model.RoleLearner)

	// 1. Teacher creates a declarative PixiJS Sort & Match activity + publishes immutable v1
	sortCfg := json.RawMessage(`{
		"instructions": "Drag each expression into Linear or Quadratic.",
		"mode": "categorize",
		"allow_retry": true,
		"points_per_item": 10,
		"categories": [
			{"id": "lin", "label": "Linear", "color": "#8FAF94"},
			{"id": "quad", "label": "Quadratic", "color": "#D6C29F"}
		],
		"items": [
			{"id": "it1", "label": "y = 3x + 2", "target_category_id": "lin", "hint": "Degree 1"},
			{"id": "it2", "label": "y = x^2 - 5", "target_category_id": "quad", "hint": "Degree 2"}
		]
	}`)

	createRec := doJSON(http.MethodPost, "/api/v1/activities", "teacher-a", model.CreateActivityInput{
		Title:        "Linear vs Quadratic Sorter",
		Description:  "Interactive PixiJS card sorter",
		ActivityType: model.ActivityTypeSortMatch,
		Subject:      "Algebra",
		GradeBand:    "Grades 8-10",
		DensityMode:  model.DensityHighSchool,
		Config:       sortCfg,
	})
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create activity: %d %s", createRec.Code, createRec.Body.String())
	}
	var actDetail model.ActivityDetail
	_ = json.Unmarshal(createRec.Body.Bytes(), &actDetail)
	actID := actDetail.Activity.ID

	pubRec := doJSON(http.MethodPost, "/api/v1/activities/"+actID.String()+"/publish", "teacher-a", model.PublishActivityInput{
		ExpectedDraftRevision: 1,
		ChangeSummary:         "Initial published sorter",
	})
	if pubRec.Code != http.StatusOK {
		t.Fatalf("publish activity: %d %s", pubRec.Code, pubRec.Body.String())
	}
	var pubResp struct {
		Activity model.Activity               `json:"activity"`
		Version  model.ActivityVersionSummary `json:"version"`
	}
	_ = json.Unmarshal(pubRec.Body.Bytes(), &pubResp)
	verID := pubResp.Version.ID

	// Verify DB immutability trigger on activity_versions
	if err := database.RunInTenantTx(ctx, appPool, tenantAID, func(ctx context.Context, tx pgx.Tx) error {
		_, uErr := tx.Exec(ctx, `UPDATE public.activity_versions SET change_summary = 'tamper' WHERE id = @id`, pgx.StrictNamedArgs{"id": verID})
		return uErr
	}); err == nil {
		t.Fatal("expected immutable activity_versions update to be blocked")
	}

	// Learner cannot author activities (403)
	if rec := doJSON(http.MethodPost, "/api/v1/activities", "learner-a", model.CreateActivityInput{
		Title:        "Learner Forbidden",
		ActivityType: model.ActivityTypeSortMatch,
		Config:       sortCfg,
	}); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for learner creating activity, got %d", rec.Code)
	}

	// 2. Host activity_object inside a prepared Whiteboard
	boardRec := doJSON(http.MethodPost, "/api/v1/whiteboards", "teacher-a", map[string]any{
		"title":   "Algebra Lesson Board",
		"subject": "Algebra",
	})
	if boardRec.Code != http.StatusCreated {
		t.Fatalf("create whiteboard: %d %s", boardRec.Code, boardRec.Body.String())
	}
	var boardDetail model.WhiteboardBoardDetail
	_ = json.Unmarshal(boardRec.Body.Bytes(), &boardDetail)
	boardID := boardDetail.Board.ID
	objID := uuid.New()

	boardDoc := boardDetail.Document
	actObjPayload, _ := json.Marshal(model.ActivityObjectPayload{
		ActivityID:        actID,
		ActivityVersionID: &verID,
		ActivityType:      model.ActivityTypeSortMatch,
		Title:             "Linear vs Quadratic Sorter",
		Instructions:      "Drag each expression into Linear or Quadratic.",
		AccentColor:       "#8FAF94",
		ConfigSnapshot:    sortCfg,
	})
	boardDoc.Pages[0].Objects = []model.WhiteboardObject{
		{
			ID:       objID.String(),
			Type:     model.WhiteboardObjActivityObject,
			OrderKey: "a0",
			X:        120,
			Y:        120,
			Width:    640,
			Height:   440,
			Opacity:  1,
			Payload:  actObjPayload,
		},
	}
	saveBoardRec := doJSON(http.MethodPut, "/api/v1/whiteboards/"+boardID.String()+"/draft", "teacher-a", model.SaveWhiteboardDraftInput{
		ExpectedDraftRevision: 1,
		Title:                 boardDetail.Board.Title,
		Subject:               "Algebra",
		DensityMode:           model.DensityHighSchool,
		Document:              boardDoc,
	})
	if saveBoardRec.Code != http.StatusOK {
		t.Fatalf("save board with activity_object: %d %s", saveBoardRec.Code, saveBoardRec.Body.String())
	}

	// 3. Launch an isolated Activity Run on the whiteboard starting in teacher_only mode
	launchRec := doJSON(http.MethodPost, "/api/v1/activity-runs", "teacher-a", model.LaunchActivityRunInput{
		ActivityID:        actID,
		ActivityVersionID: &verID,
		HostType:          model.ActivityHostWhiteboard,
		HostID:            &boardID,
		HostObjectID:      &objID,
		InteractionMode:   model.InteractionTeacherOnly,
		StartImmediately:  true,
	})
	if launchRec.Code != http.StatusCreated {
		t.Fatalf("launch activity run: %d %s", launchRec.Code, launchRec.Body.String())
	}
	var runDetail model.ActivityRunDetail
	_ = json.Unmarshal(launchRec.Body.Bytes(), &runDetail)
	runID := runDetail.Run.ID

	// 4. Learner reads active run -> target_category_id MUST be redacted!
	learnerGetRec := doJSON(http.MethodGet, "/api/v1/activity-runs/"+runID.String(), "learner-a", nil)
	if learnerGetRec.Code != http.StatusOK {
		t.Fatalf("learner get active run: %d %s", learnerGetRec.Code, learnerGetRec.Body.String())
	}
	if strings.Contains(learnerGetRec.Body.String(), "target_category_id") {
		t.Fatalf("learner GET active run leaked target_category_id: %s", learnerGetRec.Body.String())
	}

	// Learner cannot submit while teacher_only (403)
	if rec := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/responses", "learner-a", model.SubmitActivityResponseInput{
		IdempotencyKey: "sub-blocked",
		Response:       json.RawMessage(`{"placements":{"it1":"lin","it2":"quad"}}`),
	}); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 while teacher_only, got %d", rec.Code)
	}

	// 5. Grant learner interaction (selected_learners including learnerA) and pause/resume check
	permRec := doJSON(http.MethodPatch, "/api/v1/activity-runs/"+runID.String()+"/permissions", "teacher-a", model.UpdateRunPermissionsInput{
		InteractionMode:       model.InteractionSelectedLearners,
		AllowedParticipantIDs: []uuid.UUID{learnerAID},
	})
	if permRec.Code != http.StatusOK {
		t.Fatalf("update run permissions: %d %s", permRec.Code, permRec.Body.String())
	}

	if rec := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/state", "teacher-a", model.TransitionRunStateInput{
		TargetState: model.ActivityRunPaused,
	}); rec.Code != http.StatusOK {
		t.Fatalf("pause run: %d %s", rec.Code, rec.Body.String())
	}

	// Submissions rejected while paused (409)
	if rec := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/responses", "learner-a", model.SubmitActivityResponseInput{
		IdempotencyKey: "sub-paused",
		Response:       json.RawMessage(`{"placements":{"it1":"lin","it2":"quad"}}`),
	}); rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 while paused, got %d", rec.Code)
	}

	// Resume run
	if rec := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/state", "teacher-a", model.TransitionRunStateInput{
		TargetState: model.ActivityRunActive,
	}); rec.Code != http.StatusOK {
		t.Fatalf("resume run: %d %s", rec.Code, rec.Body.String())
	}

	// 6. Concurrent duplicate submission idempotency (20/20 grade, only 1 DB row)
	var wg sync.WaitGroup
	statuses := make([]int, 4)
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			rec := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/responses", "learner-a", model.SubmitActivityResponseInput{
				IdempotencyKey: "same-attempt-key-1",
				DurationMS:     4200,
				Response:       json.RawMessage(`{"placements":{"it1":"lin","it2":"quad"}}`),
			})
			statuses[idx] = rec.Code
		}(i)
	}
	wg.Wait()

	createdCount := 0
	for _, code := range statuses {
		if code == http.StatusCreated {
			createdCount++
		} else if code != http.StatusOK {
			t.Fatalf("unexpected concurrent submission status: %d", code)
		}
	}
	if createdCount != 1 {
		t.Fatalf("expected exactly 1 HTTP 201 across concurrent idempotent submissions, got statuses %v", statuses)
	}

	// Teacher monitors live responses
	listRespRec := doJSON(http.MethodGet, "/api/v1/activity-runs/"+runID.String()+"/responses", "teacher-a", nil)
	if listRespRec.Code != http.StatusOK {
		t.Fatalf("list run responses: %d %s", listRespRec.Code, listRespRec.Body.String())
	}
	var respList struct {
		Responses []model.ActivityResponseRecord `json:"responses"`
	}
	_ = json.Unmarshal(listRespRec.Body.Bytes(), &respList)
	if len(respList.Responses) != 1 || respList.Responses[0].Score != 20 || respList.Responses[0].MaxScore != 20 {
		t.Fatalf("expected 1 graded response 20/20, got %+v", respList.Responses)
	}

	// 7. End -> Reviewing reveals answer key on learner GET; Ended -> Active rejected (409)
	_ = doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/state", "teacher-a", model.TransitionRunStateInput{TargetState: model.ActivityRunEnded})
	if badTrans := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/state", "teacher-a", model.TransitionRunStateInput{TargetState: model.ActivityRunActive}); badTrans.Code != http.StatusConflict {
		t.Fatalf("expected 409 transitioning ended -> active, got %d", badTrans.Code)
	}
	if revRec := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/state", "teacher-a", model.TransitionRunStateInput{TargetState: model.ActivityRunReviewing}); revRec.Code != http.StatusOK {
		t.Fatalf("expected 200 ended -> reviewing, got %d %s", revRec.Code, revRec.Body.String())
	}
	learnerReviewRec := doJSON(http.MethodGet, "/api/v1/activity-runs/"+runID.String(), "learner-a", nil)
	if !strings.Contains(learnerReviewRec.Body.String(), "target_category_id") {
		t.Fatalf("expected solution revealed in reviewing state, got %s", learnerReviewRec.Body.String())
	}

	// 8. Cross-tenant FORCE RLS isolation (admin-b cannot see tenant A activity or run)
	if rec := doJSON(http.MethodGet, "/api/v1/activities/"+actID.String(), "admin-b", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 cross-tenant get activity, got %d", rec.Code)
	}
	if rec := doJSON(http.MethodGet, "/api/v1/activity-runs/"+runID.String(), "admin-b", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 cross-tenant get run, got %d", rec.Code)
	}
}

func TestWaygroundGameEngineMasterySummitPowerUpsAndRLS(t *testing.T) {
	migrationDSN := os.Getenv("TUTORGRID_TEST_DATABASE_MIGRATION_URL")
	appDSN := os.Getenv("TUTORGRID_TEST_DATABASE_URL")
	if migrationDSN == "" || appDSN == "" {
		t.Skip("set TUTORGRID_TEST_DATABASE_MIGRATION_URL and TUTORGRID_TEST_DATABASE_URL to run activity game engine integration tests")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	migratorConn, err := pgx.Connect(ctx, migrationDSN)
	if err != nil {
		t.Fatalf("connect migrator: %v", err)
	}
	defer migratorConn.Close(ctx)

	testLog := zerolog.New(zerolog.NewTestWriter(t)).Level(zerolog.ErrorLevel)
	if err := database.MigrateConn(ctx, &testLog, migratorConn); err != nil {
		t.Fatalf("migrate test db: %v", err)
	}

	if _, err := migratorConn.Exec(ctx, "TRUNCATE activity_run_participants, activity_responses, activity_runs, activity_versions, activities, whiteboard_versions, whiteboard_documents, lesson_versions, lesson_blocks, lesson_sections, lessons, resources, invitation_email_outbox, tenant_invitations, user_active_tenants, tenant_memberships, users, tenants CASCADE"); err != nil {
		t.Fatalf("truncate fixtures: %v", err)
	}

	appPool, err := pgxpool.New(ctx, appDSN)
	if err != nil {
		t.Fatalf("open app pool: %v", err)
	}
	defer appPool.Close()

	var pubMu sync.Mutex
	var publishedChannels []string
	centStub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Channel string `json:"channel"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		pubMu.Lock()
		publishedChannels = append(publishedChannels, body.Channel)
		pubMu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{}`))
	}))
	defer centStub.Close()

	centClient := realtime.NewCentrifugoClient(
		centStub.URL,
		"ws://localhost:8000/connection/websocket",
		"test_key",
		"test_centrifugo_hmac_secret_32_bytes_min",
		&testLog,
	)

	tenancyRepo := repository.NewTenancyRepository(appPool)
	tenancySvc := service.NewTenancyService(tenancyRepo, nil, "http://localhost:5173", &testLog)
	wbRepo := repository.NewWhiteboardRepository(appPool)
	actRepo := repository.NewActivityRepository(appPool)
	actSvc := service.NewActivityService(actRepo, wbRepo, &testLog)
	actSvc.SetCentrifugo(centClient)

	validator := &stubSessionValidator{
		sessions: map[string]*limen.ValidatedSession{
			"admin-a":   {User: &limen.User{ID: "wg-admin-a", Email: "wg-admin-a@example.com"}},
			"teacher-a": {User: &limen.User{ID: "wg-teacher-a", Email: "wg-teacher-a@example.com"}},
			"learner-a": {User: &limen.User{ID: "wg-learner-a", Email: "wg-learner-a@example.com"}},
			"admin-b":   {User: &limen.User{ID: "wg-admin-b", Email: "wg-admin-b@example.com"}},
		},
	}

	srv := &server.Server{Logger: &testLog}
	authMW := middleware.NewAuthMiddleware(srv, validator, tenancySvc)
	tenancyHandler := handler.NewTenancyHandler(srv, tenancySvc, nil)
	actHandler := handler.NewActivityHandler(srv, actSvc)

	e := echo.New()
	e.HTTPErrorHandler = middleware.NewGlobalMiddlewares(srv).GlobalErrorHandler
	v1 := e.Group("/api/v1")
	authed := v1.Group("", authMW.RequireAuth)
	authed.POST("/tenants", tenancyHandler.CreateTenant)
	authed.GET("/me", tenancyHandler.Me)

	actGroup := authed.Group("/activities", authMW.RequireTenant, authMW.RequirePermission(model.PermissionLessonAuthor))
	actGroup.POST("", actHandler.Create)
	actGroup.POST("/:id/publish", actHandler.Publish)
	actGroup.GET("/:id/versions", actHandler.ListVersions)
	actGroup.POST("/:id/duplicate", actHandler.Duplicate)
	actGroup.POST("/:id/archive", actHandler.Archive)
	actGroup.DELETE("/:id", actHandler.Delete)

	runAuthor := authed.Group("/activity-runs", authMW.RequireTenant, authMW.RequirePermission(model.PermissionLessonAuthor))
	runAuthor.POST("", actHandler.LaunchRun)
	runAuthor.POST("/:runId/advance", actHandler.AdvanceRunStep)

	runPart := authed.Group("/activity-runs", authMW.RequireTenant, authMW.RequirePermission(model.PermissionClassroomJoin))
	runPart.GET("/active", actHandler.ListActiveRuns)
	runPart.GET("/by-code/:code", actHandler.GetRunByCode)
	runPart.GET("/:runId", actHandler.GetRun)
	runPart.POST("/:runId/tokens", actHandler.MintRunTokens)
	runPart.POST("/:runId/step", actHandler.SubmitStep)
	runPart.POST("/:runId/powerup", actHandler.ActivatePowerUp)

	doJSON := func(method, path, sess string, body any) *httptest.ResponseRecorder {
		var buf bytes.Buffer
		if body != nil {
			_ = json.NewEncoder(&buf).Encode(body)
		}
		req := httptest.NewRequest(method, path, &buf)
		req.Header.Set("Content-Type", "application/json")
		if sess != "" {
			req.AddCookie(&http.Cookie{Name: "test_session", Value: sess})
		}
		rec := httptest.NewRecorder()
		e.ServeHTTP(rec, req)
		return rec
	}

	rec := doJSON(http.MethodPost, "/api/v1/tenants", "admin-a", map[string]string{"name": "Summit Academy", "slug": "summit-academy"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create tenant A: %d %s", rec.Code, rec.Body.String())
	}
	var tA struct {
		Membership model.Membership `json:"membership"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &tA)
	tenantAID := tA.Membership.TenantID

	_ = doJSON(http.MethodPost, "/api/v1/tenants", "admin-b", map[string]string{"name": "Other Academy", "slug": "other-academy"})

	addMember := func(sess string, role model.Role) {
		meRec := doJSON(http.MethodGet, "/api/v1/me", sess, nil)
		var me struct {
			User struct {
				ID uuid.UUID `json:"id"`
			} `json:"user"`
		}
		_ = json.Unmarshal(meRec.Body.Bytes(), &me)
		_, _ = migratorConn.Exec(ctx, `INSERT INTO public.tenant_memberships (tenant_id, user_id, role) VALUES ($1, $2, $3)`, tenantAID, me.User.ID, string(role))
		_, _ = migratorConn.Exec(ctx, `INSERT INTO public.user_active_tenants (user_id, active_tenant_id) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET active_tenant_id = EXCLUDED.active_tenant_id`, me.User.ID, tenantAID)
	}
	addMember("teacher-a", model.RoleTeacher)
	addMember("learner-a", model.RoleLearner)

	// 1. Create a 3-question Quick Quiz, publish v1, verify versions & duplicate + unpublished delete
	createRec := doJSON(http.MethodPost, "/api/v1/activities", "teacher-a", map[string]any{
		"title":         "Algebra Summit Challenge",
		"activity_type": "quick_quiz",
		"config": map[string]any{
			"instructions":            "Climb the mountain by reaching 100% mastery!",
			"allow_retry":             true,
			"show_immediate_feedback": true,
			"questions": []map[string]any{
				{"id": "q1", "prompt": "2+2?", "options": []map[string]string{{"id": "a", "label": "3"}, {"id": "b", "label": "4"}, {"id": "c", "label": "5"}, {"id": "d", "label": "6"}}, "correct_option_id": "b", "points": 10},
				{"id": "q2", "prompt": "3*3?", "options": []map[string]string{{"id": "a", "label": "6"}, {"id": "b", "label": "9"}, {"id": "c", "label": "12"}, {"id": "d", "label": "15"}}, "correct_option_id": "b", "points": 10},
				{"id": "q3", "prompt": "10/2?", "options": []map[string]string{{"id": "a", "label": "2"}, {"id": "b", "label": "5"}, {"id": "c", "label": "8"}, {"id": "d", "label": "4"}}, "correct_option_id": "b", "points": 10},
			},
		},
	})
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create quiz: %d %s", createRec.Code, createRec.Body.String())
	}
	var createdAct model.ActivityDetail
	_ = json.Unmarshal(createRec.Body.Bytes(), &createdAct)
	actID := createdAct.Activity.ID

	if pubRec := doJSON(http.MethodPost, "/api/v1/activities/"+actID.String()+"/publish", "teacher-a", map[string]any{"expected_draft_revision": 1}); pubRec.Code != http.StatusOK {
		t.Fatalf("publish quiz: %d %s", pubRec.Code, pubRec.Body.String())
	}
	dupRec := doJSON(http.MethodPost, "/api/v1/activities/"+actID.String()+"/duplicate", "teacher-a", nil)
	if dupRec.Code != http.StatusCreated {
		t.Fatalf("duplicate quiz: %d", dupRec.Code)
	}
	var dupAct model.ActivityDetail
	_ = json.Unmarshal(dupRec.Body.Bytes(), &dupAct)
	if delRec := doJSON(http.MethodDelete, "/api/v1/activities/"+dupAct.Activity.ID.String(), "teacher-a", nil); delRec.Code != http.StatusNoContent {
		t.Fatalf("delete unpublished duplicate: %d %s", delRec.Code, delRec.Body.String())
	}

	// 2. Launch Mastery Summit run with Power-Ups enabled and verify Join Code + RLS isolation
	launchRec := doJSON(http.MethodPost, "/api/v1/activity-runs", "teacher-a", map[string]any{
		"activity_id":          actID,
		"host_type":            "standalone",
		"interaction_mode":     "all_learners",
		"gameplay_mode":        "mastery_summit",
		"pacing_mode":          "self_paced",
		"mastery_goal_percent": 100,
		"powerups_enabled":     true,
		"show_leaderboard":     true,
		"start_immediately":    true,
	})
	if launchRec.Code != http.StatusCreated {
		t.Fatalf("launch mastery summit: %d %s", launchRec.Code, launchRec.Body.String())
	}
	var runDetail model.ActivityRunDetail
	_ = json.Unmarshal(launchRec.Body.Bytes(), &runDetail)
	runID := runDetail.Run.ID
	joinCode := runDetail.Run.JoinCode
	if len(joinCode) != 6 {
		t.Fatalf("expected 6-char join_code, got %q", joinCode)
	}

	// Tenant A learner resolves join code; Tenant B admin gets 404 (FORCE RLS)
	if codeRec := doJSON(http.MethodGet, "/api/v1/activity-runs/by-code/"+joinCode, "learner-a", nil); codeRec.Code != http.StatusOK {
		t.Fatalf("learner-a join by code: %d %s", codeRec.Code, codeRec.Body.String())
	}
	if crossCodeRec := doJSON(http.MethodGet, "/api/v1/activity-runs/by-code/"+joinCode, "admin-b", nil); crossCodeRec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 cross-tenant join code, got %d", crossCodeRec.Code)
	}

	// Mint Centrifugo run channel JWT
	tokRec := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/tokens", "learner-a", nil)
	if tokRec.Code != http.StatusOK {
		t.Fatalf("mint run tokens: %d %s", tokRec.Code, tokRec.Body.String())
	}

	// 3. Learner cannot activate unearned Power-Up (409)
	if badPU := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/powerup", "learner-a", map[string]any{
		"powerup": "fifty_fifty",
		"step_id": "q1",
	}); badPU.Code != http.StatusConflict {
		t.Fatalf("expected 409 unearned power-up, got %d %s", badPU.Code, badPU.Body.String())
	}

	// 4. Learner gets Q1 & Q2 right -> earns fifty_fifty at 2-streak!
	s1 := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/step", "learner-a", map[string]any{
		"idempotency_key": "step-q1",
		"step_id":         "q1",
		"duration_ms":     2500,
		"answer":          map[string]string{"option_id": "b"},
	})
	if s1.Code != http.StatusOK {
		t.Fatalf("step q1: %d %s", s1.Code, s1.Body.String())
	}
	s2 := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/step", "learner-a", map[string]any{
		"idempotency_key": "step-q2",
		"step_id":         "q2",
		"duration_ms":     2100,
		"answer":          map[string]string{"option_id": "b"},
	})
	if s2.Code != http.StatusOK {
		t.Fatalf("step q2: %d %s", s2.Code, s2.Body.String())
	}
	var s2Res model.SubmitActivityStepResult
	_ = json.Unmarshal(s2.Body.Bytes(), &s2Res)
	if s2Res.EarnedPowerUp != "fifty_fifty" || s2Res.Participant.CurrentStreak != 2 {
		t.Fatalf("expected fifty_fifty earned at streak=2, got %+v", s2Res)
	}

	// Activate earned fifty_fifty on Q3 -> returns 2 eliminated wrong option IDs
	puRec := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/powerup", "learner-a", map[string]any{
		"powerup": "fifty_fifty",
		"step_id": "q3",
	})
	if puRec.Code != http.StatusOK {
		t.Fatalf("activate fifty_fifty: %d %s", puRec.Code, puRec.Body.String())
	}
	var puRes model.ActivatePowerUpResult
	_ = json.Unmarshal(puRec.Body.Bytes(), &puRes)
	if len(puRes.EliminatedOptionIDs) < 1 {
		t.Fatalf("expected eliminated wrong options, got %+v", puRes)
	}

	// 5. Miss Q3 -> queued for spaced redemption; then redeem Q3 -> climbs to 100% summit!
	s3Miss := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/step", "learner-a", map[string]any{
		"idempotency_key": "step-q3-miss",
		"step_id":         "q3",
		"duration_ms":     3000,
		"answer":          map[string]string{"option_id": "a"},
	})
	var s3MissRes model.SubmitActivityStepResult
	_ = json.Unmarshal(s3Miss.Body.Bytes(), &s3MissRes)
	if s3MissRes.IsCorrect || len(s3MissRes.Participant.RedemptionQueue) != 1 || s3MissRes.Participant.RedemptionQueue[0] != "q3" {
		t.Fatalf("expected q3 queued for redemption, got %+v", s3MissRes.Participant)
	}

	s3Redeem := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/step", "learner-a", map[string]any{
		"idempotency_key": "step-q3-redeem",
		"step_id":         "q3",
		"is_redemption":   true,
		"duration_ms":     1800,
		"answer":          map[string]string{"option_id": "b"},
	})
	var s3RedeemRes model.SubmitActivityStepResult
	_ = json.Unmarshal(s3Redeem.Body.Bytes(), &s3RedeemRes)
	if !s3RedeemRes.IsCorrect || len(s3RedeemRes.Participant.RedemptionQueue) != 0 || s3RedeemRes.Participant.SummitTier != 100 || s3RedeemRes.Participant.AccuracyPercent != 100 {
		t.Fatalf("expected 100%% summit & accuracy after redemption, got %+v", s3RedeemRes.Participant)
	}

	// Teacher advance step & Centrifugo broadcast verification
	if advRec := doJSON(http.MethodPost, "/api/v1/activity-runs/"+runID.String()+"/advance", "teacher-a", map[string]int{"step_index": 1}); advRec.Code != http.StatusOK {
		t.Fatalf("advance step: %d %s", advRec.Code, advRec.Body.String())
	}
	pubMu.Lock()
	pubCount := len(publishedChannels)
	pubMu.Unlock()
	if pubCount == 0 {
		t.Fatal("expected Centrifugo broadcasts on collab:activity_run.<runId>")
	}
}
