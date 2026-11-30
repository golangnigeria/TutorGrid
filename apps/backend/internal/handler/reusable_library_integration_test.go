package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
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

func TestReusableLibraryTemplatesDeepCopyRLSandRBAC(t *testing.T) {
	migrationDSN := os.Getenv("TUTORGRID_TEST_DATABASE_MIGRATION_URL")
	appDSN := os.Getenv("TUTORGRID_TEST_DATABASE_URL")
	if migrationDSN == "" || appDSN == "" {
		t.Skip("set TUTORGRID_TEST_DATABASE_MIGRATION_URL and TUTORGRID_TEST_DATABASE_URL to run reusable library integration tests")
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

	if _, err := migratorConn.Exec(ctx, "TRUNCATE lesson_reusable_items, lesson_versions, lesson_blocks, lesson_sections, lessons, resources, invitation_email_outbox, tenant_invitations, user_active_tenants, tenant_memberships, users, tenants CASCADE"); err != nil {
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
	lessonSvc := service.NewLessonService(lessonRepo, resourceRepo, &testLog)
	reusableRepo := repository.NewReusableLibraryRepository(appPool)
	reusableSvc := service.NewReusableLibraryService(reusableRepo, lessonRepo, resourceRepo, &testLog)

	validator := &stubSessionValidator{
		sessions: map[string]*limen.ValidatedSession{
			"admin-a":   {User: &limen.User{ID: "rl-admin-a", Email: "rl-admin-a@example.com"}},
			"teacher-a": {User: &limen.User{ID: "rl-teacher-a", Email: "rl-teacher-a@example.com"}},
			"teacher-2": {User: &limen.User{ID: "rl-teacher-2", Email: "rl-teacher-2@example.com"}},
			"learner-a": {User: &limen.User{ID: "rl-learner-a", Email: "rl-learner-a@example.com"}},
			"admin-b":   {User: &limen.User{ID: "rl-admin-b", Email: "rl-admin-b@example.com"}},
		},
	}

	srv := &server.Server{Logger: &testLog}
	authMW := middleware.NewAuthMiddleware(srv, validator, tenancySvc)
	tenancyHandler := handler.NewTenancyHandler(srv, tenancySvc, nil)
	lessonHandler := handler.NewLessonHandler(srv, lessonSvc)
	reusableHandler := handler.NewReusableLibraryHandler(srv, reusableSvc)

	e := echo.New()
	e.HTTPErrorHandler = middleware.NewGlobalMiddlewares(srv).GlobalErrorHandler
	v1 := e.Group("/api/v1")
	authed := v1.Group("", authMW.RequireAuth)
	authed.POST("/tenants", tenancyHandler.CreateTenant)
	authed.GET("/me", tenancyHandler.Me)

	lessons := authed.Group("/lessons", authMW.RequireTenant, authMW.RequirePermission(model.PermissionLessonAuthor))
	lessons.POST("/from-template", reusableHandler.CreateLessonFromTemplate)
	lessons.GET("/:id", lessonHandler.Get)
	lessons.PUT("/:id/draft", lessonHandler.SaveDraft)

	reusable := authed.Group("/reusable-library", authMW.RequireTenant, authMW.RequirePermission(model.PermissionLessonAuthor))
	reusable.GET("/curated-templates", reusableHandler.ListCuratedTemplates)
	reusable.GET("", reusableHandler.List)
	reusable.POST("", reusableHandler.Create)
	reusable.GET("/:id", reusableHandler.Get)
	reusable.PATCH("/:id", reusableHandler.Update)
	reusable.DELETE("/:id", reusableHandler.Delete)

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

	recA := doJSON(http.MethodPost, "/api/v1/tenants", "admin-a", map[string]string{"name": "Lib School A", "slug": "rl-school-a"})
	if recA.Code != http.StatusCreated {
		t.Fatalf("create tenant A: %d %s", recA.Code, recA.Body.String())
	}
	var respA struct{ Membership model.Membership }
	_ = json.Unmarshal(recA.Body.Bytes(), &respA)

	recB := doJSON(http.MethodPost, "/api/v1/tenants", "admin-b", map[string]string{"name": "Lib School B", "slug": "rl-school-b"})
	if recB.Code != http.StatusCreated {
		t.Fatalf("create tenant B: %d %s", recB.Code, recB.Body.String())
	}

	for _, member := range []struct {
		sess  string
		email string
		role  string
	}{
		{"teacher-a", "rl-teacher-a@example.com", "teacher"},
		{"teacher-2", "rl-teacher-2@example.com", "teacher"},
		{"learner-a", "rl-learner-a@example.com", "learner"},
	} {
		_ = doJSON(http.MethodGet, "/api/v1/me", member.sess, nil)
		var uid uuid.UUID
		if err := migratorConn.QueryRow(ctx, "SELECT id FROM users WHERE email = $1", member.email).Scan(&uid); err != nil {
			t.Fatalf("find user %s: %v", member.email, err)
		}
		_, _ = migratorConn.Exec(ctx, "INSERT INTO tenant_memberships (tenant_id, user_id, role) VALUES ($1, $2, $3)", respA.Membership.TenantID, uid, member.role)
		_, _ = migratorConn.Exec(ctx, "INSERT INTO user_active_tenants (user_id, active_tenant_id) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET active_tenant_id = EXCLUDED.active_tenant_id", uid, respA.Membership.TenantID)
	}

	var mathLesson model.LessonDocument

	t.Run("list 5 curated starter templates and instantiate guided-math-workshop", func(t *testing.T) {
		rec := doJSON(http.MethodGet, "/api/v1/reusable-library/curated-templates", "teacher-a", nil)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 curated templates, got %d %s", rec.Code, rec.Body.String())
		}
		var listResp struct {
			Templates []model.CuratedStarterTemplate `json:"templates"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &listResp)
		if len(listResp.Templates) != 5 {
			t.Fatalf("expected 5 curated templates, got %d", len(listResp.Templates))
		}

		createRec := doJSON(http.MethodPost, "/api/v1/lessons/from-template", "teacher-a", map[string]any{
			"curated_slug": "guided-math-workshop",
			"title":        "Grade 7 Linear Algebra Lab",
		})
		if createRec.Code != http.StatusCreated {
			t.Fatalf("expected 201 from curated template, got %d %s", createRec.Code, createRec.Body.String())
		}
		_ = json.Unmarshal(createRec.Body.Bytes(), &mathLesson)
		if mathLesson.Lesson.Title != "Grade 7 Linear Algebra Lab" || len(mathLesson.Sections) != 4 || len(mathLesson.Blocks) < 4 {
			t.Fatalf("unexpected instantiated template lesson: title=%q sections=%d blocks=%d",
				mathLesson.Lesson.Title, len(mathLesson.Sections), len(mathLesson.Blocks))
		}
	})

	var personalBlockID, workspaceTemplateID uuid.UUID

	t.Run("save personal block and workspace lesson template with RBAC & deep-copy isolation", func(t *testing.T) {
		// Save a personal KaTeX block
		blkRec := doJSON(http.MethodPost, "/api/v1/reusable-library", "teacher-a", map[string]any{
			"item_type":   "block",
			"scope":       "personal",
			"title":       "Quadratic Formula Card",
			"description": "Standard form discriminant formula",
			"subject":     "Mathematics",
			"grade_band":  "Grades 9-12",
			"tags":        []string{"Algebra", "Formula"},
			"payload": map[string]any{
				"block_type":     "math_equation",
				"schema_version": 1,
				"payload":        map[string]any{"latex": "ax^2 + bx + c = 0", "display_mode": "block"},
			},
		})
		if blkRec.Code != http.StatusCreated {
			t.Fatalf("expected 201 personal block, got %d %s", blkRec.Code, blkRec.Body.String())
		}
		var createdBlk model.ReusableLibraryListItem
		_ = json.Unmarshal(blkRec.Body.Bytes(), &createdBlk)
		personalBlockID = createdBlk.Item.ID

		// Save a workspace-shared lesson template from mathLesson
		tplRec := doJSON(http.MethodPost, "/api/v1/reusable-library", "teacher-a", map[string]any{
			"item_type":   "lesson_template",
			"scope":       "workspace",
			"title":       "Department Math Blueprint",
			"description": "Shared department math workshop",
			"subject":     "Mathematics",
			"grade_band":  "Grades 6-8",
			"payload": model.LessonSnapshot{
				Title:             "Department Math Blueprint",
				Subject:           "Mathematics",
				GradeBand:         "Grades 6-8",
				DensityMode:       model.DensityMiddle,
				InstructionalMeta: mathLesson.Lesson.InstructionalMeta,
				Sections:          mathLesson.Sections,
				Blocks:            mathLesson.Blocks,
			},
		})
		if tplRec.Code != http.StatusCreated {
			t.Fatalf("expected 201 workspace template, got %d %s", tplRec.Code, tplRec.Body.String())
		}
		var createdTpl model.ReusableLibraryListItem
		_ = json.Unmarshal(tplRec.Body.Bytes(), &createdTpl)
		workspaceTemplateID = createdTpl.Item.ID

		// Peer teacher-2 cannot see teacher-a's personal item, CAN see workspace template
		if r := doJSON(http.MethodGet, "/api/v1/reusable-library/"+personalBlockID.String(), "teacher-2", nil); r.Code != http.StatusNotFound {
			t.Fatalf("expected 404 for peer reading personal library item, got %d", r.Code)
		}
		listT2 := doJSON(http.MethodGet, "/api/v1/reusable-library", "teacher-2", nil)
		var t2Items struct {
			Items []model.ReusableLibraryListItem `json:"items"`
		}
		_ = json.Unmarshal(listT2.Body.Bytes(), &t2Items)
		if len(t2Items.Items) != 1 || t2Items.Items[0].Item.ID != workspaceTemplateID || t2Items.Items[0].CanManage {
			t.Fatalf("expected teacher-2 to see only workspace template with can_manage=false, got %+v", t2Items.Items)
		}

		// Peer teacher-2 instantiates workspace template -> deep copy with fresh IDs!
		instRec := doJSON(http.MethodPost, "/api/v1/lessons/from-template", "teacher-2", map[string]any{
			"reusable_item_id": workspaceTemplateID,
			"title":            "Teacher 2 Custom Copy",
		})
		if instRec.Code != http.StatusCreated {
			t.Fatalf("expected 201 instantiating workspace template, got %d %s", instRec.Code, instRec.Body.String())
		}
		var copiedDoc model.LessonDocument
		_ = json.Unmarshal(instRec.Body.Bytes(), &copiedDoc)
		if copiedDoc.Sections[0].ID == mathLesson.Sections[0].ID {
			t.Fatal("expected deep-copied sections with fresh UUIDs")
		}

		// Peer teacher-2 cannot mutate or delete teacher-a's workspace template (403)
		if r := doJSON(http.MethodPatch, "/api/v1/reusable-library/"+workspaceTemplateID.String(), "teacher-2", map[string]any{"title": "Hijacked"}); r.Code != http.StatusForbidden {
			t.Fatalf("expected 403 peer teacher updating workspace item, got %d", r.Code)
		}
		if r := doJSON(http.MethodDelete, "/api/v1/reusable-library/"+workspaceTemplateID.String(), "teacher-2", nil); r.Code != http.StatusForbidden {
			t.Fatalf("expected 403 peer teacher deleting workspace item, got %d", r.Code)
		}

		// Org admin CAN manage workspace template
		if r := doJSON(http.MethodPatch, "/api/v1/reusable-library/"+workspaceTemplateID.String(), "admin-a", map[string]any{"title": "Official Math Blueprint"}); r.Code != http.StatusOK {
			t.Fatalf("expected 200 org_admin updating workspace item, got %d %s", r.Code, r.Body.String())
		}
	})

	t.Run("learner 403 and cross-tenant FORCE RLS isolation on reusable library", func(t *testing.T) {
		if r := doJSON(http.MethodGet, "/api/v1/reusable-library", "learner-a", nil); r.Code != http.StatusForbidden {
			t.Fatalf("expected learner 403 on reusable library, got %d", r.Code)
		}
		if r := doJSON(http.MethodPost, "/api/v1/lessons/from-template", "learner-a", map[string]any{"curated_slug": "blank-studio"}); r.Code != http.StatusForbidden {
			t.Fatalf("expected learner 403 on from-template, got %d", r.Code)
		}

		// Tenant B admin is completely isolated via FORCE RLS
		if r := doJSON(http.MethodGet, "/api/v1/reusable-library/"+workspaceTemplateID.String(), "admin-b", nil); r.Code != http.StatusNotFound {
			t.Fatalf("expected Tenant B 404 on Tenant A workspace template, got %d", r.Code)
		}
		if r := doJSON(http.MethodPost, "/api/v1/lessons/from-template", "admin-b", map[string]any{"reusable_item_id": workspaceTemplateID}); r.Code != http.StatusNotFound {
			t.Fatalf("expected Tenant B 404 instantiating Tenant A workspace template, got %d", r.Code)
		}
	})
}
