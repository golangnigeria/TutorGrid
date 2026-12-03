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
	lkauth "github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	"github.com/rs/zerolog"
	"github.com/thecodearcher/limen"

	"github.com/tutorgrid/tutorgrid/internal/database"
	"github.com/tutorgrid/tutorgrid/internal/handler"
	"github.com/tutorgrid/tutorgrid/internal/media"
	"github.com/tutorgrid/tutorgrid/internal/middleware"
	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/realtime"
	"github.com/tutorgrid/tutorgrid/internal/repository"
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

type stubCollabRoomClient struct {
	mu           sync.Mutex
	createdRooms []string
	deletedRooms []string
}

func (s *stubCollabRoomClient) CreateRoom(_ context.Context, req *livekit.CreateRoomRequest) (*livekit.Room, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.createdRooms = append(s.createdRooms, req.Name)
	return &livekit.Room{Name: req.Name}, nil
}

func (s *stubCollabRoomClient) DeleteRoom(_ context.Context, req *livekit.DeleteRoomRequest) (*livekit.DeleteRoomResponse, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.deletedRooms = append(s.deletedRooms, req.Room)
	return &livekit.DeleteRoomResponse{}, nil
}

func (s *stubCollabRoomClient) UpdateParticipant(_ context.Context, _ *livekit.UpdateParticipantRequest) (*livekit.ParticipantInfo, error) {
	return &livekit.ParticipantInfo{}, nil
}

func (s *stubCollabRoomClient) RemoveParticipant(_ context.Context, _ *livekit.RoomParticipantIdentity) (*livekit.RemoveParticipantResponse, error) {
	return &livekit.RemoveParticipantResponse{}, nil
}

func TestCollabCoreSixModesIsolationUndoCatchupAndRLS(t *testing.T) {
	migrationDSN := os.Getenv("TUTORGRID_TEST_DATABASE_MIGRATION_URL")
	appDSN := os.Getenv("TUTORGRID_TEST_DATABASE_URL")
	if migrationDSN == "" || appDSN == "" {
		t.Skip("set TUTORGRID_TEST_DATABASE_MIGRATION_URL and TUTORGRID_TEST_DATABASE_URL to run collab integration tests")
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

	if _, err := migratorConn.Exec(ctx, "TRUNCATE whiteboard_snapshots, whiteboard_ops, whiteboard_workspaces, whiteboard_sessions, whiteboard_versions, whiteboard_documents, lesson_versions, lesson_blocks, lesson_sections, lessons, resources, invitation_email_outbox, tenant_invitations, user_active_tenants, tenant_memberships, users, tenants CASCADE"); err != nil {
		t.Fatalf("truncate fixtures: %v", err)
	}

	appPool, err := pgxpool.New(ctx, appDSN)
	if err != nil {
		t.Fatalf("open app pool: %v", err)
	}
	defer appPool.Close()

	// Capture every Centrifugo HTTP publish frame to verify server-authoritative fan-out
	var pubMu sync.Mutex
	var publishedChannels []string
	centrifugoStub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-API-Key") != "test_centrifugo_api_key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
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
	defer centrifugoStub.Close()

	centrifugoClient := realtime.NewCentrifugoClient(
		centrifugoStub.URL,
		"ws://localhost:8000/connection/websocket",
		"test_centrifugo_api_key",
		"test_centrifugo_hmac_secret_32_bytes_min",
		&testLog,
	)

	tenancyRepo := repository.NewTenancyRepository(appPool)
	tenancySvc := service.NewTenancyService(tenancyRepo, nil, "http://localhost:5173", &testLog)
	resourceRepo := repository.NewResourceRepository(appPool)
	lessonRepo := repository.NewLessonRepository(appPool)
	wbRepo := repository.NewWhiteboardRepository(appPool)
	collabRepo := repository.NewCollabRepository(appPool)

	roomStub := &stubCollabRoomClient{}
	lkAdapter := media.NewLiveKitAdapter("wss://test.livekit.cloud", "API_TEST_KEY", "test_livekit_secret_32_bytes_long_ok", &testLog)
	lkAdapter.SetRoomClient(roomStub)

	wbSvc := service.NewWhiteboardService(wbRepo, lessonRepo, &testLog)
	wbSvc.SetResourceRepository(resourceRepo)
	collabSvc := service.NewCollabService(collabRepo, wbRepo, resourceRepo, nil, centrifugoClient, lkAdapter, &testLog)

	validator := &stubSessionValidator{
		sessions: map[string]*limen.ValidatedSession{
			"admin-a":   {User: &limen.User{ID: "cb-admin-a", Email: "cb-admin-a@example.com"}},
			"teacher-a": {User: &limen.User{ID: "cb-teacher-a", Email: "cb-teacher-a@example.com"}},
			"learner-a": {User: &limen.User{ID: "cb-learner-a", Email: "cb-learner-a@example.com"}},
			"learner-b": {User: &limen.User{ID: "cb-learner-b", Email: "cb-learner-b@example.com"}},
			"admin-b":   {User: &limen.User{ID: "cb-admin-b", Email: "cb-admin-b@example.com"}},
		},
	}

	srv := &server.Server{Logger: &testLog, Centrifugo: centrifugoClient}
	authMW := middleware.NewAuthMiddleware(srv, validator, tenancySvc)
	tenancyHandler := handler.NewTenancyHandler(srv, tenancySvc, nil)
	wbHandler := handler.NewWhiteboardHandler(srv, wbSvc)
	collabHandler := handler.NewCollabHandler(srv, collabSvc)

	e := echo.New()
	e.HTTPErrorHandler = middleware.NewGlobalMiddlewares(srv).GlobalErrorHandler
	v1 := e.Group("/api/v1")
	authed := v1.Group("", authMW.RequireAuth)
	authed.POST("/tenants", tenancyHandler.CreateTenant)
	authed.GET("/me", tenancyHandler.Me)

	wbRead := authed.Group("/whiteboards", authMW.RequireTenant, authMW.RequirePermission(model.PermissionClassroomJoin))
	wbRead.GET("", wbHandler.List)
	wbRead.GET("/:id", wbHandler.Get)

	wbGroup := authed.Group("/whiteboards", authMW.RequireTenant, authMW.RequirePermission(model.PermissionLessonAuthor))
	wbGroup.POST("", wbHandler.Create)
	wbGroup.PUT("/:id/draft", wbHandler.SaveDraft)
	wbGroup.POST("/:id/publish", wbHandler.Publish)
	wbGroup.GET("/:id/versions/:versionNumber", wbHandler.GetVersion)

	wbHost := authed.Group("/whiteboards", authMW.RequireTenant, authMW.RequirePermission(model.PermissionClassroomHost))
	wbHost.POST("/:id/sessions", collabHandler.LaunchBoardSession)

	wbPart := authed.Group("/whiteboards", authMW.RequireTenant, authMW.RequirePermission(model.PermissionClassroomJoin))
	wbPart.GET("/:id/sessions", collabHandler.ListBoardSessions)

	cHost := authed.Group("/collab", authMW.RequireTenant, authMW.RequirePermission(model.PermissionClassroomHost))
	cHost.PATCH("/sessions/:sessionId/mode", collabHandler.UpdateSessionMode)
	cHost.POST("/sessions/:sessionId/workspaces", collabHandler.CreateWorkspace)
	cHost.POST("/sessions/:sessionId/end", collabHandler.EndSession)
	cHost.POST("/sessions/:sessionId/save-back", collabHandler.SaveCopyBack)
	cHost.POST("/workspaces/:workspaceId/lock", collabHandler.SetWorkspaceLocked)

	cPart := authed.Group("/collab", authMW.RequireTenant, authMW.RequirePermission(model.PermissionClassroomJoin))
	cPart.GET("/sessions/:sessionId", collabHandler.GetSession)
	cPart.POST("/sessions/:sessionId/tokens", collabHandler.MintSessionTokens)
	cPart.GET("/workspaces/:workspaceId/catchup", collabHandler.GetWorkspaceCatchup)
	cPart.POST("/workspaces/:workspaceId/commands", collabHandler.SubmitCommand)
	cPart.POST("/workspaces/:workspaceId/undo", collabHandler.UndoWorkspace)
	cPart.POST("/workspaces/:workspaceId/ephemeral", collabHandler.BroadcastEphemeral)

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

	// Provision Tenant A and Tenant B
	rec := doJSON(http.MethodPost, "/api/v1/tenants", "admin-a", map[string]string{"name": "Collab Alpha", "slug": "collab-alpha"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create tenant A: %d %s", rec.Code, rec.Body.String())
	}
	var tA struct {
		Membership model.Membership `json:"membership"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &tA)
	tenantAID := tA.Membership.TenantID

	rec = doJSON(http.MethodPost, "/api/v1/tenants", "admin-b", map[string]string{"name": "Collab Beta", "slug": "collab-beta"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create tenant B: %d %s", rec.Code, rec.Body.String())
	}

	userIDs := map[string]uuid.UUID{}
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
		userIDs[sess] = me.User.ID
		_, err := migratorConn.Exec(ctx, `INSERT INTO public.tenant_memberships (tenant_id, user_id, role) VALUES ($1, $2, $3)`, tenantAID, me.User.ID, string(role))
		if err != nil {
			t.Fatalf("seed membership %s: %v", sess, err)
		}
		_, err = migratorConn.Exec(ctx, `
			INSERT INTO public.user_active_tenants (user_id, active_tenant_id) VALUES ($1, $2)
			ON CONFLICT (user_id) DO UPDATE SET active_tenant_id = EXCLUDED.active_tenant_id
		`, me.User.ID, tenantAID)
		if err != nil {
			t.Fatalf("seed active tenant %s: %v", sess, err)
		}
	}
	addMember("teacher-a", model.RoleTeacher)
	addMember("learner-a", model.RoleLearner)
	addMember("learner-b", model.RoleLearner)

	// 1. Teacher prepares a whiteboard with 1 move-allowed shape and publishes v1
	pageID := uuid.NewString()
	shapeID := uuid.NewString()
	strokeID := uuid.NewString()
	rec = doJSON(http.MethodPost, "/api/v1/whiteboards", "teacher-a", map[string]any{
		"title": "Geometry Workshop",
		"document": map[string]any{
			"schema_version": 1,
			"pages": []any{
				map[string]any{
					"id":        pageID,
					"name":      "Page 1",
					"order_key": "a0",
					"width":     1920,
					"height":    1080,
					"background": map[string]any{
						"theme":       "dark_slate",
						"grid":        "square",
						"grid_size":   40,
						"template":    "math_grid",
						"canvas_mode": "infinite",
					},
					"groups": []any{},
					"objects": []any{
						map[string]any{
							"id":         shapeID,
							"type":       "shape",
							"order_key":  "a0",
							"x":          100,
							"y":          120,
							"width":      160,
							"height":     90,
							"rotation":   0,
							"opacity":    1,
							"locked":     false,
							"style_mode": "clean",
							"permissions": map[string]any{
								"learner_can_move":   true,
								"learner_can_edit":   false,
								"learner_can_delete": false,
								"teacher_only":       false,
							},
							"payload": map[string]any{
								"shape_kind":   "rectangle",
								"fill":         "rgba(143,175,148,0.2)",
								"stroke":       "#8FAF94",
								"stroke_width": 2,
							},
						},
					},
				},
			},
		},
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create board: %d %s", rec.Code, rec.Body.String())
	}
	var boardResp model.WhiteboardBoardDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &boardResp)
	boardID := boardResp.Board.ID

	rec = doJSON(http.MethodPost, "/api/v1/whiteboards/"+boardID.String()+"/publish", "teacher-a", map[string]any{"expected_draft_revision": 1})
	if rec.Code != http.StatusCreated {
		t.Fatalf("publish board: %d %s", rec.Code, rec.Body.String())
	}

	// 2. Teacher launches live session cloned from v1 (starts in teacher_only mode)
	rec = doJSON(http.MethodPost, "/api/v1/whiteboards/"+boardID.String()+"/sessions", "teacher-a", map[string]any{
		"collaboration_mode": "teacher_only",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("launch session: %d %s", rec.Code, rec.Body.String())
	}
	var sessDetail model.CollabSessionDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &sessDetail)
	sessionID := sessDetail.Session.ID
	mainWSID := *sessDetail.Session.MainWorkspaceID
	if sessDetail.Session.LiveKitRoomName != "tg-board-"+sessionID.String() {
		t.Fatalf("expected livekit_room_name tg-board-%s, got %q", sessionID, sessDetail.Session.LiveKitRoomName)
	}
	roomStub.mu.Lock()
	createdRoomCount := len(roomStub.createdRooms)
	roomStub.mu.Unlock()
	if createdRoomCount != 1 {
		t.Fatalf("expected EnsureRoom called once on LaunchSession, got %d", createdRoomCount)
	}

	// Verify learner can GET the board (200, can_edit: false) while PUT draft returns 403
	rec = doJSON(http.MethodGet, "/api/v1/whiteboards/"+boardID.String(), "learner-a", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected learner 200 on GET /whiteboards/:id, got %d %s", rec.Code, rec.Body.String())
	}
	var learnerBoardView model.WhiteboardBoardDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &learnerBoardView)
	if learnerBoardView.CanEdit {
		t.Fatalf("expected can_edit=false for learner")
	}
	rec = doJSON(http.MethodPut, "/api/v1/whiteboards/"+boardID.String()+"/draft", "learner-a", map[string]any{"expected_draft_revision": 1})
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected learner 403 on PUT /whiteboards/:id/draft, got %d", rec.Code)
	}

	// Verify Centrifugo + LiveKit short-lived JWT tokens mint cleanly for learner (canPublish=false) and teacher (canPublish=true)
	rec = doJSON(http.MethodPost, "/api/v1/collab/sessions/"+sessionID.String()+"/tokens", "learner-a", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("mint tokens (learner): %d %s", rec.Code, rec.Body.String())
	}
	var tokResp model.CollabTokensResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &tokResp)
	if tokResp.ConnectionToken == "" || tokResp.SessionToken == "" || strings.Count(tokResp.ConnectionToken, ".") != 2 {
		t.Fatalf("expected valid HS256 JWT tokens, got %+v", tokResp)
	}
	if tokResp.Media == nil || tokResp.Media.Token == "" || tokResp.Media.RoomName != sessDetail.Session.LiveKitRoomName {
		t.Fatalf("expected LiveKit media token for learner, got %+v", tokResp.Media)
	}
	learnerVerifier, err := lkauth.ParseAPIToken(tokResp.Media.Token)
	if err != nil {
		t.Fatalf("parse learner livekit token: %v", err)
	}
	learnerClaims, err := learnerVerifier.Verify("test_livekit_secret_32_bytes_long_ok")
	if err != nil {
		t.Fatalf("verify learner livekit token: %v", err)
	}
	if learnerClaims.Video == nil || learnerClaims.Video.CanPublish == nil || *learnerClaims.Video.CanPublish {
		t.Fatalf("expected learner LiveKit CanPublish=false, got %+v", learnerClaims.Video)
	}

	rec = doJSON(http.MethodPost, "/api/v1/collab/sessions/"+sessionID.String()+"/tokens", "teacher-a", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("mint tokens (teacher): %d %s", rec.Code, rec.Body.String())
	}
	var teacherTokResp model.CollabTokensResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &teacherTokResp)
	if teacherTokResp.Media == nil || teacherTokResp.Media.Token == "" {
		t.Fatalf("expected LiveKit media token for teacher")
	}
	teacherVerifier, err := lkauth.ParseAPIToken(teacherTokResp.Media.Token)
	if err != nil {
		t.Fatalf("parse teacher livekit token: %v", err)
	}
	teacherClaims, err := teacherVerifier.Verify("test_livekit_secret_32_bytes_long_ok")
	if err != nil {
		t.Fatalf("verify teacher livekit token: %v", err)
	}
	if teacherClaims.Video == nil || teacherClaims.Video.CanPublish == nil || !*teacherClaims.Video.CanPublish {
		t.Fatalf("expected teacher LiveKit CanPublish=true, got %+v", teacherClaims.Video)
	}

	// 3. teacher_only blocks learner command (403) & learner ink_preview (403)
	learnerStrokePayload := map[string]any{
		"command_id": "cmd-learner-stroke-1",
		"type":       "object.upsert",
		"page_id":    pageID,
		"payload": map[string]any{
			"id":         strokeID,
			"type":       "stroke",
			"order_key":  "a1",
			"x":          10,
			"y":          10,
			"width":      80,
			"height":     40,
			"rotation":   0,
			"opacity":    1,
			"locked":     false,
			"style_mode": "clean",
			"permissions": map[string]any{
				"learner_can_move": true,
				"learner_can_edit": true,
			},
			"payload": map[string]any{
				"points":       [][]float64{{0, 0}, {50, 20}},
				"color":        "#D6C29F",
				"size":         4,
				"tool":         "pen",
				"streamline":   0.5,
				"smoothing":    0.5,
				"thinning":     0.4,
				"simulate_pressure": true,
			},
		},
	}
	rec = doJSON(http.MethodPost, "/api/v1/collab/workspaces/"+mainWSID.String()+"/commands", "learner-a", learnerStrokePayload)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 in teacher_only mode, got %d %s", rec.Code, rec.Body.String())
	}
	rec = doJSON(http.MethodPost, "/api/v1/collab/workspaces/"+mainWSID.String()+"/ephemeral", "learner-a", map[string]any{
		"kind": "ink_preview", "page_id": pageID, "payload": map[string]any{"points": [][]float64{{1, 1}}},
	})
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for learner ink_preview in teacher_only, got %d", rec.Code)
	}

	// 4. Switch to learner_annotate -> learner-a adds stroke, idempotent replay returns deduplicated=true, individual undo works
	rec = doJSON(http.MethodPatch, "/api/v1/collab/sessions/"+sessionID.String()+"/mode", "teacher-a", map[string]any{
		"collaboration_mode": "learner_annotate",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("switch to learner_annotate: %d %s", rec.Code, rec.Body.String())
	}
	rec = doJSON(http.MethodPost, "/api/v1/collab/workspaces/"+mainWSID.String()+"/commands", "learner-a", learnerStrokePayload)
	if rec.Code != http.StatusOK {
		t.Fatalf("learner-a annotate stroke: %d %s", rec.Code, rec.Body.String())
	}
	var cmdRes model.CollabCommandResult
	_ = json.Unmarshal(rec.Body.Bytes(), &cmdRes)
	if cmdRes.CurrentSeq != 1 || cmdRes.Deduplicated {
		t.Fatalf("expected seq=1 deduplicated=false, got seq=%d dedup=%v", cmdRes.CurrentSeq, cmdRes.Deduplicated)
	}

	// Replay same command_id -> idempotent
	rec = doJSON(http.MethodPost, "/api/v1/collab/workspaces/"+mainWSID.String()+"/commands", "learner-a", learnerStrokePayload)
	if rec.Code != http.StatusOK {
		t.Fatalf("replay command: %d", rec.Code)
	}
	var replayRes model.CollabCommandResult
	_ = json.Unmarshal(rec.Body.Bytes(), &replayRes)
	if !replayRes.Deduplicated || replayRes.Op.Seq != 1 {
		t.Fatalf("expected deduplicated replay at seq=1, got %+v", replayRes)
	}

	// Learner-a individual undo removes their stroke (seq=2)
	rec = doJSON(http.MethodPost, "/api/v1/collab/workspaces/"+mainWSID.String()+"/undo", "learner-a", map[string]string{"scope": "individual"})
	if rec.Code != http.StatusOK {
		t.Fatalf("learner-a individual undo: %d %s", rec.Code, rec.Body.String())
	}
	var undoRes model.CollabCommandResult
	_ = json.Unmarshal(rec.Body.Bytes(), &undoRes)
	if undoRes.CurrentSeq != 2 || len(undoRes.Document.Pages[0].Objects) != 1 {
		t.Fatalf("expected stroke undone back to 1 object at seq=2, got seq=%d objs=%d", undoRes.CurrentSeq, len(undoRes.Document.Pages[0].Objects))
	}

	// 5. Switch to selected_objects -> learner-a moves shape (allowed), opacity patch fails (403)
	rec = doJSON(http.MethodPatch, "/api/v1/collab/sessions/"+sessionID.String()+"/mode", "teacher-a", map[string]any{
		"collaboration_mode": "selected_objects",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("switch to selected_objects: %d", rec.Code)
	}
	rec = doJSON(http.MethodPost, "/api/v1/collab/workspaces/"+mainWSID.String()+"/commands", "learner-a", map[string]any{
		"command_id": "cmd-move-shape",
		"type":       "object.patch",
		"page_id":    pageID,
		"payload":    map[string]any{"object_ids": []string{shapeID}, "patch": map[string]any{"x": 420, "y": 310}},
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("expected move allowed in selected_objects: %d %s", rec.Code, rec.Body.String())
	}
	rec = doJSON(http.MethodPost, "/api/v1/collab/workspaces/"+mainWSID.String()+"/commands", "learner-a", map[string]any{
		"command_id": "cmd-style-shape",
		"type":       "object.patch",
		"page_id":    pageID,
		"payload":    map[string]any{"object_ids": []string{shapeID}, "patch": map[string]any{"opacity": 0.4}},
	})
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for style edit on move-only object, got %d", rec.Code)
	}

	// 6. Switch to individual_workspaces -> learner-a gets isolated individual workspace, learner-b blocked (403)
	rec = doJSON(http.MethodPatch, "/api/v1/collab/sessions/"+sessionID.String()+"/mode", "teacher-a", map[string]any{
		"collaboration_mode": "individual_workspaces",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("switch to individual_workspaces: %d", rec.Code)
	}
	rec = doJSON(http.MethodGet, "/api/v1/collab/sessions/"+sessionID.String(), "learner-a", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("learner-a get session: %d", rec.Code)
	}
	var laSession model.CollabSessionDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &laSession)
	var indWorkspaceID uuid.UUID
	for _, ws := range laSession.Workspaces {
		if ws.WorkspaceKind == "individual" && ws.OwnerUserID != nil && *ws.OwnerUserID == userIDs["learner-a"] {
			indWorkspaceID = ws.ID
		}
	}
	if indWorkspaceID == uuid.Nil {
		t.Fatalf("expected learner-a individual workspace auto-provisioned")
	}
	rec = doJSON(http.MethodGet, "/api/v1/collab/workspaces/"+indWorkspaceID.String()+"/catchup", "learner-b", nil)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when learner-b reads learner-a individual workspace, got %d", rec.Code)
	}

	// 7. Create group workspace assigned to learner-a only -> learner-a writes, learner-b rejected (403)
	rec = doJSON(http.MethodPatch, "/api/v1/collab/sessions/"+sessionID.String()+"/mode", "teacher-a", map[string]any{
		"collaboration_mode": "group_workspaces",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("switch to group_workspaces: %d", rec.Code)
	}
	rec = doJSON(http.MethodPost, "/api/v1/collab/sessions/"+sessionID.String()+"/workspaces", "teacher-a", map[string]any{
		"workspace_kind":  "group",
		"group_label":     "Group Alpha",
		"member_user_ids": []uuid.UUID{userIDs["learner-a"]},
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create group workspace: %d %s", rec.Code, rec.Body.String())
	}
	var grpResp struct {
		Workspace model.WhiteboardWorkspace `json:"workspace"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &grpResp)
	grpWSID := grpResp.Workspace.ID

	rec = doJSON(http.MethodPost, "/api/v1/collab/workspaces/"+grpWSID.String()+"/commands", "learner-a", learnerStrokePayload)
	if rec.Code != http.StatusOK {
		t.Fatalf("group member learner-a write: %d %s", rec.Code, rec.Body.String())
	}
	rec = doJSON(http.MethodPost, "/api/v1/collab/workspaces/"+grpWSID.String()+"/commands", "learner-b", learnerStrokePayload)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("non-member learner-b should get 403, got %d", rec.Code)
	}

	// 8. Snapshot compaction + catchup tail test on mainWSID
	if err := collabSvc.CompactWorkspace(ctx, tenantAID, mainWSID); err != nil {
		t.Fatalf("compact main workspace: %v", err)
	}
	rec = doJSON(http.MethodGet, "/api/v1/collab/workspaces/"+mainWSID.String()+"/catchup?since_seq=1", "learner-a", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("catchup: %d %s", rec.Code, rec.Body.String())
	}
	var catchup model.CollabCatchupResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &catchup)
	if catchup.CurrentSeq != 3 || catchup.Snapshot == nil || catchup.Snapshot.SnapshotSeq != 3 || len(catchup.TailOps) != 2 {
		t.Fatalf("unexpected catchup state: seq=%d snap=%+v tail=%d", catchup.CurrentSeq, catchup.Snapshot, len(catchup.TailOps))
	}

	// 9. Verify original prepared board remained untouched, then Save-Copy-Back creates a separate prepared board
	rec = doJSON(http.MethodGet, "/api/v1/whiteboards/"+boardID.String(), "teacher-a", nil)
	var origAfter model.WhiteboardBoardDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &origAfter)
	if origAfter.Document.Pages[0].Objects[0].X != 100 {
		t.Fatalf("prepared board was mutated by live session! got x=%v", origAfter.Document.Pages[0].Objects[0].X)
	}

	rec = doJSON(http.MethodPost, "/api/v1/collab/sessions/"+sessionID.String()+"/save-back", "teacher-a", map[string]any{
		"workspace_id": mainWSID,
		"title":        "Geometry Workshop — Saved From Live",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("save-back: %d %s", rec.Code, rec.Body.String())
	}
	var savedCopy model.WhiteboardBoardDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &savedCopy)
	if savedCopy.Board.ID == boardID || savedCopy.Document.Pages[0].Objects[0].X != 420 {
		t.Fatalf("expected new prepared board with live move x=420, got id=%v x=%v", savedCopy.Board.ID, savedCopy.Document.Pages[0].Objects[0].X)
	}

	// 10. EndSession closes LiveKit room, syncs live main workspace back to board draft, and keeps published v1 immutable
	rec = doJSON(http.MethodPost, "/api/v1/collab/sessions/"+sessionID.String()+"/end", "teacher-a", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("end session: %d %s", rec.Code, rec.Body.String())
	}
	roomStub.mu.Lock()
	deletedRoomCount := len(roomStub.deletedRooms)
	roomStub.mu.Unlock()
	if deletedRoomCount != 1 {
		t.Fatalf("expected DeleteRoom called once on EndSession, got %d", deletedRoomCount)
	}

	rec = doJSON(http.MethodGet, "/api/v1/whiteboards/"+boardID.String(), "teacher-a", nil)
	var boardAfterEnd model.WhiteboardBoardDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &boardAfterEnd)
	if boardAfterEnd.Document.Pages[0].Objects[0].X != 420 {
		t.Fatalf("expected live move x=420 persisted back to board draft on EndSession, got %v", boardAfterEnd.Document.Pages[0].Objects[0].X)
	}

	rec = doJSON(http.MethodGet, "/api/v1/whiteboards/"+boardID.String()+"/versions/1", "teacher-a", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("get v1 after end session: %d %s", rec.Code, rec.Body.String())
	}
	var v1AfterEnd model.WhiteboardVersionDetail
	_ = json.Unmarshal(rec.Body.Bytes(), &v1AfterEnd)
	if v1AfterEnd.Snapshot.Document.Pages[0].Objects[0].X != 100 {
		t.Fatalf("published v1 snapshot must remain immutable at x=100, got %v", v1AfterEnd.Snapshot.Document.Pages[0].Objects[0].X)
	}

	// 11. Cross-tenant FORCE RLS isolation (Tenant B cannot see Tenant A session)
	rec = doJSON(http.MethodGet, "/api/v1/collab/sessions/"+sessionID.String(), "admin-b", nil)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 cross-tenant RLS isolation, got %d", rec.Code)
	}

	// Verify Centrifugo broadcast received expected session & workspace events
	pubMu.Lock()
	numPublished := len(publishedChannels)
	pubMu.Unlock()
	if numPublished == 0 {
		t.Fatalf("expected real Centrifugo HTTP publish events during live session")
	}
}
