package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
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
	"github.com/tutorgrid/tutorgrid/internal/repository"
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

func TestWhiteboardCoreRLSRBACVersioningAndLessonIntegration(t *testing.T) {
	migrationDSN := os.Getenv("TUTORGRID_TEST_DATABASE_MIGRATION_URL")
	appDSN := os.Getenv("TUTORGRID_TEST_DATABASE_URL")
	if migrationDSN == "" || appDSN == "" {
		t.Skip("set TUTORGRID_TEST_DATABASE_MIGRATION_URL and TUTORGRID_TEST_DATABASE_URL to run whiteboard integration tests")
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

	if _, err := migratorConn.Exec(ctx, "TRUNCATE whiteboard_versions, whiteboard_documents, lesson_versions, lesson_blocks, lesson_sections, lessons, resources, invitation_email_outbox, tenant_invitations, user_active_tenants, tenant_memberships, users, tenants CASCADE"); err != nil {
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

	lessonSvc := service.NewLessonService(lessonRepo, resourceRepo, &testLog)
	lessonSvc.SetWhiteboardRepository(whiteboardRepo)
	whiteboardSvc := service.NewWhiteboardService(whiteboardRepo, lessonRepo, &testLog)
	whiteboardSvc.SetResourceRepository(resourceRepo)

	validator := &stubSessionValidator{
		sessions: map[string]*limen.ValidatedSession{
			"admin-a":   {User: &limen.User{ID: "wb-admin-a", Email: "wb-admin-a@example.com"}},
			"teacher-a": {User: &limen.User{ID: "wb-teacher-a", Email: "wb-teacher-a@example.com"}},
			"teacher-2": {User: &limen.User{ID: "wb-teacher-2", Email: "wb-teacher-2@example.com"}},
			"learner-a": {User: &limen.User{ID: "wb-learner-a", Email: "wb-learner-a@example.com"}},
			"admin-b":   {User: &limen.User{ID: "wb-admin-b", Email: "wb-admin-b@example.com"}},
		},
	}

	srv := &server.Server{Logger: &testLog}
	authMW := middleware.NewAuthMiddleware(srv, validator, tenancySvc)
	tenancyHandler := handler.NewTenancyHandler(srv, tenancySvc, nil)
	lessonHandler := handler.NewLessonHandler(srv, lessonSvc)
	whiteboardHandler := handler.NewWhiteboardHandler(srv, whiteboardSvc)

	e := echo.New()
	e.HTTPErrorHandler = middleware.NewGlobalMiddlewares(srv).GlobalErrorHandler
	v1 := e.Group("/api/v1")
	authed := v1.Group("", authMW.RequireAuth)
	authed.POST("/tenants", tenancyHandler.CreateTenant)
	authed.GET("/me", tenancyHandler.Me)

	lessonGroup := authed.Group("/lessons", authMW.RequireTenant, authMW.RequirePermission(model.PermissionLessonAuthor))
	lessonGroup.POST("", lessonHandler.Create)
	lessonGroup.PUT("/:id/draft", lessonHandler.SaveDraft)
	lessonGroup.POST("/:id/publish", lessonHandler.Publish)
	lessonGroup.GET("/:id", lessonHandler.Get)

	wbGroup := authed.Group("/whiteboards", authMW.RequireTenant, authMW.RequirePermission(model.PermissionLessonAuthor))
	wbGroup.GET("", whiteboardHandler.List)
	wbGroup.POST("", whiteboardHandler.Create)
	wbGroup.GET("/:id", whiteboardHandler.Get)
	wbGroup.PUT("/:id/draft", whiteboardHandler.SaveDraft)
	wbGroup.POST("/:id/publish", whiteboardHandler.Publish)
	wbGroup.GET("/:id/versions", whiteboardHandler.ListVersions)
	wbGroup.GET("/:id/versions/:versionNumber", whiteboardHandler.GetVersion)
	wbGroup.POST("/:id/versions/:versionNumber/restore", whiteboardHandler.RestoreVersion)
	wbGroup.POST("/:id/duplicate", whiteboardHandler.Duplicate)
	wbGroup.POST("/:id/archive", whiteboardHandler.Archive)
	wbGroup.POST("/:id/unarchive", whiteboardHandler.Unarchive)
	wbGroup.DELETE("/:id", whiteboardHandler.Delete)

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

	// Provision Tenant A (admin-a, teacher-a, teacher-2, learner-a) and Tenant B (admin-b)
	rec := doJSON(http.MethodPost, "/api/v1/tenants", "admin-a", map[string]string{"name": "Alpha Academy", "slug": "alpha-academy"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create tenant A: %d %s", rec.Code, rec.Body.String())
	}
	var tenantAResp struct {
		Membership model.Membership `json:"membership"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &tenantAResp)
	tenantAID := tenantAResp.Membership.TenantID

	rec = doJSON(http.MethodPost, "/api/v1/tenants", "admin-b", map[string]string{"name": "Beta Academy", "slug": "beta-academy"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create tenant B: %d %s", rec.Code, rec.Body.String())
	}

	addMember := func(sess string, role model.Role) {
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
	}
	addMember("teacher-a", model.RoleTeacher)
	addMember("teacher-2", model.RoleTeacher)
	addMember("learner-a", model.RoleLearner)

	// 1. Learner receives 403 on whiteboard authoring endpoints
	if rec := doJSON(http.MethodGet, "/api/v1/whiteboards", "learner-a", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("expected learner 403 on list whiteboards, got %d", rec.Code)
	}
	if rec := doJSON(http.MethodPost, "/api/v1/whiteboards", "learner-a", map[string]any{"title": "Nope"}); rec.Code != http.StatusForbidden {
		t.Fatalf("expected learner 403 on create whiteboard, got %d", rec.Code)
	}

	// 2. Teacher A creates a multi-page board and saves rich typed objects
	rec = doJSON(http.MethodPost, "/api/v1/whiteboards", "teacher-a", map[string]any{
		"title":        "Linear Equations Visual Lab",
		"subject":      "Mathematics",
		"grade_band":   "Grades 6-8",
		"density_mode": "middle",
		"theme":        "dark_slate",
		"template":     "math_grid",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create board: %d %s", rec.Code, rec.Body.String())
	}
	var created model.WhiteboardBoardDetail
	if err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode created board: %v", err)
	}
	boardID := created.Board.ID
	if created.Board.DraftRevision != 1 || created.Board.PageCount != 1 {
		t.Fatalf("unexpected created board metadata: %+v", created.Board)
	}

	// Peer teacher cannot view Teacher A's unpublished private draft
	if rec := doJSON(http.MethodGet, "/api/v1/whiteboards/"+boardID.String(), "teacher-2", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("expected peer teacher 404 on unpublished draft, got %d", rec.Code)
	}

	// Add page 2 and rich typed objects (stroke, sketch shape, arrow, text)
	page2ID := uuid.New().String()
	doc := created.Document
	doc.Pages[0].Objects = []model.WhiteboardObject{
		{
			ID:       uuid.New().String(),
			Type:     model.WhiteboardObjStroke,
			OrderKey: "a0",
			X:        50,
			Y:        60,
			Width:    160,
			Height:   90,
			Opacity:  1,
			Payload:  json.RawMessage(`{"tool":"pen","color":"#F3F0E8","size":4,"opacity":1,"points":[[0,0,0.5],[80,45,0.6],[160,90,0.5]]}`),
		},
		{
			ID:        uuid.New().String(),
			Type:      model.WhiteboardObjShape,
			OrderKey:  "a1",
			X:         300,
			Y:         120,
			Width:     220,
			Height:    120,
			Opacity:   1,
			StyleMode: "sketch",
			Payload:   json.RawMessage(`{"shape_kind":"rounded_rect","fill":"#181F1A","stroke":"#8FAF94","stroke_width":2,"label":"Step 1"}`),
		},
	}
	doc.Pages = append(doc.Pages, model.WhiteboardPage{
		ID:       page2ID,
		Name:     "Practice Graph",
		OrderKey: "a1",
		Width:    1600,
		Height:   1000,
		Background: model.WhiteboardPageBackground{
			Theme:    "light_paper",
			Grid:     "coordinate",
			GridSize: 32,
			Template: "coordinate_plane",
		},
		Groups: []model.WhiteboardGroup{},
		Objects: []model.WhiteboardObject{
			{
				ID:       uuid.New().String(),
				Type:     model.WhiteboardObjText,
				OrderKey: "a0",
				X:        120,
				Y:        80,
				Width:    320,
				Height:   70,
				Opacity:  1,
				Payload:  json.RawMessage(`{"text":"Plot y = 2x + 1","font_family":"Fredoka","font_size":26,"font_weight":"semibold","color":"#101411"}`),
			},
		},
	})

	rec = doJSON(http.MethodPut, "/api/v1/whiteboards/"+boardID.String()+"/draft", "teacher-a", model.SaveWhiteboardDraftInput{
		ExpectedDraftRevision: 1,
		Title:                 "Linear Equations Visual Lab v1",
		Subject:               "Mathematics",
		GradeBand:             "Grades 6-8",
		DensityMode:           model.DensityMiddle,
		Document:              doc,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("save draft rev 1: %d %s", rec.Code, rec.Body.String())
	}
	var saved model.WhiteboardBoardDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &saved)
	if saved.Board.DraftRevision != 2 || saved.Board.PageCount != 2 || saved.Board.ObjectCount != 3 {
		t.Fatalf("unexpected saved board counts: rev=%d pages=%d objs=%d", saved.Board.DraftRevision, saved.Board.PageCount, saved.Board.ObjectCount)
	}

	// 3. Optimistic concurrency check (stale revision 1 -> 409)
	rec = doJSON(http.MethodPut, "/api/v1/whiteboards/"+boardID.String()+"/draft", "teacher-a", model.SaveWhiteboardDraftInput{
		ExpectedDraftRevision: 1,
		Title:                 "Stale Write",
		Document:              doc,
	})
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 on stale revision, got %d %s", rec.Code, rec.Body.String())
	}

	// 4. Publish immutable v1
	rec = doJSON(http.MethodPost, "/api/v1/whiteboards/"+boardID.String()+"/publish", "teacher-a", model.PublishWhiteboardInput{
		ExpectedDraftRevision: 2,
		ChangeSummary:         "Initial 2-page visual lab",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("publish v1: %d %s", rec.Code, rec.Body.String())
	}

	// Verify DB immutability trigger & tutorgrid_app privilege enforcement on whiteboard_versions
	if _, err := migratorConn.Exec(ctx, `UPDATE public.whiteboard_versions SET change_summary = 'tampered' WHERE board_id = $1`, boardID); err == nil {
		t.Fatal("expected DB trigger to block UPDATE on whiteboard_versions")
	}
	if _, err := migratorConn.Exec(ctx, `DELETE FROM public.whiteboard_versions WHERE board_id = $1`, boardID); err == nil {
		t.Fatal("expected DB trigger to block DELETE on whiteboard_versions")
	}

	// Author edits draft AFTER v1 (becomes private draft rev 3)
	rec = doJSON(http.MethodPut, "/api/v1/whiteboards/"+boardID.String()+"/draft", "teacher-a", model.SaveWhiteboardDraftInput{
		ExpectedDraftRevision: 2,
		Title:                 "SECRET UNPUBLISHED DRAFT TITLE",
		Subject:               "Mathematics",
		GradeBand:             "Grades 6-8",
		DensityMode:           model.DensityMiddle,
		Document:              doc,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("save private draft rev 2->3: %d %s", rec.Code, rec.Body.String())
	}

	// 5. Peer teacher reads strictly from immutable v1 snapshot (never sees private draft!)
	rec = doJSON(http.MethodGet, "/api/v1/whiteboards/"+boardID.String(), "teacher-2", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("peer teacher get published board: %d %s", rec.Code, rec.Body.String())
	}
	var peerView model.WhiteboardBoardDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &peerView)
	if peerView.CanEdit {
		t.Fatal("expected peer teacher CanEdit=false")
	}
	if peerView.Board.Title != "Linear Equations Visual Lab v1" {
		t.Fatalf("peer teacher leaked unpublished draft title: %q", peerView.Board.Title)
	}

	// Peer teacher cannot overwrite author's draft
	if rec := doJSON(http.MethodPut, "/api/v1/whiteboards/"+boardID.String()+"/draft", "teacher-2", model.SaveWhiteboardDraftInput{
		ExpectedDraftRevision: 3,
		Title:                 "Hijack",
		Document:              doc,
	}); rec.Code != http.StatusForbidden {
		t.Fatalf("expected peer teacher 403 on SaveDraft, got %d", rec.Code)
	}

	// Peer teacher duplicates strictly from immutable v1 with fresh UUIDs
	rec = doJSON(http.MethodPost, "/api/v1/whiteboards/"+boardID.String()+"/duplicate", "teacher-2", nil)
	if rec.Code != http.StatusCreated {
		t.Fatalf("peer teacher duplicate: %d %s", rec.Code, rec.Body.String())
	}
	var dupDetail model.WhiteboardBoardDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &dupDetail)
	if dupDetail.Board.Title != "Linear Equations Visual Lab v1 (Copy)" {
		t.Fatalf("peer duplicate leaked draft title: %q", dupDetail.Board.Title)
	}
	if dupDetail.Document.Pages[0].ID == saved.Document.Pages[0].ID {
		t.Fatal("expected duplicated board to have fresh page UUIDs")
	}

	// 6. Publish v2 and restore v1 back to draft (leaving v1 and v2 immutable)
	rec = doJSON(http.MethodPost, "/api/v1/whiteboards/"+boardID.String()+"/publish", "teacher-a", model.PublishWhiteboardInput{
		ExpectedDraftRevision: 3,
		ChangeSummary:         "Updated title for v2",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("publish v2: %d %s", rec.Code, rec.Body.String())
	}

	rec = doJSON(http.MethodPost, "/api/v1/whiteboards/"+boardID.String()+"/versions/1/restore", "teacher-a", model.RestoreWhiteboardVersionInput{
		ExpectedDraftRevision: 3,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("restore v1: %d %s", rec.Code, rec.Body.String())
	}
	var restored model.WhiteboardBoardDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &restored)
	if restored.Board.DraftRevision != 4 || restored.Board.Title != "Linear Equations Visual Lab v1" {
		t.Fatalf("unexpected restored draft state: rev=%d title=%q", restored.Board.DraftRevision, restored.Board.Title)
	}

	rec = doJSON(http.MethodGet, "/api/v1/whiteboards/"+boardID.String()+"/versions", "teacher-a", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("list versions: %d %s", rec.Code, rec.Body.String())
	}
	var verList struct {
		Versions []model.WhiteboardVersionSummary `json:"versions"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &verList)
	if len(verList.Versions) != 2 || verList.Versions[0].VersionNumber != 2 || verList.Versions[1].VersionNumber != 1 {
		t.Fatalf("expected immutable versions [2,1], got %+v", verList.Versions)
	}

	// 7. Published board cannot be permanently deleted; unpublished duplicate CAN be deleted
	if rec := doJSON(http.MethodDelete, "/api/v1/whiteboards/"+boardID.String(), "teacher-a", nil); rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 deleting published board, got %d", rec.Code)
	}
	if rec := doJSON(http.MethodDelete, "/api/v1/whiteboards/"+dupDetail.Board.ID.String(), "teacher-2", nil); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting unpublished board, got %d %s", rec.Code, rec.Body.String())
	}

	// 8. Lesson Studio whiteboard_ref integration & tenant ownership check
	lessonRec := doJSON(http.MethodPost, "/api/v1/lessons", "teacher-a", model.CreateLessonInput{
		Title:   "Linear Functions Lesson",
		Subject: "Mathematics",
	})
	if lessonRec.Code != http.StatusCreated {
		t.Fatalf("create lesson: %d %s", lessonRec.Code, lessonRec.Body.String())
	}
	var lessonDoc model.LessonDocument
	_ = json.Unmarshal(lessonRec.Body.Bytes(), &lessonDoc)

	refPayload, _ := json.Marshal(model.WhiteboardRefPayload{
		BoardID:         boardID,
		Caption:         "Walk through page 1 then plot on page 2",
		PresentationCue: "Share screen",
	})
	saveLessonRec := doJSON(http.MethodPut, "/api/v1/lessons/"+lessonDoc.Lesson.ID.String()+"/draft", "teacher-a", model.SaveLessonDraftInput{
		ExpectedDraftRevision: 1,
		Title:                 lessonDoc.Lesson.Title,
		Subject:               "Mathematics",
		DensityMode:           model.DensityMiddle,
		Sections: []model.DraftSectionInput{
			{ID: lessonDoc.Sections[0].ID, Title: lessonDoc.Sections[0].Title, Position: 0},
		},
		Blocks: []model.DraftBlockInput{
			{
				ID:            uuid.New(),
				SectionID:     lessonDoc.Sections[0].ID,
				BlockType:     model.BlockTypeWhiteboardRef,
				SchemaVersion: 1,
				Position:      0,
				Payload:       refPayload,
			},
		},
	})
	if saveLessonRec.Code != http.StatusOK {
		t.Fatalf("attach whiteboard_ref to lesson: %d %s", saveLessonRec.Code, saveLessonRec.Body.String())
	}
	var updatedLesson model.LessonDocument
	_ = json.Unmarshal(saveLessonRec.Body.Bytes(), &updatedLesson)
	var hydratedRef model.WhiteboardRefPayload
	_ = json.Unmarshal(updatedLesson.Blocks[0].Payload, &hydratedRef)
	if hydratedRef.Title != "Linear Equations Visual Lab v1" || hydratedRef.PageCount != 2 {
		t.Fatalf("expected server-hydrated whiteboard_ref, got %+v", hydratedRef)
	}

	// 9. Cross-tenant FORCE RLS isolation (Tenant B cannot view Tenant A's board or attach it)
	if rec := doJSON(http.MethodGet, "/api/v1/whiteboards/"+boardID.String(), "admin-b", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("expected Tenant B 404 on Tenant A board, got %d", rec.Code)
	}
	rec = doJSON(http.MethodGet, "/api/v1/whiteboards", "admin-b", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("Tenant B list boards: %d", rec.Code)
	}
	var listB struct {
		Boards []model.WhiteboardListItem `json:"boards"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &listB)
	if len(listB.Boards) != 0 {
		t.Fatalf("expected Tenant B to see 0 boards, saw %d", len(listB.Boards))
	}

	// Tenant B cannot attach Tenant A's board into a Tenant B lesson
	lessonBRec := doJSON(http.MethodPost, "/api/v1/lessons", "admin-b", model.CreateLessonInput{Title: "Tenant B Lesson"})
	var lessonB model.LessonDocument
	_ = json.Unmarshal(lessonBRec.Body.Bytes(), &lessonB)
	crossAttachRec := doJSON(http.MethodPut, "/api/v1/lessons/"+lessonB.Lesson.ID.String()+"/draft", "admin-b", model.SaveLessonDraftInput{
		ExpectedDraftRevision: 1,
		Title:                 "Tenant B Lesson",
		DensityMode:           model.DensityMiddle,
		Sections:              []model.DraftSectionInput{{ID: lessonB.Sections[0].ID, Title: "Intro", Position: 0}},
		Blocks: []model.DraftBlockInput{{
			ID:            uuid.New(),
			SectionID:     lessonB.Sections[0].ID,
			BlockType:     model.BlockTypeWhiteboardRef,
			SchemaVersion: 1,
			Position:      0,
			Payload:       refPayload,
		}},
	})
	if crossAttachRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when Tenant B attaches Tenant A whiteboard, got %d %s", crossAttachRec.Code, crossAttachRec.Body.String())
	}

	// 10. Archive / unarchive + get version detail check
	if rec := doJSON(http.MethodPost, "/api/v1/whiteboards/"+boardID.String()+"/archive", "teacher-a", nil); rec.Code != http.StatusOK {
		t.Fatalf("archive board: %d %s", rec.Code, rec.Body.String())
	}
	if rec := doJSON(http.MethodGet, "/api/v1/whiteboards/"+boardID.String(), "teacher-2", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("expected peer teacher 404 on archived board, got %d", rec.Code)
	}
	if rec := doJSON(http.MethodPost, "/api/v1/whiteboards/"+boardID.String()+"/unarchive", "teacher-a", nil); rec.Code != http.StatusOK {
		t.Fatalf("unarchive board: %d %s", rec.Code, rec.Body.String())
	}
	if rec := doJSON(http.MethodGet, "/api/v1/whiteboards/"+boardID.String()+"/versions/"+strconv.Itoa(1), "teacher-2", nil); rec.Code != http.StatusOK {
		t.Fatalf("expected peer teacher 200 on published v1 detail, got %d %s", rec.Code, rec.Body.String())
	}

	// 11. Slice 5b: Persist & publish all 8 typed educational primitives through PostgreSQL FORCE RLS
	eduRec := doJSON(http.MethodPost, "/api/v1/whiteboards", "teacher-a", map[string]any{
		"title":        "Slice 5b Educational Primitives Lab",
		"subject":      "STEM & English",
		"grade_band":   "Grades 4-8",
		"density_mode": "middle",
		"theme":        "dark_slate",
		"template":     "blank",
	})
	if eduRec.Code != http.StatusCreated {
		t.Fatalf("create edu board: %d %s", eduRec.Code, eduRec.Body.String())
	}
	var eduBoard model.WhiteboardBoardDetail
	_ = json.Unmarshal(eduRec.Body.Bytes(), &eduBoard)

	node1ID := uuid.New().String()
	node2ID := uuid.New().String()
	eduDoc := eduBoard.Document
	eduDoc.Pages[0].Objects = []model.WhiteboardObject{
		{ID: uuid.New().String(), Type: model.WhiteboardObjMathEquation, OrderKey: "a0", X: 40, Y: 40, Width: 280, Height: 90, Opacity: 1, Payload: json.RawMessage(`{"latex":"a^2 + b^2 = c^2","display_mode":"block","font_size":28,"color":"#F3F0E8"}`)},
		{ID: uuid.New().String(), Type: model.WhiteboardObjNumberLine, OrderKey: "a1", X: 40, Y: 160, Width: 500, Height: 120, Opacity: 1, Payload: json.RawMessage(`{"min":0,"max":2,"step":0.25,"mode":"fractions","denominator":4,"show_labels":true,"markers":[{"id":"m1","value":0.75,"label":"3/4","color":"#D6C29F"}],"jumps":[{"id":"j1","from":0,"to":0.75,"label":"+3/4","color":"#8FAF94"}]}`)},
		{ID: uuid.New().String(), Type: model.WhiteboardObjCoordinatePlane, OrderKey: "a2", X: 580, Y: 40, Width: 360, Height: 360, Opacity: 1, Payload: json.RawMessage(`{"x_min":-5,"x_max":5,"y_min":-5,"y_max":5,"grid_step":1,"show_grid":true,"show_labels":true,"points":[{"id":"p1","x":1,"y":2,"label":"P","color":"#D6C29F"}],"functions":[{"id":"f1","expression":"x^2 - 2","label":"y = x^2 - 2","color":"#8FAF94","visible":true}]}`)},
		{ID: uuid.New().String(), Type: model.WhiteboardObjGeometryTool, OrderKey: "a3", X: 40, Y: 320, Width: 320, Height: 110, Opacity: 1, Payload: json.RawMessage(`{"tool_kind":"fraction_bar","numerator":3,"denominator":5,"accent_color":"#8FAF94","stroke_color":"#F3F0E8","label":"3/5 shaded"}`)},
		{ID: node1ID, Type: model.WhiteboardObjDiagramNode, OrderKey: "a4", X: 40, Y: 470, Width: 200, Height: 84, Opacity: 1, Payload: json.RawMessage(`{"node_kind":"mind_root","title":"Ecosystems","fill":"#181F1A","stroke":"#8FAF94","text_color":"#F3F0E8"}`)},
		{ID: node2ID, Type: model.WhiteboardObjDiagramNode, OrderKey: "a5", X: 310, Y: 470, Width: 200, Height: 84, Opacity: 1, Payload: json.RawMessage(`{"node_kind":"mind_branch","title":"Producers","fill":"#181F1A","stroke":"#D6C29F","text_color":"#F3F0E8"}`)},
		{ID: uuid.New().String(), Type: model.WhiteboardObjLineArrow, OrderKey: "a6", X: 240, Y: 500, Width: 70, Height: 24, Opacity: 1, Payload: json.RawMessage(`{"kind":"arrow","points":[0,12,70,12],"stroke":"#8FAF94","stroke_width":3,"from_object_id":"` + node1ID + `","to_object_id":"` + node2ID + `"}`)},
		{ID: uuid.New().String(), Type: model.WhiteboardObjChart, OrderKey: "a7", X: 580, Y: 430, Width: 340, Height: 220, Opacity: 1, Payload: json.RawMessage(`{"chart_kind":"pie","title":"Energy Sources","show_values":true,"show_legend":true,"data":[{"label":"Solar","value":45,"color":"#8FAF94"},{"label":"Wind","value":35,"color":"#7AAED6"},{"label":"Hydro","value":20,"color":"#D6C29F"}]}`)},
		{ID: uuid.New().String(), Type: model.WhiteboardObjEnglishTiles, OrderKey: "a8", X: 40, Y: 600, Width: 480, Height: 120, Opacity: 1, Payload: json.RawMessage(`{"sentence":"Bright planets orbit quietly.","mode":"both","show_pos_colors":true,"speech_rate":0.95,"tiles":[{"id":"t1","text":"planets","pos":"Noun","syllables":["plan","ets"]}]}`)},
		{ID: uuid.New().String(), Type: model.WhiteboardObjSticker, OrderKey: "a9", X: 960, Y: 430, Width: 130, Height: 130, Opacity: 1, Payload: json.RawMessage(`{"sticker_id":"rocket","label":"Blast off!","accent_color":"#D6C29F","show_label":true}`)},
	}

	saveEduRec := doJSON(http.MethodPut, "/api/v1/whiteboards/"+eduBoard.Board.ID.String()+"/draft", "teacher-a", model.SaveWhiteboardDraftInput{
		ExpectedDraftRevision: 1,
		Title:                 eduBoard.Board.Title,
		Subject:               "STEM & English",
		GradeBand:             "Grades 4-8",
		DensityMode:           model.DensityMiddle,
		Document:              eduDoc,
	})
	if saveEduRec.Code != http.StatusOK {
		t.Fatalf("save Slice 5b edu board: %d %s", saveEduRec.Code, saveEduRec.Body.String())
	}
	var savedEdu model.WhiteboardBoardDetail
	_ = json.Unmarshal(saveEduRec.Body.Bytes(), &savedEdu)
	if savedEdu.Board.ObjectCount != 10 {
		t.Fatalf("expected 10 persisted educational objects, got %d", savedEdu.Board.ObjectCount)
	}

	pubEduRec := doJSON(http.MethodPost, "/api/v1/whiteboards/"+eduBoard.Board.ID.String()+"/publish", "teacher-a", model.PublishWhiteboardInput{
		ExpectedDraftRevision: 2,
		ChangeSummary:         "Published all 8 educational primitive types",
	})
	if pubEduRec.Code != http.StatusCreated {
		t.Fatalf("publish Slice 5b edu board: %d %s", pubEduRec.Code, pubEduRec.Body.String())
	}

	// 12. Migration 010: Pin immutable published lesson version (v1) + resource_object + rich styling
	pubLessonRec := doJSON(http.MethodPost, "/api/v1/lessons/"+lessonDoc.Lesson.ID.String()+"/publish", "teacher-a", model.PublishLessonInput{
		ExpectedDraftRevision: 2,
		ChangeSummary:         "Publish v1 for whiteboard import",
	})
	if pubLessonRec.Code != http.StatusCreated {
		t.Fatalf("publish lesson for pin test: %d %s", pubLessonRec.Code, pubLessonRec.Body.String())
	}
	var pubLessonResp struct {
		Version model.LessonVersionSummary `json:"version"`
	}
	_ = json.Unmarshal(pubLessonRec.Body.Bytes(), &pubLessonResp)
	verNum := pubLessonResp.Version.VersionNumber
	verID := pubLessonResp.Version.ID

	eduDoc.Pages[0].Background.CanvasMode = "infinite"

	// Insert a real tenant-owned Ready resource for resource_object verification & availability hydration
	realResID := uuid.New()
	if err := database.RunInTenantTx(ctx, appPool, tenantAID, func(ctx context.Context, tx pgx.Tx) error {
		var uploaderID uuid.UUID
		if err := tx.QueryRow(ctx, `SELECT user_id FROM public.tenant_memberships WHERE tenant_id = @tid LIMIT 1`, pgx.StrictNamedArgs{"tid": tenantAID}).Scan(&uploaderID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO public.resources (id, tenant_id, uploaded_by_user_id, filename, content_type, size_bytes, object_key, status, malware_scan_status)
			VALUES (@id, @tenant_id, @user_id, 'LabGuide.pdf', 'application/pdf', 240000, @object_key, 'ready', 'pending')
		`, pgx.StrictNamedArgs{
			"id":         realResID,
			"tenant_id":  tenantAID,
			"user_id":    uploaderID,
			"object_key": "tenants/" + tenantAID.String() + "/resources/" + realResID.String() + "-LabGuide.pdf",
		})
		return err
	}); err != nil {
		t.Fatalf("seed ready resource for whiteboard: %v", err)
	}

	eduDoc.Pages[0].Objects = append(eduDoc.Pages[0].Objects, model.WhiteboardObject{
		ID: uuid.New().String(), Type: model.WhiteboardObjResourceObject, OrderKey: "b0",
		X: 1120, Y: 40, Width: 300, Height: 110, Opacity: 1,
		Payload: json.RawMessage(`{"resource_id":"` + realResID.String() + `","filename":"spoofed.pdf","content_type":"application/pdf","size_bytes":1,"caption":"Reference handout"}`),
	})
	pinSaveRec := doJSON(http.MethodPut, "/api/v1/whiteboards/"+eduBoard.Board.ID.String()+"/draft", "teacher-a", model.SaveWhiteboardDraftInput{
		ExpectedDraftRevision:     2,
		Title:                     eduBoard.Board.Title,
		Subject:                   "STEM & English",
		GradeBand:                 "Grades 4-8",
		DensityMode:               model.DensityMiddle,
		LessonID:                  &lessonDoc.Lesson.ID,
		SourceLessonVersionID:     &verID,
		SourceLessonVersionNumber: &verNum,
		Document:                  eduDoc,
	})
	if pinSaveRec.Code != http.StatusOK {
		t.Fatalf("pin published lesson version on board: %d %s", pinSaveRec.Code, pinSaveRec.Body.String())
	}
	var pinnedBoard model.WhiteboardBoardDetail
	_ = json.Unmarshal(pinSaveRec.Body.Bytes(), &pinnedBoard)
	if pinnedBoard.Board.SourceLessonVersionID == nil || *pinnedBoard.Board.SourceLessonVersionID != verID ||
		pinnedBoard.Board.SourceLessonVersionNumber == nil || *pinnedBoard.Board.SourceLessonVersionNumber != 1 {
		t.Fatalf("expected pinned lesson version v1 (%s), got %+v", verID, pinnedBoard.Board)
	}
	if avail, ok := pinnedBoard.ResourceAvailability[realResID.String()]; !ok || !avail.Available || avail.Filename != "LabGuide.pdf" {
		t.Fatalf("expected server-hydrated available LabGuide.pdf resource availability, got %+v", pinnedBoard.ResourceAvailability)
	}

	// Cross-tenant resource_object attachment must fail with 400
	crossResDoc := eduDoc
	crossResDoc.Pages[0].Objects = append(crossResDoc.Pages[0].Objects, model.WhiteboardObject{
		ID: uuid.New().String(), Type: model.WhiteboardObjResourceObject, OrderKey: "b1",
		X: 1120, Y: 180, Width: 300, Height: 110, Opacity: 1,
		Payload: json.RawMessage(`{"resource_id":"` + uuid.New().String() + `","filename":"Missing.pdf"}`),
	})
	if crossResRec := doJSON(http.MethodPut, "/api/v1/whiteboards/"+eduBoard.Board.ID.String()+"/draft", "teacher-a", model.SaveWhiteboardDraftInput{
		ExpectedDraftRevision: 3,
		Title:                 eduBoard.Board.Title,
		Document:              crossResDoc,
	}); crossResRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 attaching nonexistent/cross-tenant resource_object, got %d %s", crossResRec.Code, crossResRec.Body.String())
	}

	// Cross-tenant lesson version pin must fail with 400
	crossPinRec := doJSON(http.MethodPost, "/api/v1/whiteboards", "admin-b", map[string]any{
		"title":                        "Cross Tenant Pin Attempt",
		"lesson_id":                    lessonDoc.Lesson.ID.String(),
		"source_lesson_version_id":     verID.String(),
		"source_lesson_version_number": 1,
	})
	if crossPinRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for cross-tenant lesson version pin, got %d %s", crossPinRec.Code, crossPinRec.Body.String())
	}
}
