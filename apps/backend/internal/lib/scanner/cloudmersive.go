package scanner

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"time"
)

const (
	DefaultCloudmersiveBaseURL = "https://api.cloudmersive.com"
	MaxScanBytes               = 25 * 1024 * 1024 // 25 MiB matches TutorGrid MVP upload limit
)

var (
	ErrTransientScanFailure = errors.New("scanner: transient upstream failure")
	ErrScanPayloadTooLarge  = errors.New("scanner: object exceeds maximum scan size")
)

// ScanResult conveys the authoritative malware verdict for a scanned resource object.
type ScanResult struct {
	Clean        bool
	FoundViruses []string
}

// MalwareScanner defines the provider-agnostic synchronous virus scan boundary (ADR 0009).
type MalwareScanner interface {
	Scan(ctx context.Context, filename string, reader io.Reader) (ScanResult, error)
}

// CloudmersiveClient integrates with the Cloudmersive Virus Scan API (POST /virus/scan/file).
type CloudmersiveClient struct {
	apiKey     string
	baseURL    string
	httpClient *http.Client
}

func NewCloudmersiveClient(apiKey string) *CloudmersiveClient {
	return &CloudmersiveClient{
		apiKey:  strings.TrimSpace(apiKey),
		baseURL: DefaultCloudmersiveBaseURL,
		httpClient: &http.Client{
			Timeout: 45 * time.Second,
		},
	}
}

func NewCloudmersiveClientWithBaseURL(apiKey, baseURL string, httpClient *http.Client) *CloudmersiveClient {
	c := NewCloudmersiveClient(apiKey)
	if strings.TrimSpace(baseURL) != "" {
		c.baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	}
	if httpClient != nil {
		c.httpClient = httpClient
	}
	return c
}

type cloudmersiveResponse struct {
	CleanResult  bool `json:"CleanResult"`
	FoundViruses []struct {
		FileName  string `json:"FileName"`
		VirusName string `json:"VirusName"`
	} `json:"FoundViruses"`
}

func (c *CloudmersiveClient) Scan(ctx context.Context, filename string, reader io.Reader) (ScanResult, error) {
	if c == nil || c.apiKey == "" {
		return ScanResult{}, errors.New("scanner: cloudmersive api key is not configured")
	}
	if reader == nil {
		return ScanResult{}, errors.New("scanner: reader is required")
	}
	safeName := strings.TrimSpace(filename)
	if safeName == "" {
		safeName = "upload.bin"
	}

	// Read bounded payload (+1 byte sentinel to reject oversized objects safely).
	limited := io.LimitReader(reader, MaxScanBytes+1)
	raw, err := io.ReadAll(limited)
	if err != nil {
		return ScanResult{}, fmt.Errorf("scanner: read stream: %w", err)
	}
	if int64(len(raw)) > MaxScanBytes {
		return ScanResult{}, ErrScanPayloadTooLarge
	}

	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	part, err := mw.CreateFormFile("inputFile", safeName)
	if err != nil {
		return ScanResult{}, fmt.Errorf("scanner: create multipart field: %w", err)
	}
	if _, err := part.Write(raw); err != nil {
		return ScanResult{}, fmt.Errorf("scanner: write multipart file: %w", err)
	}
	if err := mw.Close(); err != nil {
		return ScanResult{}, fmt.Errorf("scanner: finalize multipart body: %w", err)
	}

	endpoint := c.baseURL + "/virus/scan/file"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, &body)
	if err != nil {
		return ScanResult{}, fmt.Errorf("scanner: build request: %w", err)
	}
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Apikey", c.apiKey)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return ScanResult{}, fmt.Errorf("%w: %v", ErrTransientScanFailure, err)
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return ScanResult{}, fmt.Errorf("%w: read response: %v", ErrTransientScanFailure, err)
	}

	if resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode >= 500 {
		return ScanResult{}, fmt.Errorf("%w: cloudmersive HTTP %d", ErrTransientScanFailure, resp.StatusCode)
	}
	if resp.StatusCode != http.StatusOK {
		return ScanResult{}, fmt.Errorf("scanner: cloudmersive HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(respBytes)))
	}

	var parsed cloudmersiveResponse
	if err := json.Unmarshal(respBytes, &parsed); err != nil {
		return ScanResult{}, fmt.Errorf("scanner: decode cloudmersive response: %w", err)
	}

	viruses := make([]string, 0, len(parsed.FoundViruses))
	for _, fv := range parsed.FoundViruses {
		if v := strings.TrimSpace(fv.VirusName); v != "" {
			viruses = append(viruses, v)
		}
	}

	return ScanResult{
		Clean:        parsed.CleanResult && len(viruses) == 0,
		FoundViruses: viruses,
	}, nil
}
