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

func TestLessonStudioCoreRLSRBACConcurrencyAndAttachments(t *testing.T) {
	migrationDSN := os.Getenv("TUTORGRID_TEST_DATABASE_MIGRATION_URL")
	appDSN := os.Getenv("TUTORGRID_TEST_DATABASE_URL")
	if migrationDSN == "" || appDSN == "" {
		t.Skip("set TUTORGRID_TEST_DATABASE_MIGRATION_URL and TUTORGRID_TEST_DATABASE_URL to run lesson studio integration tests")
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

	if _, err := migratorConn.Exec(ctx, "TRUNCATE lesson_versions, lesson_blocks, lesson_sections, lessons, resources, invitation_email_outbox, tenant_invitations, user_active_tenants, tenant_memberships, users, tenants CASCADE"); err != nil {
		t.Fatalf("truncate fixtures: %v", err)
	}

	appPool, err := pgxpool.New(ctx, appDSN)
	if err != nil {
		t.Fatalf("open app pool: %v", err)
	}
	defer appPool.Close()

	tenancyRepo := repository.NewTenancyRepository(appPool)
	tenancySvc := service.NewTenancyService(tenancyRepo, nil, "http://localhost:5173", &testLog)

	memStore := newMemoryObjectStore()
	resourceRepo := repository.NewResourceRepository(appPool)
	resourceSvc := service.NewResourceService(resourceRepo, memStore, nil, &testLog)

	lessonRepo := repository.NewLessonRepository(appPool)
	lessonSvc := service.NewLessonService(lessonRepo, resourceRepo, &testLog)

	validator := &stubSessionValidator{
		sessions: map[string]*limen.ValidatedSession{
			"admin-a":   {User: &limen.User{ID: "ls-admin-a", Email: "ls-admin-a@example.com"}},
			"teacher-a": {User: &limen.User{ID: "ls-teacher-a", Email: "ls-teacher-a@example.com"}},
			"teacher-2": {User: &limen.User{ID: "ls-teacher-2", Email: "ls-teacher-2@example.com"}},
			"learner-a": {User: &limen.User{ID: "ls-learner-a", Email: "ls-learner-a@example.com"}},
			"admin-b":   {User: &limen.User{ID: "ls-admin-b", Email: "ls-admin-b@example.com"}},
		},
	}

	srv := &server.Server{Logger: &testLog}
	authMW := middleware.NewAuthMiddleware(srv, validator, tenancySvc)
	tenancyHandler := handler.NewTenancyHandler(srv, tenancySvc, nil)
	resourceHandler := handler.NewResourceHandler(srv, resourceSvc)
	lessonHandler := handler.NewLessonHandler(srv, lessonSvc)

	e := echo.New()
	e.HTTPErrorHandler = middleware.NewGlobalMiddlewares(srv).GlobalErrorHandler
	v1 := e.Group("/api/v1")
	authed := v1.Group("", authMW.RequireAuth)
	authed.POST("/tenants", tenancyHandler.CreateTenant)
	authed.GET("/me", tenancyHandler.Me)

	resGroup := authed.Group("/resources", authMW.RequireTenant)
	resGroup.POST("/upload-url", resourceHandler.RequestUploadURL, authMW.RequirePermission(model.PermissionResourceWrite))
	resGroup.POST("/:id/complete", resourceHandler.CompleteUpload, authMW.RequirePermission(model.PermissionResourceWrite))
	resGroup.DELETE("/:id", resourceHandler.Delete, authMW.RequirePermission(model.PermissionResourceWrite))

	lessonGroup := authed.Group("/lessons", authMW.RequireTenant, authMW.RequirePermission(model.PermissionLessonAuthor))
	lessonGroup.GET("", lessonHandler.List)
	lessonGroup.POST("", lessonHandler.Create)
	lessonGroup.GET("/:id", lessonHandler.Get)
	lessonGroup.PUT("/:id/draft", lessonHandler.SaveDraft)
	lessonGroup.POST("/:id/publish", lessonHandler.Publish)
	lessonGroup.GET("/:id/versions", lessonHandler.ListVersions)
	lessonGroup.GET("/:id/versions/:versionNumber", lessonHandler.GetVersion)
	lessonGroup.POST("/:id/versions/:versionNumber/restore", lessonHandler.RestoreVersion)
	lessonGroup.POST("/:id/duplicate", lessonHandler.Duplicate)
	lessonGroup.POST("/:id/archive", lessonHandler.Archive)
	lessonGroup.POST("/:id/unarchive", lessonHandler.Unarchive)
	lessonGroup.DELETE("/:id", lessonHandler.Delete)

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

	// Setup Tenant A and Tenant B
	recA := doJSON(http.MethodPost, "/api/v1/tenants", "admin-a", map[string]string{"name": "Lesson School A", "slug": "ls-school-a"})
	if recA.Code != http.StatusCreated {
		t.Fatalf("create tenant A: %d %s", recA.Code, recA.Body.String())
	}
	var respA struct{ Membership model.Membership }
	_ = json.Unmarshal(recA.Body.Bytes(), &respA)

	recB := doJSON(http.MethodPost, "/api/v1/tenants", "admin-b", map[string]string{"name": "Lesson School B", "slug": "ls-school-b"})
	if recB.Code != http.StatusCreated {
		t.Fatalf("create tenant B: %d %s", recB.Code, recB.Body.String())
	}

	for _, member := range []struct {
		sess  string
		email string
		role  string
	}{
		{"teacher-a", "ls-teacher-a@example.com", "teacher"},
		{"teacher-2", "ls-teacher-2@example.com", "teacher"},
		{"learner-a", "ls-learner-a@example.com", "learner"},
	} {
		_ = doJSON(http.MethodGet, "/api/v1/me", member.sess, nil)
		var uid uuid.UUID
		if err := migratorConn.QueryRow(ctx, "SELECT id FROM users WHERE email = $1", member.email).Scan(&uid); err != nil {
			t.Fatalf("find user %s: %v", member.email, err)
		}
		if _, err := migratorConn.Exec(ctx, "INSERT INTO tenant_memberships (tenant_id, user_id, role) VALUES ($1, $2, $3)", respA.Membership.TenantID, uid, member.role); err != nil {
			t.Fatalf("insert membership %s: %v", member.email, err)
		}
		if _, err := migratorConn.Exec(ctx, "INSERT INTO user_active_tenants (user_id, active_tenant_id) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET active_tenant_id = EXCLUDED.active_tenant_id", uid, respA.Membership.TenantID); err != nil {
			t.Fatalf("set active tenant %s: %v", member.email, err)
		}
	}

	// Upload a real ready resource in Tenant A and one in Tenant B to test attachment hydration & tenant boundary
	uploadReadyPDF := func(sess, name string) uuid.UUID {
		t.Helper()
		pdfBytes := []byte("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n")
		upRec := doJSON(http.MethodPost, "/api/v1/resources/upload-url", sess, map[string]any{
			"filename":     name,
			"content_type": "application/pdf",
			"size_bytes":   len(pdfBytes),
		})
		if upRec.Code != http.StatusCreated {
			t.Fatalf("request upload url: %d %s", upRec.Code, upRec.Body.String())
		}
		var upResp struct {
			Resource model.Resource `json:"resource"`
		}
		_ = json.Unmarshal(upRec.Body.Bytes(), &upResp)
		var objKey string
		if err := migratorConn.QueryRow(ctx, "SELECT object_key FROM resources WHERE id = $1", upResp.Resource.ID).Scan(&objKey); err != nil {
			t.Fatalf("lookup object_key: %v", err)
		}
		memStore.putDirect(objKey, "application/pdf", pdfBytes)
		compRec := doJSON(http.MethodPost, "/api/v1/resources/"+upResp.Resource.ID.String()+"/complete", sess, nil)
		if compRec.Code != http.StatusOK {
			t.Fatalf("complete upload: %d %s", compRec.Code, compRec.Body.String())
		}
		return upResp.Resource.ID
	}

	resourceA := uploadReadyPDF("teacher-a", "fractions-guide.pdf")
	resourceB := uploadReadyPDF("admin-b", "tenant-b-secret.pdf")

	var createdDoc model.LessonDocument

	t.Run("create lesson with instructional metadata and default outline", func(t *testing.T) {
		dur := 50
		rec := doJSON(http.MethodPost, "/api/v1/lessons", "teacher-a", map[string]any{
			"title":                      "Fractions & Equivalent Ratios",
			"description":                "Hands-on introduction to visual fractions.",
			"subject":                    "Mathematics",
			"grade_band":                 "Grades 3-5",
			"age_range":                  "9-11",
			"topic":                      "Fractions",
			"subtopics":                  []string{"Equivalent Fractions", "Number Lines"},
			"estimated_duration_minutes": dur,
			"density_mode":               "primary",
			"instructional_meta": map[string]any{
				"learning_objectives":  []string{"Identify equivalent fractions using models"},
				"expected_outcomes":    []string{"Students generate 3 equivalent fractions"},
				"prerequisites":        []string{"Basic division"},
				"teaching_methodology": "Concrete-Pictorial-Abstract",
				"assessment_criteria":  []string{"Accuracy on exit ticket"},
				"teacher_prep_notes":   "Print fraction strips before class.",
				"curriculum_mappings": []map[string]string{
					{"framework": "CCSS", "code": "4.NF.A.1", "label": "Explain fraction equivalence"},
				},
			},
		})
		if rec.Code != http.StatusCreated {
			t.Fatalf("expected 201 create lesson, got %d %s", rec.Code, rec.Body.String())
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &createdDoc); err != nil {
			t.Fatalf("unmarshal created doc: %v", err)
		}
		if createdDoc.Lesson.DraftRevision != 1 || len(createdDoc.Sections) != 1 || len(createdDoc.Blocks) != 1 || !createdDoc.CanEdit {
			t.Fatalf("unexpected initial lesson doc: rev=%d sections=%d blocks=%d canEdit=%v",
				createdDoc.Lesson.DraftRevision, len(createdDoc.Sections), len(createdDoc.Blocks), createdDoc.CanEdit)
		}
	})

	t.Run("save 2-level outline with Tiptap rich text and server-hydrated B2 attachment", func(t *testing.T) {
		rootID := createdDoc.Sections[0].ID
		subID := uuid.New()
		richBlockID := createdDoc.Blocks[0].ID
		attBlockID := uuid.New()

		stageExplain := model.StageExplanation
		mins := 15
		saveRec := doJSON(http.MethodPut, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/draft", "teacher-a", map[string]any{
			"expected_draft_revision": createdDoc.Lesson.DraftRevision,
			"title":                   createdDoc.Lesson.Title,
			"description":             createdDoc.Lesson.Description,
			"subject":                 createdDoc.Lesson.Subject,
			"grade_band":              createdDoc.Lesson.GradeBand,
			"age_range":               createdDoc.Lesson.AgeRange,
			"topic":                   createdDoc.Lesson.Topic,
			"subtopics":               createdDoc.Lesson.Subtopics,
			"density_mode":            "primary",
			"instructional_meta":      createdDoc.Lesson.InstructionalMeta,
			"sections": []map[string]any{
				{"id": rootID, "title": "Introduction", "stage_tag": "introduction", "estimated_minutes": 10, "position": 0},
				{"id": subID, "parent_section_id": rootID, "title": "Visual Strip Activity", "stage_tag": string(stageExplain), "estimated_minutes": mins, "position": 0},
			},
			"blocks": []map[string]any{
				{
					"id":         richBlockID,
					"section_id": rootID,
					"block_type": "rich_text",
					"position":   0,
					"payload": map[string]any{
						"type": "doc",
						"content": []map[string]any{
							{"type": "heading", "attrs": map[string]any{"level": 2}, "content": []map[string]any{{"type": "text", "text": "Warm-Up"}}},
							{"type": "paragraph", "content": []map[string]any{{"type": "text", "text": "Compare 1/2 and 2/4."}}},
						},
					},
				},
				{
					"id":         attBlockID,
					"section_id": subID,
					"block_type": "resource_attachment",
					"position":   0,
					"payload": map[string]any{
						"resource_id":      resourceA,
						"caption":          "Reference guide for fraction strips",
						"presentation_cue": "Distribute after warm-up",
						// Spoofed filename must be overwritten server-side from public.resources
						"filename": "spoofed.exe",
					},
				},
			},
		})
		if saveRec.Code != http.StatusOK {
			t.Fatalf("expected 200 save draft, got %d %s", saveRec.Code, saveRec.Body.String())
		}
		if err := json.Unmarshal(saveRec.Body.Bytes(), &createdDoc); err != nil {
			t.Fatalf("unmarshal saved doc: %v", err)
		}
		if createdDoc.Lesson.DraftRevision != 2 {
			t.Fatalf("expected draft_revision=2, got %d", createdDoc.Lesson.DraftRevision)
		}
		ref, ok := createdDoc.ResourceAvailability[resourceA.String()]
		if !ok || !ref.Available || ref.Filename != "fractions-guide.pdf" {
			t.Fatalf("expected server-hydrated available attachment, got: %+v", ref)
		}
		// Verify block payload itself was overwritten with canonical filename
		var attPayload model.ResourceAttachmentPayload
		for _, blk := range createdDoc.Blocks {
			if blk.ID == attBlockID {
				_ = json.Unmarshal(blk.Payload, &attPayload)
			}
		}
		if attPayload.Filename != "fractions-guide.pdf" {
			t.Fatalf("expected server-hydrated filename fractions-guide.pdf, got %q", attPayload.Filename)
		}
	})

	t.Run("optimistic concurrency 409, XSS rejection, 3-level nesting rejection & cross-tenant attachment rejection", func(t *testing.T) {
		// Stale draft_revision = 1 must return 409 Conflict
		staleRec := doJSON(http.MethodPut, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/draft", "teacher-a", map[string]any{
			"expected_draft_revision": 1,
			"title":                   "Stale Write",
			"density_mode":            "primary",
			"sections":                createdDoc.Sections,
			"blocks":                  createdDoc.Blocks,
		})
		if staleRec.Code != http.StatusConflict {
			t.Fatalf("expected 409 Conflict for stale revision, got %d %s", staleRec.Code, staleRec.Body.String())
		}

		// XSS javascript: link inside Tiptap JSON must return 400
		xssRec := doJSON(http.MethodPut, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/draft", "teacher-a", map[string]any{
			"expected_draft_revision": createdDoc.Lesson.DraftRevision,
			"title":                   createdDoc.Lesson.Title,
			"density_mode":            "primary",
			"sections":                []map[string]any{{"id": createdDoc.Sections[0].ID, "title": "Intro", "position": 0}},
			"blocks": []map[string]any{{
				"id":         uuid.New(),
				"section_id": createdDoc.Sections[0].ID,
				"block_type": "rich_text",
				"position":   0,
				"payload": map[string]any{
					"type": "doc",
					"content": []map[string]any{{
						"type": "paragraph",
						"content": []map[string]any{{
							"type":  "text",
							"text":  "bad link",
							"marks": []map[string]any{{"type": "link", "attrs": map[string]any{"href": "javascript:alert(1)"}}},
						}},
					}},
				},
			}},
		})
		if xssRec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for javascript: link, got %d %s", xssRec.Code, xssRec.Body.String())
		}

		// Cross-tenant resource_id (resourceB belongs to Tenant B) must return 400
		crossAttRec := doJSON(http.MethodPut, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/draft", "teacher-a", map[string]any{
			"expected_draft_revision": createdDoc.Lesson.DraftRevision,
			"title":                   createdDoc.Lesson.Title,
			"density_mode":            "primary",
			"sections":                []map[string]any{{"id": createdDoc.Sections[0].ID, "title": "Intro", "position": 0}},
			"blocks": []map[string]any{{
				"id":         uuid.New(),
				"section_id": createdDoc.Sections[0].ID,
				"block_type": "resource_attachment",
				"position":   0,
				"payload":    map[string]any{"resource_id": resourceB},
			}},
		})
		if crossAttRec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 when attaching another tenant's resource, got %d %s", crossAttRec.Code, crossAttRec.Body.String())
		}

		// Direct SQL check: DB trigger itself rejects 3-level nesting
		var subSectionID uuid.UUID
		for _, s := range createdDoc.Sections {
			if s.ParentSectionID != nil {
				subSectionID = s.ID
			}
		}
		if _, err := migratorConn.Exec(ctx, `
			INSERT INTO public.lesson_sections (tenant_id, lesson_id, parent_section_id, title, position)
			VALUES ($1, $2, $3, 'Level 3 Forbidden', 0)
		`, respA.Membership.TenantID, createdDoc.Lesson.ID, subSectionID); err == nil {
			t.Fatal("expected PostgreSQL trigger to reject 3-level section nesting")
		}
	})

	t.Run("deleting attached Resource Library file degrades gracefully to available=false", func(t *testing.T) {
		delRes := doJSON(http.MethodDelete, "/api/v1/resources/"+resourceA.String(), "teacher-a", nil)
		if delRes.Code != http.StatusOK {
			t.Fatalf("delete attached resource: %d %s", delRes.Code, delRes.Body.String())
		}
		getRec := doJSON(http.MethodGet, "/api/v1/lessons/"+createdDoc.Lesson.ID.String(), "teacher-a", nil)
		if getRec.Code != http.StatusOK {
			t.Fatalf("get lesson after resource delete: %d %s", getRec.Code, getRec.Body.String())
		}
		var doc model.LessonDocument
		_ = json.Unmarshal(getRec.Body.Bytes(), &doc)
		ref, ok := doc.ResourceAvailability[resourceA.String()]
		if !ok || ref.Available || ref.Filename != "fractions-guide.pdf" {
			t.Fatalf("expected available=false with snapshot filename fractions-guide.pdf, got: %+v", ref)
		}
	})

	t.Run("RBAC matrix and cross-tenant FORCE RLS isolation", func(t *testing.T) {
		// Learner receives 403 on all Lesson Studio endpoints
		for _, tc := range []struct {
			method string
			path   string
		}{
			{http.MethodGet, "/api/v1/lessons"},
			{http.MethodPost, "/api/v1/lessons"},
			{http.MethodGet, "/api/v1/lessons/" + createdDoc.Lesson.ID.String()},
			{http.MethodDelete, "/api/v1/lessons/" + createdDoc.Lesson.ID.String()},
		} {
			rec := doJSON(tc.method, tc.path, "learner-a", map[string]any{"title": "Forbidden"})
			if rec.Code != http.StatusForbidden {
				t.Fatalf("expected learner 403 on %s %s, got %d", tc.method, tc.path, rec.Code)
			}
		}

		// Peer teacher-2 cannot see or duplicate teacher-a's unpublished private draft
		listT2 := doJSON(http.MethodGet, "/api/v1/lessons", "teacher-2", nil)
		if listT2.Code != http.StatusOK {
			t.Fatalf("teacher-2 list: %d", listT2.Code)
		}
		var listT2Resp struct {
			Lessons []model.LessonListItem `json:"lessons"`
		}
		_ = json.Unmarshal(listT2.Body.Bytes(), &listT2Resp)
		if len(listT2Resp.Lessons) != 0 {
			t.Fatalf("expected peer teacher-2 to see 0 unpublished peer drafts, got %d", len(listT2Resp.Lessons))
		}
		if rec := doJSON(http.MethodGet, "/api/v1/lessons/"+createdDoc.Lesson.ID.String(), "teacher-2", nil); rec.Code != http.StatusNotFound {
			t.Fatalf("expected 404 for peer teacher reading private draft, got %d", rec.Code)
		}
		if rec := doJSON(http.MethodPost, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/archive", "teacher-2", nil); rec.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for peer teacher archiving author's lesson, got %d", rec.Code)
		}

		// Tenant B admin is completely isolated via FORCE RLS
		if rec := doJSON(http.MethodGet, "/api/v1/lessons/"+createdDoc.Lesson.ID.String(), "admin-b", nil); rec.Code != http.StatusNotFound {
			t.Fatalf("expected 404 cross-tenant get under RLS, got %d", rec.Code)
		}
		listB := doJSON(http.MethodGet, "/api/v1/lessons", "admin-b", nil)
		var listBResp struct {
			Lessons []model.LessonListItem `json:"lessons"`
		}
		_ = json.Unmarshal(listB.Body.Bytes(), &listBResp)
		if len(listBResp.Lessons) != 0 {
			t.Fatalf("expected Tenant B to see 0 Tenant A lessons, got %d", len(listBResp.Lessons))
		}

		// Org admin in Tenant A can view, duplicate (deep-copy with new IDs), archive, unarchive, and delete draft
		dupRec := doJSON(http.MethodPost, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/duplicate", "admin-a", nil)
		if dupRec.Code != http.StatusCreated {
			t.Fatalf("expected org_admin duplicate 201, got %d %s", dupRec.Code, dupRec.Body.String())
		}
		var dupDoc model.LessonDocument
		_ = json.Unmarshal(dupRec.Body.Bytes(), &dupDoc)
		if dupDoc.Lesson.ID == createdDoc.Lesson.ID || len(dupDoc.Sections) != len(createdDoc.Sections) || dupDoc.Sections[0].ID == createdDoc.Sections[0].ID {
			t.Fatalf("expected deep-copied lesson with fresh IDs")
		}

		archRec := doJSON(http.MethodPost, "/api/v1/lessons/"+dupDoc.Lesson.ID.String()+"/archive", "admin-a", nil)
		if archRec.Code != http.StatusOK {
			t.Fatalf("expected archive 200, got %d %s", archRec.Code, archRec.Body.String())
		}
		unarchRec := doJSON(http.MethodPost, "/api/v1/lessons/"+dupDoc.Lesson.ID.String()+"/unarchive", "admin-a", nil)
		if unarchRec.Code != http.StatusOK {
			t.Fatalf("expected unarchive 200, got %d %s", unarchRec.Code, unarchRec.Body.String())
		}
		delDup := doJSON(http.MethodDelete, "/api/v1/lessons/"+dupDoc.Lesson.ID.String(), "admin-a", nil)
		if delDup.Code != http.StatusOK {
			t.Fatalf("expected delete unpublished lesson 200, got %d %s", delDup.Code, delDup.Body.String())
		}
	})

	t.Run("Slice 4b STEM/pedagogical blocks, immutable publishing, peer snapshot isolation & restore", func(t *testing.T) {
		rootID := createdDoc.Sections[0].ID
		mathBlockID := uuid.New()
		codeBlockID := uuid.New()
		tableBlockID := uuid.New()
		workedBlockID := uuid.New()
		noteBlockID := uuid.New()

		// Save draft with all 5 new Slice 4b block types alongside the existing deleted-resource attachment
		saveSTEM := doJSON(http.MethodPut, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/draft", "teacher-a", map[string]any{
			"expected_draft_revision": createdDoc.Lesson.DraftRevision,
			"title":                   "Quadratic & STEM Foundations v1",
			"description":             "Published baseline",
			"subject":                 "Mathematics",
			"grade_band":              "Grades 9-12",
			"density_mode":            "high_school",
			"instructional_meta":      createdDoc.Lesson.InstructionalMeta,
			"sections":                createdDoc.Sections,
			"blocks": append(createdDoc.Blocks,
				model.LessonBlock{
					ID:        mathBlockID,
					SectionID: rootID,
					BlockType: model.BlockTypeMathEquation,
					Position:  1,
					Payload:   json.RawMessage(`{"latex":"\\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}","display_mode":"block","caption":"Quadratic Formula"}`),
				},
				model.LessonBlock{
					ID:        codeBlockID,
					SectionID: rootID,
					BlockType: model.BlockTypeCodeSnippet,
					Position:  2,
					Payload:   json.RawMessage(`{"language":"python","code":"def disc(a, b, c):\n    return b*b - 4*a*c","filename":"disc.py","show_line_numbers":true}`),
				},
				model.LessonBlock{
					ID:        tableBlockID,
					SectionID: rootID,
					BlockType: model.BlockTypeTable,
					Position:  3,
					Payload:   json.RawMessage(`{"headers":["Discriminant","Roots"],"rows":[["> 0","Two real"],["= 0","One repeated"]],"caption":"Root classification"}`),
				},
				model.LessonBlock{
					ID:        workedBlockID,
					SectionID: rootID,
					BlockType: model.BlockTypeWorkedExample,
					Position:  4,
					Payload:   json.RawMessage(`{"prompt":"Solve x^2 - 5x + 6 = 0","steps":[{"label":"Factor","explanation":"Find two numbers summing to -5 and multiplying to 6","latex":"(x-2)(x-3)=0"}],"final_answer":"x = 2 or x = 3"}`),
				},
				model.LessonBlock{
					ID:        noteBlockID,
					SectionID: rootID,
					BlockType: model.BlockTypeTeacherNote,
					Position:  5,
					Payload:   json.RawMessage(`{"note_type":"answer_key","body":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Remind learners to check signs."}]}]}}`),
				},
			),
		})
		if saveSTEM.Code != http.StatusOK {
			t.Fatalf("expected 200 save STEM blocks, got %d %s", saveSTEM.Code, saveSTEM.Body.String())
		}
		_ = json.Unmarshal(saveSTEM.Body.Bytes(), &createdDoc)

		// Publish v1
		pub1 := doJSON(http.MethodPost, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/publish", "teacher-a", map[string]any{
			"expected_draft_revision": createdDoc.Lesson.DraftRevision,
			"change_summary":          "Initial STEM release",
		})
		if pub1.Code != http.StatusCreated {
			t.Fatalf("expected 201 publish v1, got %d %s", pub1.Code, pub1.Body.String())
		}
		var pub1Resp struct {
			Lesson  model.Lesson               `json:"lesson"`
			Version model.LessonVersionSummary `json:"version"`
		}
		_ = json.Unmarshal(pub1.Body.Bytes(), &pub1Resp)
		if pub1Resp.Version.VersionNumber != 1 || pub1Resp.Lesson.Status != model.LessonStatusPublished || pub1Resp.Lesson.LatestPublishedVersionNumber != 1 {
			t.Fatalf("unexpected publish v1 response: %+v", pub1Resp)
		}
		createdDoc.Lesson = pub1Resp.Lesson

		// Published lesson cannot be permanently deleted (409 LESSON_ALREADY_PUBLISHED)
		if delPub := doJSON(http.MethodDelete, "/api/v1/lessons/"+createdDoc.Lesson.ID.String(), "teacher-a", nil); delPub.Code != http.StatusConflict {
			t.Fatalf("expected 409 deleting published lesson, got %d %s", delPub.Code, delPub.Body.String())
		}

		// Defense-in-depth immutability checks: DB trigger blocks UPDATE & DELETE even as migrator,
		// and tutorgrid_app has zero UPDATE/DELETE table privileges on lesson_versions.
		if _, err := migratorConn.Exec(ctx, "UPDATE public.lesson_versions SET change_summary = 'tampered' WHERE id = $1", pub1Resp.Version.ID); err == nil {
			t.Fatal("expected immutability trigger to reject UPDATE on lesson_versions")
		}
		if _, err := migratorConn.Exec(ctx, "DELETE FROM public.lesson_versions WHERE id = $1", pub1Resp.Version.ID); err == nil {
			t.Fatal("expected immutability trigger to reject DELETE on lesson_versions")
		}
		var appCanUpdate, appCanDelete bool
		_ = migratorConn.QueryRow(ctx, "SELECT has_table_privilege('tutorgrid_app', 'public.lesson_versions', 'UPDATE'), has_table_privilege('tutorgrid_app', 'public.lesson_versions', 'DELETE')").Scan(&appCanUpdate, &appCanDelete)
		if appCanUpdate || appCanDelete {
			t.Fatalf("tutorgrid_app must NOT have UPDATE/DELETE on lesson_versions (got update=%v delete=%v)", appCanUpdate, appCanDelete)
		}

		// Author edits draft AFTER publishing v1 (secret unpublished changes)
		editAfterPub := doJSON(http.MethodPut, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/draft", "teacher-a", map[string]any{
			"expected_draft_revision": createdDoc.Lesson.DraftRevision,
			"title":                   "UNPUBLISHED SECRET DRAFT EDIT",
			"description":             "Draft WIP",
			"subject":                 "Mathematics",
			"grade_band":              "Grades 9-12",
			"density_mode":            "high_school",
			"instructional_meta":      createdDoc.Lesson.InstructionalMeta,
			"sections":                createdDoc.Sections,
			"blocks":                  createdDoc.Blocks,
		})
		if editAfterPub.Code != http.StatusOK {
			t.Fatalf("expected 200 draft edit after v1, got %d %s", editAfterPub.Code, editAfterPub.Body.String())
		}
		_ = json.Unmarshal(editAfterPub.Body.Bytes(), &createdDoc)

		// Peer teacher-2 viewing and duplicating sees ONLY immutable v1, NEVER unpublished draft edit!
		peerGet := doJSON(http.MethodGet, "/api/v1/lessons/"+createdDoc.Lesson.ID.String(), "teacher-2", nil)
		if peerGet.Code != http.StatusOK {
			t.Fatalf("expected peer teacher 200 on published lesson, got %d %s", peerGet.Code, peerGet.Body.String())
		}
		var peerDoc model.LessonDocument
		_ = json.Unmarshal(peerGet.Body.Bytes(), &peerDoc)
		if peerDoc.CanEdit || peerDoc.Lesson.Title != "Quadratic & STEM Foundations v1" {
			t.Fatalf("peer teacher must read immutable v1 read-only; got canEdit=%v title=%q", peerDoc.CanEdit, peerDoc.Lesson.Title)
		}

		peerDup := doJSON(http.MethodPost, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/duplicate", "teacher-2", nil)
		if peerDup.Code != http.StatusCreated {
			t.Fatalf("expected peer teacher 201 duplicate published lesson, got %d %s", peerDup.Code, peerDup.Body.String())
		}
		var peerDupDoc model.LessonDocument
		_ = json.Unmarshal(peerDup.Body.Bytes(), &peerDupDoc)
		if peerDupDoc.Lesson.Title != "Quadratic & STEM Foundations v1 (Copy)" {
			t.Fatalf("peer duplicate leaked unpublished draft title: got %q", peerDupDoc.Lesson.Title)
		}

		// Peer teacher cannot publish or restore versions (403)
		if r := doJSON(http.MethodPost, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/publish", "teacher-2", nil); r.Code != http.StatusForbidden {
			t.Fatalf("expected peer teacher 403 on publish, got %d", r.Code)
		}
		if r := doJSON(http.MethodPost, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/versions/1/restore", "teacher-2", map[string]any{"expected_draft_revision": createdDoc.Lesson.DraftRevision}); r.Code != http.StatusForbidden {
			t.Fatalf("expected peer teacher 403 on restore, got %d", r.Code)
		}

		// Cross-tenant RLS on versions
		if r := doJSON(http.MethodGet, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/versions", "admin-b", nil); r.Code != http.StatusNotFound {
			t.Fatalf("expected Tenant B 404 on Tenant A versions, got %d", r.Code)
		}

		// Publish v2, inspect v1 (graceful deleted-resource availability=false), then Restore v1 into draft
		pub2 := doJSON(http.MethodPost, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/publish", "teacher-a", map[string]any{
			"expected_draft_revision": createdDoc.Lesson.DraftRevision,
			"change_summary":          "Second revision",
		})
		if pub2.Code != http.StatusCreated {
			t.Fatalf("expected 201 publish v2, got %d %s", pub2.Code, pub2.Body.String())
		}

		v1DetailRec := doJSON(http.MethodGet, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/versions/1", "teacher-a", nil)
		if v1DetailRec.Code != http.StatusOK {
			t.Fatalf("expected 200 get v1 detail, got %d %s", v1DetailRec.Code, v1DetailRec.Body.String())
		}
		var v1Detail model.LessonVersionDetail
		_ = json.Unmarshal(v1DetailRec.Body.Bytes(), &v1Detail)
		if v1Detail.Snapshot.Title != "Quadratic & STEM Foundations v1" || v1Detail.ResourceAvailability[resourceA.String()].Available {
			t.Fatalf("unexpected v1 snapshot or deleted-resource availability: title=%q avail=%+v", v1Detail.Snapshot.Title, v1Detail.ResourceAvailability)
		}

		restoreRec := doJSON(http.MethodPost, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/versions/1/restore", "teacher-a", map[string]any{
			"expected_draft_revision": createdDoc.Lesson.DraftRevision,
		})
		if restoreRec.Code != http.StatusOK {
			t.Fatalf("expected 200 restore v1 into draft, got %d %s", restoreRec.Code, restoreRec.Body.String())
		}
		var restoredDoc model.LessonDocument
		_ = json.Unmarshal(restoreRec.Body.Bytes(), &restoredDoc)
		if restoredDoc.Lesson.Title != "Quadratic & STEM Foundations v1" || restoredDoc.Lesson.DraftRevision != createdDoc.Lesson.DraftRevision+1 {
			t.Fatalf("expected restored title & bumped draft_revision, got title=%q rev=%d", restoredDoc.Lesson.Title, restoredDoc.Lesson.DraftRevision)
		}

		// Confirm both immutable versions (v2, v1) remain intact
		listVersRec := doJSON(http.MethodGet, "/api/v1/lessons/"+createdDoc.Lesson.ID.String()+"/versions", "teacher-a", nil)
		var listVers struct {
			Versions []model.LessonVersionSummary `json:"versions"`
		}
		_ = json.Unmarshal(listVersRec.Body.Bytes(), &listVers)
		if len(listVers.Versions) != 2 || listVers.Versions[0].VersionNumber != 2 || listVers.Versions[1].VersionNumber != 1 {
			t.Fatalf("expected 2 immutable versions [v2, v1], got %+v", listVers.Versions)
		}
	})
}
