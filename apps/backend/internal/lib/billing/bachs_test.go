package billing_test

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/tutorgrid/tutorgrid/internal/lib/billing"
)

func signTestPayload(secret string, ts int64, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(fmt.Sprintf("%d.", ts)))
	_, _ = mac.Write(body)
	return hex.EncodeToString(mac.Sum(nil))
}

func TestBachsClientBaseURLResolution(t *testing.T) {
	sandbox := billing.NewClient("", "sk_sandbox_test123")
	if sandbox.BaseURL() != billing.DefaultSandboxBaseURL {
		t.Fatalf("expected sandbox URL %q, got %q", billing.DefaultSandboxBaseURL, sandbox.BaseURL())
	}
	live := billing.NewClient("", "sk_live_test123")
	if live.BaseURL() != billing.DefaultLiveBaseURL {
		t.Fatalf("expected live URL %q, got %q", billing.DefaultLiveBaseURL, live.BaseURL())
	}
	custom := billing.NewClient("https://custom.bachs.local/", "sk_sandbox_test123")
	if custom.BaseURL() != "https://custom.bachs.local" {
		t.Fatalf("expected trimmed custom URL, got %q", custom.BaseURL())
	}
}

func TestVerifyWebhookSignature(t *testing.T) {
	secret := "whsec_test_super_secret_key"
	now := time.Unix(1760000500, 0)
	body := []byte(`{"id":"evt_123","type":"checkout.completed","data":{"id":"chk_abc","payment_status":"paid"}}`)
	validSig := signTestPayload(secret, now.Unix(), body)

	// Valid V2 header
	sigV2 := fmt.Sprintf("t=%d,v1=%s", now.Unix(), validSig)
	if err := billing.VerifyWebhookSignature(body, sigV2, "", "", secret, now); err != nil {
		t.Fatalf("expected valid V2 signature to pass, got %v", err)
	}

	// Valid legacy V1 headers
	if err := billing.VerifyWebhookSignature(body, "", validSig, fmt.Sprintf("%d", now.Unix()), secret, now); err != nil {
		t.Fatalf("expected valid V1 signature to pass, got %v", err)
	}

	// Tampered body must fail
	tampered := []byte(`{"id":"evt_123","type":"checkout.completed","data":{"id":"chk_HACKED","payment_status":"paid"}}`)
	if err := billing.VerifyWebhookSignature(tampered, sigV2, "", "", secret, now); err != billing.ErrInvalidWebhookSig {
		t.Fatalf("expected ErrInvalidWebhookSig on tampered body, got %v", err)
	}

	// Expired timestamp (>300s) must fail replay protection
	oldTs := now.Add(-10 * time.Minute).Unix()
	oldSig := fmt.Sprintf("t=%d,v1=%s", oldTs, signTestPayload(secret, oldTs, body))
	if err := billing.VerifyWebhookSignature(body, oldSig, "", "", secret, now); err != billing.ErrExpiredWebhookTs {
		t.Fatalf("expected ErrExpiredWebhookTs on stale timestamp, got %v", err)
	}

	// Missing secret must fail closed
	if err := billing.VerifyWebhookSignature(body, sigV2, "", "", "", now); err != billing.ErrWebhookNotConfigured {
		t.Fatalf("expected ErrWebhookNotConfigured when secret is empty, got %v", err)
	}
}

func TestBachsClientCreateAndGetCheckoutSession(t *testing.T) {
	var capturedAuth string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedAuth = r.Header.Get("Authorization")
		if r.Method == http.MethodPost && r.URL.Path == "/v1/checkout-sessions" {
			var req billing.CreateCheckoutSessionRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, "bad json", http.StatusBadRequest)
				return
			}
			if req.Pricing.Amount != "12.00" || req.Pricing.Currency != "USD" {
				http.Error(w, "unexpected pricing", http.StatusBadRequest)
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"checkout_id":  "chk_sandbox_001",
				"status":       "open",
				"amount":       "12.00",
				"currency":     "USD",
				"checkout_url": "https://sandbox-checkout.bachs.io/c/chk_sandbox_001",
			})
			return
		}
		if r.Method == http.MethodGet && r.URL.Path == "/v1/checkout-sessions/chk_sandbox_001" {
			_ = json.NewEncoder(w).Encode(map[string]any{
				"id":             "chk_sandbox_001",
				"status":         "completed",
				"payment_status": "paid",
				"amount_total":   "12.00",
				"currency":       "USD",
			})
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	client := billing.NewClient(srv.URL, "sk_sandbox_unit_key")
	created, err := client.CreateCheckoutSession(context.Background(), billing.CreateCheckoutSessionRequest{
		Pricing:    billing.CheckoutPricing{Amount: "12.00", Currency: "USD"},
		SuccessURL: "http://localhost:5173/settings?billing=success",
		CancelURL:  "http://localhost:5173/pricing?billing=cancelled",
		Metadata:   map[string]string{"pack_sku": "pack_25h"},
	})
	if err != nil {
		t.Fatalf("CreateCheckoutSession failed: %v", err)
	}
	if capturedAuth != "Bearer sk_sandbox_unit_key" {
		t.Fatalf("expected Bearer auth header, got %q", capturedAuth)
	}
	if created.ResolvedCheckoutID() != "chk_sandbox_001" || created.CheckoutURL == "" {
		t.Fatalf("unexpected checkout response: %+v", created)
	}

	fetched, err := client.GetCheckoutSession(context.Background(), "chk_sandbox_001")
	if err != nil {
		t.Fatalf("GetCheckoutSession failed: %v", err)
	}
	if !fetched.IsPaid() {
		t.Fatalf("expected fetched session to be marked paid, got %+v", fetched)
	}
}
