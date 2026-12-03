package realtime

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestCentrifugoJWTMintAndPublish(t *testing.T) {
	secret := "unit_test_hmac_secret_at_least_32_bytes_long"
	var gotAuthHeader string
	var gotBody map[string]any

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuthHeader = r.Header.Get("X-API-Key")
		_ = json.NewDecoder(r.Body).Decode(&gotBody)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{}`))
	}))
	defer srv.Close()

	client := NewCentrifugoClient(srv.URL, "ws://localhost:8000/connection/websocket", "my-api-key", secret, nil)

	connTok, err := client.MintConnectionToken("user-123", map[string]any{"role": "teacher"}, 10*time.Minute)
	if err != nil {
		t.Fatalf("mint conn token: %v", err)
	}
	subTok, err := client.MintSubscriptionToken("user-123", "collab:ws.abc", map[string]any{"role": "teacher"}, 10*time.Minute)
	if err != nil {
		t.Fatalf("mint sub token: %v", err)
	}

	verifyHS256 := func(tok string) map[string]any {
		parts := strings.Split(tok, ".")
		if len(parts) != 3 {
			t.Fatalf("invalid jwt parts: %d", len(parts))
		}
		mac := hmac.New(sha256.New, []byte(secret))
		mac.Write([]byte(parts[0] + "." + parts[1]))
		expectedSig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
		if !hmac.Equal([]byte(parts[2]), []byte(expectedSig)) {
			t.Fatalf("jwt signature mismatch")
		}
		raw, err := base64.RawURLEncoding.DecodeString(parts[1])
		if err != nil {
			t.Fatalf("decode claims: %v", err)
		}
		var claims map[string]any
		if err := json.Unmarshal(raw, &claims); err != nil {
			t.Fatalf("unmarshal claims: %v", err)
		}
		return claims
	}

	cClaims := verifyHS256(connTok)
	if cClaims["sub"] != "user-123" {
		t.Fatalf("unexpected sub: %v", cClaims["sub"])
	}
	sClaims := verifyHS256(subTok)
	if sClaims["channel"] != "collab:ws.abc" {
		t.Fatalf("unexpected channel: %v", sClaims["channel"])
	}

	if err := client.Publish(context.Background(), "collab:ws.abc", map[string]any{"seq": 1}); err != nil {
		t.Fatalf("publish: %v", err)
	}
	if gotAuthHeader != "my-api-key" || gotBody["channel"] != "collab:ws.abc" {
		t.Fatalf("unexpected api publish request: key=%s body=%v", gotAuthHeader, gotBody)
	}

	// Optional live Centrifugo server verification (runs in CI where Centrifugo + Redis container is up)
	if liveAPI := os.Getenv("TUTORGRID_TEST_CENTRIFUGO_API_URL"); liveAPI != "" {
		liveClient := NewCentrifugoClient(
			liveAPI,
			os.Getenv("TUTORGRID_TEST_CENTRIFUGO_WS_URL"),
			os.Getenv("TUTORGRID_TEST_CENTRIFUGO_API_KEY"),
			os.Getenv("TUTORGRID_TEST_CENTRIFUGO_HMAC_SECRET"),
			nil,
		)
		if err := liveClient.Publish(context.Background(), "collab:session.smoke", map[string]any{"ping": true}); err != nil {
			t.Fatalf("live centrifugo publish failed: %v", err)
		}
	}
}
