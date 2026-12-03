package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"sort"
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
	"github.com/tutorgrid/tutorgrid/internal/lib/scanner"
	"github.com/tutorgrid/tutorgrid/internal/middleware"
	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/repository"
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

// TestPhase6MalwareGateFailClosedAndRescan verifies ADR 0009's real Cloudmersive
// scanning pipeline and fail-closed learner/quarantine download enforcement under FORCE RLS.
func TestPhase6MalwareGateFailClosedAndRescan(t *testing.T) {
	migrationDSN := os.Getenv("TUTORGRID_TEST_DATABASE_MIGRATION_URL")
	appDSN := os.Getenv("TUTORGRID_TEST_DATABASE_URL")
	if migrationDSN == "" || appDSN == "" {
		t.Skip("set TUTORGRID_TEST_DATABASE_MIGRATION_URL and TUTORGRID_TEST_DATABASE_URL to run Phase 6 malware gate tests")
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
	if _, err := migratorConn.Exec(ctx, "TRUNCATE resources, invitation_email_outbox, tenant_invitations, user_active_tenants, tenant_memberships, users, tenants CASCADE"); err != nil {
		t.Fatalf("truncate fixtures: %v", err)
	}

	appPool, err := pgxpool.New(ctx, appDSN)
	if err != nil {
		t.Fatalf("open app pool: %v", err)
	}
	defer appPool.Close()

	// Cloudmersive API test double controlled per filename
	avServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseMultipartForm(4 << 20); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		_, hdr, err := r.FormFile("inputFile")
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if hdr.Filename == "infected.pdf" {
			_ = json.NewEncoder(w).Encode(map[string]any{
				"CleanResult":  false,
				"FoundViruses": []map[string]string{{"FileName": hdr.Filename, "VirusName": "Eicar-Signature"}},
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"CleanResult":  true,
			"FoundViruses": []any{},
		})
	}))
	defer avServer.Close()

	store := newMemoryObjectStore()
	tenancyRepo := repository.NewTenancyRepository(appPool)
	tenancySvc := service.NewTenancyService(tenancyRepo, nil, "http://localhost:5173", &testLog)
	resourceRepo := repository.NewResourceRepository(appPool)
	resourceSvc := service.NewResourceService(resourceRepo, store, nil, &testLog)
	resourceSvc.ConfigureMalwareScanner(
		scanner.NewCloudmersiveClientWithBaseURL("test-cloudmersive-key", avServer.URL, avServer.Client()),
		true, // enforce fail-closed learner clean gate
	)

	validator := &stubSessionValidator{
		sessions: map[string]*limen.ValidatedSession{
			"teacher": {User: &limen.User{ID: "p6-teacher", Email: "p6-teacher@example.com"}},
			"learner": {User: &limen.User{ID: "p6-learner", Email: "p6-learner@example.com"}},
		},
	}

	srv := &server.Server{Logger: &testLog}
	authMW := middleware.NewAuthMiddleware(srv, validator, tenancySvc)
	tenancyHandler := handler.NewTenancyHandler(srv, tenancySvc, nil)
	resourceHandler := handler.NewResourceHandler(srv, resourceSvc)

	e := echo.New()
	e.HTTPErrorHandler = middleware.NewGlobalMiddlewares(srv).GlobalErrorHandler
	v1 := e.Group("/api/v1", authMW.RequireAuth)
	v1.POST("/tenants", tenancyHandler.CreateTenant)
	v1.POST("/invitations/accept", tenancyHandler.AcceptInvitation)
	tenantGrp := v1.Group("/tenants/current", authMW.RequireTenant)
	tenantGrp.POST("/invitations", tenancyHandler.CreateInvitation, authMW.RequirePermission(model.PermissionTenantInviteMember))

	resGrp := v1.Group("/resources", authMW.RequireTenant)
	resGrp.POST("/upload-url", resourceHandler.RequestUploadURL, authMW.RequirePermission(model.PermissionResourceWrite))
	resGrp.POST("/:id/complete", resourceHandler.CompleteUpload, authMW.RequirePermission(model.PermissionResourceWrite))
	resGrp.POST("/:id/rescan", resourceHandler.Rescan, authMW.RequirePermission(model.PermissionResourceWrite))
	resGrp.GET("/:id/download-url", resourceHandler.GetDownloadURL, authMW.RequirePermission(model.PermissionClassroomJoin))

	doJSON := func(method, path, tok string, body any) *httptest.ResponseRecorder {
		var buf bytes.Buffer
		if body != nil {
			_ = json.NewEncoder(&buf).Encode(body)
		}
		req := httptest.NewRequest(method, path, &buf)
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(&http.Cookie{Name: "test_session", Value: tok})
		rec := httptest.NewRecorder()
		e.ServeHTTP(rec, req)
		return rec
	}

	// Setup workspace + learner member (external_subject matches AuthMiddleware's "limen:<id>" prefix)
	teacherUser, err := tenancyRepo.UpsertUserBySubject(ctx, "limen:p6-teacher", "Pilot Teacher", "p6-teacher@example.com")
	if err != nil {
		t.Fatalf("upsert teacher: %v", err)
	}
	teacherMembership, err := tenancySvc.CreateTenantWithAdmin(ctx, teacherUser.ID, "Pilot School", "pilot-school")
	if err != nil {
		t.Fatalf("create tenant: %v", err)
	}
	tenantID := teacherMembership.TenantID

	learnerUser, err := tenancyRepo.UpsertUserBySubject(ctx, "limen:p6-learner", "Pilot Learner", "p6-learner@example.com")
	if err != nil {
		t.Fatalf("upsert learner: %v", err)
	}
	if _, err := migratorConn.Exec(ctx,
		`INSERT INTO public.tenant_memberships (tenant_id, user_id, role) VALUES ($1, $2, 'learner')`,
		tenantID, learnerUser.ID,
	); err != nil {
		t.Fatalf("insert learner membership: %v", err)
	}
	if _, err := migratorConn.Exec(ctx,
		`INSERT INTO public.user_active_tenants (user_id, active_tenant_id) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET active_tenant_id = EXCLUDED.active_tenant_id`,
		learnerUser.ID, tenantID,
	); err != nil {
		t.Fatalf("set learner active tenant: %v", err)
	}

	uploadAndComplete := func(filename string) uuid.UUID {
		pdfData := []byte("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n")
		upRec := doJSON(http.MethodPost, "/api/v1/resources/upload-url", "teacher", map[string]any{
			"filename":     filename,
			"content_type": "application/pdf",
			"size_bytes":   len(pdfData),
		})
		if upRec.Code != http.StatusCreated {
			t.Fatalf("upload-url %s: %d %s", filename, upRec.Code, upRec.Body.String())
		}
		var up struct {
			Resource struct {
				ID uuid.UUID `json:"id"`
			} `json:"resource"`
		}
		_ = json.Unmarshal(upRec.Body.Bytes(), &up)
		var objectKey string
		if err := migratorConn.QueryRow(ctx, `SELECT object_key FROM public.resources WHERE id = $1`, up.Resource.ID).Scan(&objectKey); err != nil {
			t.Fatalf("query object_key: %v", err)
		}
		store.putDirect(objectKey, "application/pdf", pdfData)

		compRec := doJSON(http.MethodPost, fmt.Sprintf("/api/v1/resources/%s/complete", up.Resource.ID), "teacher", nil)
		if compRec.Code != http.StatusOK {
			t.Fatalf("complete %s: %d %s", filename, compRec.Code, compRec.Body.String())
		}
		return up.Resource.ID
	}

	cleanID := uploadAndComplete("worksheet.pdf")
	infectedID := uploadAndComplete("infected.pdf")

	// 1. Fail-closed while pending: learner gets 403, teacher can still inspect own pending upload
	if dl := doJSON(http.MethodGet, fmt.Sprintf("/api/v1/resources/%s/download-url", cleanID), "learner", nil); dl.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for learner on pending resource, got %d %s", dl.Code, dl.Body.String())
	}
	if dl := doJSON(http.MethodGet, fmt.Sprintf("/api/v1/resources/%s/download-url", cleanID), "teacher", nil); dl.Code != http.StatusOK {
		t.Fatalf("expected 200 for teacher on pending resource, got %d %s", dl.Code, dl.Body.String())
	}

	// 2. Scan clean file -> learner download now succeeds
	if err := resourceSvc.ScanResource(ctx, tenantID, cleanID); err != nil {
		t.Fatalf("scan clean resource: %v", err)
	}
	if dl := doJSON(http.MethodGet, fmt.Sprintf("/api/v1/resources/%s/download-url", cleanID), "learner", nil); dl.Code != http.StatusOK {
		t.Fatalf("expected 200 for learner after clean scan, got %d %s", dl.Code, dl.Body.String())
	}

	// 3. Scan infected file -> quarantined, BOTH teacher and learner get 403, and rescan rejected (403)
	if err := resourceSvc.ScanResource(ctx, tenantID, infectedID); err != nil {
		t.Fatalf("scan infected resource: %v", err)
	}
	if dl := doJSON(http.MethodGet, fmt.Sprintf("/api/v1/resources/%s/download-url", infectedID), "learner", nil); dl.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for learner on infected resource, got %d", dl.Code)
	}
	if dl := doJSON(http.MethodGet, fmt.Sprintf("/api/v1/resources/%s/download-url", infectedID), "teacher", nil); dl.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for teacher on infected resource, got %d", dl.Code)
	}
	if rs := doJSON(http.MethodPost, fmt.Sprintf("/api/v1/resources/%s/rescan", infectedID), "teacher", nil); rs.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when trying to rescan infected resource, got %d", rs.Code)
	}
}

// TestPhase6OD07PilotConcurrencyResilienceAndIdempotency verifies OD-07 (Early Pilot Cohort:
// 15 concurrent live boards + reconnect seq-gap catch-up + concurrent duplicate activity submissions)
// directly against PostgreSQL FORCE RLS with zero data loss and zero duplicate rows.
func TestPhase6OD07PilotConcurrencyResilienceAndIdempotency(t *testing.T) {
	migrationDSN := os.Getenv("TUTORGRID_TEST_DATABASE_MIGRATION_URL")
	appDSN := os.Getenv("TUTORGRID_TEST_DATABASE_URL")
	if migrationDSN == "" || appDSN == "" {
		t.Skip("set TUTORGRID_TEST_DATABASE_MIGRATION_URL and TUTORGRID_TEST_DATABASE_URL to run OD-07 load test")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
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
	if _, err := migratorConn.Exec(ctx, "TRUNCATE activity_run_participants, activity_responses, activity_runs, activity_versions, activities, whiteboard_ops, whiteboard_snapshots, whiteboard_workspaces, whiteboard_sessions, whiteboard_versions, whiteboard_documents, lesson_versions, lesson_blocks, lesson_sections, lessons, resources, invitation_email_outbox, tenant_invitations, user_active_tenants, tenant_memberships, users, tenants CASCADE"); err != nil {
		t.Fatalf("truncate fixtures: %v", err)
	}

	poolCfg, err := pgxpool.ParseConfig(appDSN)
	if err != nil {
		t.Fatalf("parse pool config: %v", err)
	}
	poolCfg.MaxConns = 25 // Matches production VPS OD-07 pool sizing
	appPool, err := pgxpool.NewWithConfig(ctx, poolCfg)
	if err != nil {
		t.Fatalf("open app pool: %v", err)
	}
	defer appPool.Close()

	tenancyRepo := repository.NewTenancyRepository(appPool)
	tenancySvc := service.NewTenancyService(tenancyRepo, nil, "http://localhost:5173", &testLog)
	lessonRepo := repository.NewLessonRepository(appPool)
	wbRepo := repository.NewWhiteboardRepository(appPool)
	collabRepo := repository.NewCollabRepository(appPool)
	activityRepo := repository.NewActivityRepository(appPool)
	resourceRepo := repository.NewResourceRepository(appPool)

	wbSvc := service.NewWhiteboardService(wbRepo, lessonRepo, &testLog)
	collabSvc := service.NewCollabService(collabRepo, wbRepo, resourceRepo, nil, nil, nil, &testLog)
	activitySvc := service.NewActivityService(activityRepo, wbRepo, &testLog)

	// Provision tenant + teacher
	user, err := tenancyRepo.UpsertUserBySubject(ctx, "od07-teacher", "Pilot Teacher", "od07-teacher@example.com")
	if err != nil {
		t.Fatalf("ensure user: %v", err)
	}
	membership, err := tenancySvc.CreateTenantWithAdmin(ctx, user.ID, "OD-07 Pilot Academy", "od07-pilot-academy")
	if err != nil {
		t.Fatalf("create tenant: %v", err)
	}
	teacherTC := model.TenantContext{
		TenantID: membership.TenantID,
		UserID:   user.ID,
		Role:     model.RoleOrgAdmin,
	}

	// Provision 15 concurrent live boards (OD-07 Early Pilot target)
	const numBoards = 15
	const opsPerBoard = 6
	type boardSession struct {
		boardID     uuid.UUID
		workspaceID uuid.UUID
		pageID      string
	}
	sessions := make([]boardSession, numBoards)
	for i := 0; i < numBoards; i++ {
		doc, err := wbSvc.CreateBoard(ctx, teacherTC, model.CreateWhiteboardInput{
			Title:       fmt.Sprintf("Pilot Room %d", i+1),
			DensityMode: model.DensityMiddle,
		})
		if err != nil {
			t.Fatalf("create board %d: %v", i, err)
		}
		live, err := collabSvc.LaunchSession(ctx, teacherTC, doc.Board.ID, model.LaunchWhiteboardSessionInput{
			CollaborationMode: "learner_annotate",
		})
		if err != nil {
			t.Fatalf("launch session board %d: %v", i, err)
		}
		if len(live.Workspaces) == 0 {
			t.Fatalf("board %d launched with no shared workspace", i)
		}
		sessions[i] = boardSession{
			boardID:     doc.Board.ID,
			workspaceID: live.Workspaces[0].ID,
			pageID:      doc.Document.Pages[0].ID,
		}
	}

	// Burst concurrent whiteboard ops across all 15 live boards simultaneously
	var wg sync.WaitGroup
	var latMu sync.Mutex
	latencies := make([]time.Duration, 0, numBoards*opsPerBoard)
	errCh := make(chan error, numBoards*opsPerBoard)

	startBurst := time.Now()
	for bIdx := 0; bIdx < numBoards; bIdx++ {
		sess := sessions[bIdx]
		wg.Add(1)
		go func(room int, s boardSession) {
			defer wg.Done()
			for opIdx := 0; opIdx < opsPerBoard; opIdx++ {
				t0 := time.Now()
				objID := uuid.New()
				objPayload, _ := json.Marshal(map[string]any{
					"id":        objID,
					"type":      "shape",
					"order_key": fmt.Sprintf("a%02d", opIdx),
					"x":         float64(100 + opIdx*20),
					"y":         float64(100 + room*10),
					"width":     120,
					"height":    80,
					"opacity":   1,
					"payload": map[string]any{
						"shape":        "rectangle",
						"stroke":       "#8FAF94",
						"stroke_width": 2,
						"fill":         "transparent",
					},
				})
				_, err := collabSvc.SubmitCommand(ctx, teacherTC, s.workspaceID, model.SubmitCollabCommandInput{
					CommandID: uuid.NewString(),
					Type:      "object.upsert",
					PageID:    s.pageID,
					Payload:   objPayload,
				})
				latMu.Lock()
				latencies = append(latencies, time.Since(t0))
				latMu.Unlock()
				if err != nil {
					errCh <- fmt.Errorf("room %d op %d: %w", room, opIdx, err)
				}
			}
		}(bIdx, sess)
	}
	wg.Wait()
	close(errCh)
	for e := range errCh {
		t.Fatalf("concurrent whiteboard burst failed: %v", e)
	}

	// Verify reconnect catch-up recovery (from seq 2 -> must return ops 3..6) on every board
	for i, s := range sessions {
		catchup, err := collabSvc.GetWorkspaceCatchup(ctx, teacherTC, s.workspaceID, 2)
		if err != nil {
			t.Fatalf("catchup board %d: %v", i, err)
		}
		if len(catchup.TailOps) != opsPerBoard-2 {
			t.Fatalf("board %d reconnect catch-up: expected %d missed ops, got %d", i, opsPerBoard-2, len(catchup.TailOps))
		}
	}

	// Concurrent idempotent activity step replay across 15 simulated learners
	cfgRaw := json.RawMessage(`{
		"instructions":"OD-07 Load Check",
		"allow_retry":true,
		"show_immediate_feedback":true,
		"questions":[
			{"id":"q1","prompt":"2+2=?","options":[{"id":"a","label":"3"},{"id":"b","label":"4"}],"correct_option_id":"b","points":10}
		]
	}`)
	actDetail, err := activitySvc.CreateActivity(ctx, teacherTC, model.CreateActivityInput{
		Title:        "OD-07 Concurrency Quiz",
		ActivityType: model.ActivityTypeQuickQuiz,
		Config:       cfgRaw,
	})
	if err != nil {
		t.Fatalf("create activity: %v", err)
	}
	_, ver, err := activitySvc.PublishActivity(ctx, teacherTC, actDetail.Activity.ID, model.PublishActivityInput{
		ExpectedDraftRevision: actDetail.Activity.DraftRevision,
	})
	if err != nil {
		t.Fatalf("publish activity: %v", err)
	}
	runDetail, err := activitySvc.LaunchRun(ctx, teacherTC, model.LaunchActivityRunInput{
		ActivityID:        actDetail.Activity.ID,
		ActivityVersionID: &ver.ID,
		HostType:          model.ActivityHostStandalone,
		GameplayMode:      model.GameplayMasterySummit,
		StartImmediately:  true,
	})
	if err != nil {
		t.Fatalf("launch run: %v", err)
	}

	const numLearners = 15
	learners := make([]model.TenantContext, numLearners)
	for i := 0; i < numLearners; i++ {
		u, err := tenancyRepo.UpsertUserBySubject(ctx, fmt.Sprintf("od07-l-%d", i), fmt.Sprintf("Learner %d", i), fmt.Sprintf("od07-l-%d@example.com", i))
		if err != nil {
			t.Fatalf("ensure learner %d: %v", i, err)
		}
		if _, err := migratorConn.Exec(ctx,
			`INSERT INTO public.tenant_memberships (tenant_id, user_id, role) VALUES ($1, $2, 'learner')`,
			membership.TenantID, u.ID,
		); err != nil {
			t.Fatalf("add learner membership %d: %v", i, err)
		}
		learners[i] = model.TenantContext{TenantID: membership.TenantID, UserID: u.ID, Role: model.RoleLearner}
	}

	// Each of 15 learners fires 2 identical concurrent step submissions (30 goroutines total) -> must deduplicate cleanly to 15 unique scores
	var actWG sync.WaitGroup
	actErrs := make(chan error, numLearners*2)
	for i := 0; i < numLearners; i++ {
		ltc := learners[i]
		learnerName := fmt.Sprintf("Learner %d", i)
		idemKey := fmt.Sprintf("od07-idem-%d", i)
		for dup := 0; dup < 2; dup++ {
			actWG.Add(1)
			go func() {
				defer actWG.Done()
				_, err := activitySvc.SubmitStep(ctx, ltc, runDetail.Run.ID, learnerName, model.SubmitActivityStepInput{
					IdempotencyKey: idemKey,
					StepID:         "q1",
					DurationMS:     1200,
					Answer:         json.RawMessage(`{"option_id":"b"}`),
				})
				if err != nil {
					actErrs <- err
				}
			}()
		}
	}
	actWG.Wait()
	close(actErrs)
	for e := range actErrs {
		t.Fatalf("concurrent duplicate step replay failed: %v", e)
	}

	finalDetail, err := activitySvc.GetRunDetail(ctx, teacherTC, runDetail.Run.ID)
	if err != nil {
		t.Fatalf("get final run: %v", err)
	}
	if len(finalDetail.Participants) != numLearners {
		t.Fatalf("expected %d participants, got %d", numLearners, len(finalDetail.Participants))
	}
	for _, p := range finalDetail.Participants {
		if len(p.CompletedStepIDs) != 1 || p.RawScore != 10 || p.AccuracyPercent != 100 {
			t.Fatalf("duplicate step was not idempotently deduplicated for participant %s: completed=%v rawScore=%d accuracy=%d", p.UserID, p.CompletedStepIDs, p.RawScore, p.AccuracyPercent)
		}
	}

	sort.Slice(latencies, func(i, j int) bool { return latencies[i] < latencies[j] })
	p50 := latencies[len(latencies)/2]
	p95 := latencies[(len(latencies)*95)/100]
	t.Logf("OD-07 benchmark PASS: %d concurrent boards × %d ops (%d total in %v) | p50=%v p95=%v | %d learners × 2 concurrent duplicate replays deduplicated cleanly",
		numBoards, opsPerBoard, len(latencies), time.Since(startBurst).Round(time.Millisecond), p50.Round(time.Millisecond), p95.Round(time.Millisecond), numLearners)
}
