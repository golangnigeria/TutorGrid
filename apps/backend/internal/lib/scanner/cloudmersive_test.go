package scanner

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestCloudmersiveClient_CleanInfectedAndTransientRetry(t *testing.T) {
	t.Run("clean file verdict", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Apikey") != "test-api-key" {
				t.Fatalf("expected Apikey header, got %q", r.Header.Get("Apikey"))
			}
			if r.URL.Path != "/virus/scan/file" {
				t.Fatalf("unexpected path %q", r.URL.Path)
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"CleanResult":  true,
				"FoundViruses": []any{},
			})
		}))
		defer srv.Close()

		client := NewCloudmersiveClientWithBaseURL("test-api-key", srv.URL, srv.Client())
		res, err := client.Scan(context.Background(), "notes.pdf", strings.NewReader("%PDF-1.7 clean"))
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if !res.Clean || len(res.FoundViruses) != 0 {
			t.Fatalf("expected clean result, got %+v", res)
		}
	})

	t.Run("infected file verdict", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			_ = json.NewEncoder(w).Encode(map[string]any{
				"CleanResult": false,
				"FoundViruses": []map[string]string{
					{"FileName": "bad.pdf", "VirusName": "Eicar-Signature"},
				},
			})
		}))
		defer srv.Close()

		client := NewCloudmersiveClientWithBaseURL("test-api-key", srv.URL, srv.Client())
		res, err := client.Scan(context.Background(), "bad.pdf", strings.NewReader("eicar"))
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if res.Clean || len(res.FoundViruses) != 1 || res.FoundViruses[0] != "Eicar-Signature" {
			t.Fatalf("expected infected verdict, got %+v", res)
		}
	})

	t.Run("503 returns transient error for JetStream retry", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusServiceUnavailable)
		}))
		defer srv.Close()

		client := NewCloudmersiveClientWithBaseURL("test-api-key", srv.URL, srv.Client())
		_, err := client.Scan(context.Background(), "notes.pdf", strings.NewReader("data"))
		if !errors.Is(err, ErrTransientScanFailure) {
			t.Fatalf("expected ErrTransientScanFailure, got %v", err)
		}
	})

	t.Run("rejects stream exceeding 25 MiB cap", func(t *testing.T) {
		client := NewCloudmersiveClientWithBaseURL("test-api-key", "http://127.0.0.1:1", nil)
		oversized := bytes.NewReader(make([]byte, MaxScanBytes+16))
		_, err := client.Scan(context.Background(), "huge.pdf", oversized)
		if !errors.Is(err, ErrScanPayloadTooLarge) {
			t.Fatalf("expected ErrScanPayloadTooLarge, got %v", err)
		}
	})
}

// TestCloudmersiveLiveSmoke runs ONLY when a real Cloudmersive API key is explicitly provided.
func TestCloudmersiveLiveSmoke(t *testing.T) {
	apiKey := strings.TrimSpace(os.Getenv("TUTORGRID_SCANNER.CLOUDMERSIVE_API_KEY"))
	if apiKey == "" {
		apiKey = strings.TrimSpace(os.Getenv("TUTORGRID_CLOUDMERSIVE_API_KEY"))
	}
	if apiKey == "" {
		t.Skip("skipping live Cloudmersive smoke test: set TUTORGRID_SCANNER.CLOUDMERSIVE_API_KEY to run")
	}

	client := NewCloudmersiveClient(apiKey)
	res, err := client.Scan(context.Background(), "clean.txt", strings.NewReader("TutorGrid clean pilot smoke test"))
	if err != nil {
		t.Fatalf("live cloudmersive clean scan failed: %v", err)
	}
	if !res.Clean {
		t.Fatalf("expected clean file to pass, got %+v", res)
	}
}
