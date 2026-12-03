package handler_test

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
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

	"github.com/tutorgrid/tutorgrid/internal/config"
	"github.com/tutorgrid/tutorgrid/internal/database"
	"github.com/tutorgrid/tutorgrid/internal/handler"
	"github.com/tutorgrid/tutorgrid/internal/lib/billing"
	"github.com/tutorgrid/tutorgrid/internal/middleware"
	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/repository"
	"github.com/tutorgrid/tutorgrid/internal/server"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

type stubBachsGateway struct {
	nextCheckoutID string
	paidByID       map[string]bool
}

func (g *stubBachsGateway) Configured() bool { return true }

func (g *stubBachsGateway) CreateCheckoutSession(_ context.Context, req billing.CreateCheckoutSessionRequest) (billing.CheckoutSessionResponse, error) {
	id := g.nextCheckoutID
	if id == "" {
		id = "chk_stub_" + uuid.NewString()[:8]
	}
	return billing.CheckoutSessionResponse{
		CheckoutID:  id,
		Status:      "open",
		Amount:      req.Pricing.Amount,
		Currency:    req.Pricing.Currency,
		CheckoutURL: "https://sandbox-checkout.bachs.io/c/" + id,
	}, nil
}

func (g *stubBachsGateway) GetCheckoutSession(_ context.Context, checkoutID string) (billing.CheckoutSessionResponse, error) {
	if g.paidByID[checkoutID] {
		return billing.CheckoutSessionResponse{
			CheckoutID:    checkoutID,
			Status:        "completed",
			PaymentStatus: "paid",
		}, nil
	}
	return billing.CheckoutSessionResponse{
		CheckoutID:    checkoutID,
		Status:        "open",
		PaymentStatus: "unpaid",
	}, nil
}

func TestPlatformAdminPortalContactAndBachsBillingIntegration(t *testing.T) {
	migrationDSN := os.Getenv("TUTORGRID_TEST_DATABASE_MIGRATION_URL")
	appDSN := os.Getenv("TUTORGRID_TEST_DATABASE_URL")
	if migrationDSN == "" || appDSN == "" {
		t.Skip("set TUTORGRID_TEST_DATABASE_MIGRATION_URL and TUTORGRID_TEST_DATABASE_URL to run integration tests")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	migratorConn, err := pgx.Connect(ctx, migrationDSN)
	if err != nil {
		t.Fatalf("connect migrator: %v", err)
	}
	defer migratorConn.Close(ctx)

	nopLog := zerolog.New(zerolog.NewTestWriter(t)).Level(zerolog.ErrorLevel)
	if err := database.MigrateConn(ctx, &nopLog, migratorConn); err != nil {
		t.Fatalf("migrate test db: %v", err)
	}

	if _, err := migratorConn.Exec(ctx, `
		TRUNCATE admin_audit_logs, contact_inquiries, tenant_credit_ledger, billing_checkout_sessions,
		         invitation_email_outbox, tenant_invitations, user_active_tenants, tenant_memberships,
		         users, tenants CASCADE
	`); err != nil {
		t.Fatalf("truncate fixtures: %v", err)
	}

	appPool, err := pgxpool.New(ctx, appDSN)
	if err != nil {
		t.Fatalf("open app pool: %v", err)
	}
	defer appPool.Close()

	tenancyRepo := repository.NewTenancyRepository(appPool)
	adminRepo := repository.NewAdminRepository(appPool)
	billingRepo := repository.NewBillingRepository(appPool)

	tenancySvc := service.NewTenancyService(tenancyRepo, nil, "http://localhost:5173", &nopLog)
	tenancySvc.SetPlatformAdminEmails([]string{"founder@tutorgrid.test"})

	adminSvc := service.NewAdminService(adminRepo, nil, nil, nil, "", &nopLog)
	billingSvc := service.NewBillingService(billingRepo, config.BillingConfig{}, "http://localhost:5173", &nopLog)
	const webhookSecret = "whsec_integration_test_secret_123"
	gw := &stubBachsGateway{
		nextCheckoutID: "chk_test_pack25",
		paidByID:       map[string]bool{},
	}
	billingSvc.SetGatewayForTest(gw, webhookSecret, "sandbox")

	srv := &server.Server{
		Config: &config.Config{
			Primary: config.Primary{Env: "test"},
			Storage: config.StorageConfig{Bucket: "test-bucket", Region: "us-west-004"},
			Billing: config.BillingConfig{BachsSecretKey: "sk_sandbox_test", BachsWebhookSecret: webhookSecret},
		},
		Logger: &nopLog,
		DB:     &database.Database{Pool: appPool},
	}

	sessions := &stubSessionValidator{
		sessions: map[string]*limen.ValidatedSession{
			"admin-sess": {
				User: &limen.User{ID: "u-admin", Email: "founder@tutorgrid.test"},
			},
			"teacher-sess": {
				User: &limen.User{ID: "u-teacher", Email: "teacher@tutorgrid.test"},
			},
		},
	}

	authMW := middleware.NewAuthMiddleware(srv, sessions, tenancySvc)
	tenancyHandler := handler.NewTenancyHandler(srv, tenancySvc, nil)
	adminHandler := handler.NewAdminHandler(srv, adminSvc)
	billingHandler := handler.NewBillingHandler(srv, billingSvc)

	e := echo.New()
	e.HTTPErrorHandler = middleware.NewGlobalMiddlewares(srv).GlobalErrorHandler
	v1 := e.Group("/api/v1")
	v1.POST("/public/contact", adminHandler.SubmitPublicContact)
	v1.POST("/webhooks/bachs", billingHandler.HandleBachsWebhook)

	authed := v1.Group("", authMW.RequireAuth)
	authed.GET("/me", tenancyHandler.Me)
	authed.POST("/tenants", tenancyHandler.CreateTenant)

	tenantScoped := authed.Group("/tenants/current", authMW.RequireTenant)
	tenantScoped.GET("/members", tenancyHandler.ListCurrentMembers, authMW.RequirePermission(model.PermissionTenantReadMembers))

	billingGroup := authed.Group("/billing", authMW.RequireTenant)
	billingGroup.GET("/summary", billingHandler.GetSummary, authMW.RequirePermission(model.PermissionTenantReadMembers))
	billingGroup.POST("/checkout", billingHandler.CreateCheckout, authMW.RequirePermission(model.PermissionTenantManageSettings))
	billingGroup.POST("/checkout/:checkoutId/verify", billingHandler.VerifyCheckout, authMW.RequirePermission(model.PermissionTenantManageSettings))

	adminGroup := authed.Group("/admin", authMW.RequirePlatformAdmin)
	adminGroup.GET("/overview", adminHandler.GetOverview)
	adminGroup.GET("/health", adminHandler.GetSystemHealth)
	adminGroup.GET("/tenants", adminHandler.ListTenants)
	adminGroup.PATCH("/tenants/:id/plan", adminHandler.UpdateTenantPlan)
	adminGroup.POST("/tenants/:id/credits", adminHandler.AdjustTenantCredits)
	adminGroup.PATCH("/tenants/:id/status", adminHandler.UpdateTenantStatus)
	adminGroup.GET("/users", adminHandler.ListUsers)
	adminGroup.PATCH("/users/:id/platform-admin", adminHandler.SetUserPlatformAdmin)
	adminGroup.GET("/inquiries", adminHandler.ListInquiries)
	adminGroup.PATCH("/inquiries/:id", adminHandler.UpdateInquiry)
	adminGroup.GET("/audit-logs", adminHandler.ListAuditLogs)

	doReq := func(method, path, sessCookie string, body any) *httptest.ResponseRecorder {
		var buf bytes.Buffer
		if body != nil {
			_ = json.NewEncoder(&buf).Encode(body)
		}
		req := httptest.NewRequest(method, path, &buf)
		req.Header.Set("Content-Type", "application/json")
		if sessCookie != "" {
			req.AddCookie(&http.Cookie{Name: "test_session", Value: sessCookie})
		}
		rec := httptest.NewRecorder()
		e.ServeHTTP(rec, req)
		return rec
	}

	// 1. Bootstrap users & verify platform_admin allowlist promotion vs regular teacher
	adminMeRec := doReq(http.MethodGet, "/api/v1/me", "admin-sess", nil)
	if adminMeRec.Code != http.StatusOK {
		t.Fatalf("admin /me status = %d: %s", adminMeRec.Code, adminMeRec.Body.String())
	}
	var adminMe struct {
		User model.User `json:"user"`
	}
	_ = json.Unmarshal(adminMeRec.Body.Bytes(), &adminMe)
	if !adminMe.User.IsPlatformAdmin {
		t.Fatalf("expected allowlisted founder to be promoted to is_platform_admin=true")
	}

	teacherMeRec := doReq(http.MethodGet, "/api/v1/me", "teacher-sess", nil)
	if teacherMeRec.Code != http.StatusOK {
		t.Fatalf("teacher /me status = %d", teacherMeRec.Code)
	}
	var teacherMe struct {
		User model.User `json:"user"`
	}
	_ = json.Unmarshal(teacherMeRec.Body.Bytes(), &teacherMe)
	if teacherMe.User.IsPlatformAdmin {
		t.Fatalf("regular teacher must NOT be platform admin")
	}

	// 2. Non-admin gets 403 on /api/v1/admin/*
	if rec := doReq(http.MethodGet, "/api/v1/admin/overview", "teacher-sess", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-admin on /admin/overview, got %d", rec.Code)
	}

	// 3. Defense-in-depth DB RLS: non-admin UUID cannot read contact_inquiries or admin_audit_logs even if app.platform_admin_mode='true'
	if err := database.RunInPlatformAdminTx(ctx, appPool, teacherMe.User.ID, func(ctx context.Context, tx pgx.Tx) error {
		var isVerified bool
		if err := tx.QueryRow(ctx, "SELECT public.is_verified_platform_admin()").Scan(&isVerified); err != nil {
			return err
		}
		if isVerified {
			t.Fatalf("non-admin user must fail public.is_verified_platform_admin() inside PostgreSQL")
		}
		return nil
	}); err != nil {
		t.Fatalf("RLS check failed: %v", err)
	}

	// 4. Teacher creates a workspace (starts with 300 starter live minutes)
	createTenantRec := doReq(http.MethodPost, "/api/v1/tenants", "teacher-sess", map[string]string{
		"name": "Bright Oaks Tutoring",
		"slug": "bright-oaks",
	})
	if createTenantRec.Code != http.StatusCreated {
		t.Fatalf("create tenant status = %d: %s", createTenantRec.Code, createTenantRec.Body.String())
	}
	var createdTenantResp struct {
		Membership model.Membership `json:"membership"`
	}
	_ = json.Unmarshal(createTenantRec.Body.Bytes(), &createdTenantResp)
	tenantID := createdTenantResp.Membership.TenantID
	if createdTenantResp.Membership.LiveCreditMinutesBalance != 300 {
		t.Fatalf("expected 300 starter minutes, got %d", createdTenantResp.Membership.LiveCreditMinutesBalance)
	}

	// 5. Public Contact / Founding Pilot submission -> appears in Admin Inbox -> triage updates status + audit log
	contactRec := doReq(http.MethodPost, "/api/v1/public/contact", "", map[string]string{
		"inquiry_type": "founding_pilot",
		"name":         "Ada Lovelace",
		"email":        "ada@brightoaks.edu",
		"organization": "Bright Oaks Tutoring",
		"role_title":   "Lead Tutor",
		"subject":      "Applying for Founding Educator Pilot",
		"message":      "We run 25 weekly STEM sessions and want to join the TutorGrid Founding Pilot.",
	})
	if contactRec.Code != http.StatusCreated {
		t.Fatalf("public contact status = %d: %s", contactRec.Code, contactRec.Body.String())
	}
	var contactResp struct {
		Inquiry struct {
			ID string `json:"id"`
		} `json:"inquiry"`
	}
	_ = json.Unmarshal(contactRec.Body.Bytes(), &contactResp)

	inquiriesRec := doReq(http.MethodGet, "/api/v1/admin/inquiries?status=new", "admin-sess", nil)
	if inquiriesRec.Code != http.StatusOK {
		t.Fatalf("admin list inquiries status = %d: %s", inquiriesRec.Code, inquiriesRec.Body.String())
	}
	var inquiriesBody struct {
		Inquiries []model.ContactInquiry `json:"inquiries"`
	}
	_ = json.Unmarshal(inquiriesRec.Body.Bytes(), &inquiriesBody)
	if len(inquiriesBody.Inquiries) != 1 || inquiriesBody.Inquiries[0].Email != "ada@brightoaks.edu" {
		t.Fatalf("expected 1 contact inquiry, got %+v", inquiriesBody.Inquiries)
	}

	patchInqRec := doReq(http.MethodPatch, "/api/v1/admin/inquiries/"+contactResp.Inquiry.ID, "admin-sess", map[string]string{
		"status":      "approved",
		"admin_notes": "Approved for Founding Pilot cohort #1",
	})
	if patchInqRec.Code != http.StatusOK {
		t.Fatalf("patch inquiry status = %d: %s", patchInqRec.Code, patchInqRec.Body.String())
	}

	// 6. Admin upgrades workspace to founding_pilot & grants +1200 credits; rejects over-deduction below 0
	if rec := doReq(http.MethodPatch, "/api/v1/admin/tenants/"+tenantID.String()+"/plan", "admin-sess", map[string]string{
		"plan_tier": "founding_pilot",
		"reason":    "Founding Pilot cohort approval",
	}); rec.Code != http.StatusOK {
		t.Fatalf("update plan status = %d: %s", rec.Code, rec.Body.String())
	}

	grantRec := doReq(http.MethodPost, "/api/v1/admin/tenants/"+tenantID.String()+"/credits", "admin-sess", map[string]any{
		"delta_minutes": 1200,
		"source":        "founding_pilot_grant",
		"reason":        "20 bonus pilot teaching hours",
	})
	if grantRec.Code != http.StatusOK {
		t.Fatalf("grant credits status = %d: %s", grantRec.Code, grantRec.Body.String())
	}
	if badDeduct := doReq(http.MethodPost, "/api/v1/admin/tenants/"+tenantID.String()+"/credits", "admin-sess", map[string]any{
		"delta_minutes": -5000,
		"source":        "admin_adjustment",
		"reason":        "Should fail negative balance",
	}); badDeduct.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on negative balance deduction, got %d", badDeduct.Code)
	}

	// 7. Platform admin self-demotion must be rejected with 400
	if selfDemote := doReq(http.MethodPatch, "/api/v1/admin/users/"+adminMe.User.ID.String()+"/platform-admin", "admin-sess", map[string]any{
		"is_platform_admin": false,
		"reason":            "Accidental self demotion",
	}); selfDemote.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on self-demotion, got %d", selfDemote.Code)
	}

	// 8. Tenant suspension immediately blocks workspace endpoints with 403 TENANT_SUSPENDED, and reactivation restores 200
	if suspRec := doReq(http.MethodPatch, "/api/v1/admin/tenants/"+tenantID.String()+"/status", "admin-sess", map[string]string{
		"status": "suspended",
		"reason": "Abuse investigation test",
	}); suspRec.Code != http.StatusOK {
		t.Fatalf("suspend tenant status = %d: %s", suspRec.Code, suspRec.Body.String())
	}
	blockedRec := doReq(http.MethodGet, "/api/v1/tenants/current/members", "teacher-sess", nil)
	if blockedRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 TENANT_SUSPENDED for suspended workspace, got %d: %s", blockedRec.Code, blockedRec.Body.String())
	}
	var blockedBody map[string]any
	_ = json.Unmarshal(blockedRec.Body.Bytes(), &blockedBody)
	if blockedBody["code"] != "TENANT_SUSPENDED" {
		t.Fatalf("expected code TENANT_SUSPENDED, got %v", blockedBody["code"])
	}

	if reactRec := doReq(http.MethodPatch, "/api/v1/admin/tenants/"+tenantID.String()+"/status", "admin-sess", map[string]string{
		"status": "active",
		"reason": "Investigation cleared",
	}); reactRec.Code != http.StatusOK {
		t.Fatalf("reactivate tenant status = %d", reactRec.Code)
	}
	if okRec := doReq(http.MethodGet, "/api/v1/tenants/current/members", "teacher-sess", nil); okRec.Code != http.StatusOK {
		t.Fatalf("expected 200 after reactivation, got %d", okRec.Code)
	}

	// 9. Bachs.io Checkout + Signed Webhook Fulfillment + Strict Idempotency + Invalid Signature 401
	checkoutRec := doReq(http.MethodPost, "/api/v1/billing/checkout", "teacher-sess", map[string]string{
		"pack_sku": "pack_25h",
	})
	if checkoutRec.Code != http.StatusCreated {
		t.Fatalf("create checkout status = %d: %s", checkoutRec.Code, checkoutRec.Body.String())
	}

	webhookPayload, _ := json.Marshal(map[string]any{
		"id":         "evt_bachs_9001",
		"type":       "checkout.completed",
		"created_at": time.Now().UTC().Format(time.RFC3339),
		"data": map[string]any{
			"id":             "chk_test_pack25",
			"object":         "checkout_session",
			"status":         "completed",
			"payment_status": "paid",
			"amount_total":   "12.00",
			"currency":       "USD",
		},
	})

	// Invalid signature must return 401
	badWhReq := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/bachs", bytes.NewReader(webhookPayload))
	badWhReq.Header.Set("Content-Type", "application/json")
	badWhReq.Header.Set("X-Bachs-Signature-V2", fmt.Sprintf("t=%d,v1=deadbeef", time.Now().Unix()))
	badWhRec := httptest.NewRecorder()
	e.ServeHTTP(badWhRec, badWhReq)
	if badWhRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for invalid Bachs signature, got %d", badWhRec.Code)
	}

	sendValidWebhook := func() *httptest.ResponseRecorder {
		ts := time.Now().Unix()
		mac := hmac.New(sha256.New, []byte(webhookSecret))
		_, _ = mac.Write([]byte(fmt.Sprintf("%d.", ts)))
		_, _ = mac.Write(webhookPayload)
		sig := hex.EncodeToString(mac.Sum(nil))
		req := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/bachs", bytes.NewReader(webhookPayload))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Bachs-Signature-V2", fmt.Sprintf("t=%d,v1=%s", ts, sig))
		rec := httptest.NewRecorder()
		e.ServeHTTP(rec, req)
		return rec
	}

	wh1 := sendValidWebhook()
	if wh1.Code != http.StatusOK {
		t.Fatalf("valid webhook #1 failed with %d: %s", wh1.Code, wh1.Body.String())
	}
	var wh1Body service.WebhookResult
	_ = json.Unmarshal(wh1.Body.Bytes(), &wh1Body)
	if !wh1Body.Processed || !wh1Body.NewlyCredited {
		t.Fatalf("expected webhook #1 newly_credited=true, got %+v", wh1Body)
	}

	// Duplicate webhook delivery must be 100% idempotent (newly_credited=false, balance unchanged)
	wh2 := sendValidWebhook()
	if wh2.Code != http.StatusOK {
		t.Fatalf("duplicate webhook #2 failed with %d", wh2.Code)
	}
	var wh2Body service.WebhookResult
	_ = json.Unmarshal(wh2.Body.Bytes(), &wh2Body)
	if wh2Body.NewlyCredited {
		t.Fatalf("duplicate webhook must NOT double-credit! got %+v", wh2Body)
	}

	// Verify final balance = 300 starter + 1200 pilot grant + 1500 pack_25h = 3000 minutes
	summaryRec := doReq(http.MethodGet, "/api/v1/billing/summary", "teacher-sess", nil)
	if summaryRec.Code != http.StatusOK {
		t.Fatalf("billing summary status = %d: %s", summaryRec.Code, summaryRec.Body.String())
	}
	var summaryBody struct {
		Billing model.TenantBillingSummary `json:"billing"`
	}
	_ = json.Unmarshal(summaryRec.Body.Bytes(), &summaryBody)
	if summaryBody.Billing.LiveCreditMinutesBalance != 3000 {
		t.Fatalf("expected final live_credit_minutes_balance=3000, got %d", summaryBody.Billing.LiveCreditMinutesBalance)
	}
	if len(summaryBody.Billing.CreditLedger) != 2 {
		t.Fatalf("expected 2 credit ledger entries (pilot grant + bachs pack), got %d", len(summaryBody.Billing.CreditLedger))
	}

	// 10. Audit log has entries for every admin mutation
	auditRec := doReq(http.MethodGet, "/api/v1/admin/audit-logs", "admin-sess", nil)
	if auditRec.Code != http.StatusOK {
		t.Fatalf("audit logs status = %d", auditRec.Code)
	}
	var auditBody struct {
		AuditLogs []model.AdminAuditLog `json:"audit_logs"`
	}
	_ = json.Unmarshal(auditRec.Body.Bytes(), &auditBody)
	if len(auditBody.AuditLogs) < 5 {
		t.Fatalf("expected >=5 immutable admin audit log entries, got %d", len(auditBody.AuditLogs))
	}
}
