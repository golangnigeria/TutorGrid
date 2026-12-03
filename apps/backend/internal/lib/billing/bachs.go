package billing

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	DefaultSandboxBaseURL = "https://sandbox-api.bachs.io"
	DefaultLiveBaseURL    = "https://api.bachs.io"
	WebhookReplayWindow   = 300 * time.Second
)

var (
	ErrBillingNotConfigured   = errors.New("billing: bachs secret key is not configured")
	ErrWebhookNotConfigured   = errors.New("billing: bachs webhook secret is not configured")
	ErrInvalidWebhookSig      = errors.New("billing: invalid bachs webhook signature")
	ErrExpiredWebhookTs       = errors.New("billing: bachs webhook timestamp outside tolerance window")
	ErrUnexpectedBachsPayload = errors.New("billing: unexpected response from bachs api")
)

// Client communicates with the Bachs.io REST API (https://docs.bachs.io).
type Client struct {
	baseURL    string
	secretKey  string
	httpClient *http.Client
}

func NewClient(baseURL, secretKey string) *Client {
	trimmedKey := strings.TrimSpace(secretKey)
	resolvedURL := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if resolvedURL == "" {
		if strings.HasPrefix(trimmedKey, "sk_live_") {
			resolvedURL = DefaultLiveBaseURL
		} else {
			resolvedURL = DefaultSandboxBaseURL
		}
	}
	return &Client{
		baseURL:   resolvedURL,
		secretKey: trimmedKey,
		httpClient: &http.Client{
			Timeout: 15 * time.Second,
		},
	}
}

func (c *Client) Configured() bool {
	return c != nil && c.secretKey != ""
}

func (c *Client) BaseURL() string {
	if c == nil {
		return ""
	}
	return c.baseURL
}

type CheckoutPricing struct {
	Amount   string `json:"amount"`
	Currency string `json:"currency"`
}

type CreateCheckoutSessionRequest struct {
	Pricing    CheckoutPricing   `json:"pricing"`
	SuccessURL string            `json:"success_url"`
	CancelURL  string            `json:"cancel_url,omitempty"`
	Metadata   map[string]string `json:"metadata,omitempty"`
}

type CheckoutSessionResponse struct {
	CheckoutID    string            `json:"checkout_id"`
	ID            string            `json:"id"`
	Status        string            `json:"status"`
	PaymentStatus string            `json:"payment_status"`
	Amount        string            `json:"amount"`
	AmountTotal   string            `json:"amount_total"`
	Currency      string            `json:"currency"`
	CheckoutURL   string            `json:"checkout_url"`
	Metadata      map[string]string `json:"metadata,omitempty"`
}

func (r CheckoutSessionResponse) ResolvedCheckoutID() string {
	if strings.TrimSpace(r.CheckoutID) != "" {
		return strings.TrimSpace(r.CheckoutID)
	}
	return strings.TrimSpace(r.ID)
}

func (r CheckoutSessionResponse) IsPaid() bool {
	ps := strings.ToLower(strings.TrimSpace(r.PaymentStatus))
	st := strings.ToLower(strings.TrimSpace(r.Status))
	return ps == "paid" || st == "completed" || st == "succeeded" || st == "paid"
}

// CreateCheckoutSession calls POST /v1/checkout-sessions on Bachs.io.
func (c *Client) CreateCheckoutSession(ctx context.Context, req CreateCheckoutSessionRequest) (CheckoutSessionResponse, error) {
	if !c.Configured() {
		return CheckoutSessionResponse{}, ErrBillingNotConfigured
	}
	bodyBytes, err := json.Marshal(req)
	if err != nil {
		return CheckoutSessionResponse{}, fmt.Errorf("billing: marshal checkout request: %w", err)
	}

	httpReq, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		c.baseURL+"/v1/checkout-sessions",
		bytes.NewReader(bodyBytes),
	)
	if err != nil {
		return CheckoutSessionResponse{}, fmt.Errorf("billing: build checkout request: %w", err)
	}
	httpReq.Header.Set("Authorization", "Bearer "+c.secretKey)
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")

	resp, err := c.httpClient.Do(httpReq)
	if err != nil {
		return CheckoutSessionResponse{}, fmt.Errorf("billing: bachs checkout request failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return CheckoutSessionResponse{}, fmt.Errorf("billing: read bachs checkout response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return CheckoutSessionResponse{}, fmt.Errorf("billing: bachs checkout returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	parsed, err := parseCheckoutResponse(respBody)
	if err != nil {
		return CheckoutSessionResponse{}, err
	}
	if parsed.ResolvedCheckoutID() == "" || strings.TrimSpace(parsed.CheckoutURL) == "" {
		return CheckoutSessionResponse{}, ErrUnexpectedBachsPayload
	}
	return parsed, nil
}

// GetCheckoutSession calls GET /v1/checkout-sessions/{id} on Bachs.io to verify payment status server-side.
func (c *Client) GetCheckoutSession(ctx context.Context, checkoutID string) (CheckoutSessionResponse, error) {
	if !c.Configured() {
		return CheckoutSessionResponse{}, ErrBillingNotConfigured
	}
	trimmedID := strings.TrimSpace(checkoutID)
	if trimmedID == "" {
		return CheckoutSessionResponse{}, errors.New("billing: checkout id is required")
	}

	httpReq, err := http.NewRequestWithContext(
		ctx,
		http.MethodGet,
		c.baseURL+"/v1/checkout-sessions/"+url.PathEscape(trimmedID),
		nil,
	)
	if err != nil {
		return CheckoutSessionResponse{}, fmt.Errorf("billing: build get checkout request: %w", err)
	}
	httpReq.Header.Set("Authorization", "Bearer "+c.secretKey)
	httpReq.Header.Set("Accept", "application/json")

	resp, err := c.httpClient.Do(httpReq)
	if err != nil {
		return CheckoutSessionResponse{}, fmt.Errorf("billing: bachs get checkout failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return CheckoutSessionResponse{}, fmt.Errorf("billing: read bachs get checkout response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return CheckoutSessionResponse{}, fmt.Errorf("billing: bachs get checkout returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	return parseCheckoutResponse(respBody)
}

func parseCheckoutResponse(raw []byte) (CheckoutSessionResponse, error) {
	var direct CheckoutSessionResponse
	if err := json.Unmarshal(raw, &direct); err != nil {
		return CheckoutSessionResponse{}, fmt.Errorf("billing: decode bachs response: %w", err)
	}
	if direct.ResolvedCheckoutID() != "" || strings.TrimSpace(direct.CheckoutURL) != "" {
		return direct, nil
	}
	// Handle potential {"data": {...}} envelope gracefully.
	var wrapped struct {
		Data CheckoutSessionResponse `json:"data"`
	}
	if err := json.Unmarshal(raw, &wrapped); err == nil &&
		(wrapped.Data.ResolvedCheckoutID() != "" || strings.TrimSpace(wrapped.Data.CheckoutURL) != "") {
		return wrapped.Data, nil
	}
	return direct, nil
}

// WebhookEvent models the standard Bachs webhook payload envelope.
type WebhookEvent struct {
	ID        string             `json:"id"`
	Type      string             `json:"type"`
	CreatedAt string             `json:"created_at"`
	Data      WebhookEventObject `json:"data"`
}

type WebhookEventObject struct {
	ID            string            `json:"id"`
	CheckoutID    string            `json:"checkout_id"`
	Object        string            `json:"object"`
	Status        string            `json:"status"`
	PaymentStatus string            `json:"payment_status"`
	Amount        string            `json:"amount"`
	AmountTotal   string            `json:"amount_total"`
	Currency      string            `json:"currency"`
	Reference     string            `json:"reference"`
	Metadata      map[string]string `json:"metadata"`
}

func (d WebhookEventObject) ResolvedCheckoutID() string {
	if strings.TrimSpace(d.CheckoutID) != "" {
		return strings.TrimSpace(d.CheckoutID)
	}
	return strings.TrimSpace(d.ID)
}

// VerifyWebhookSignature validates Bachs' HMAC-SHA256 webhook signature over "{timestamp}.{raw_body}".
// Supports both X-Bachs-Signature-V2 ("t=<unix>,v1=<hex>") and legacy X-Bachs-Timestamp + X-Bachs-Signature.
// Enforces constant-time comparison and a 300-second replay tolerance window.
func VerifyWebhookSignature(
	rawBody []byte,
	sigV2Header string,
	sigV1Header string,
	timestampHeader string,
	secret string,
	now time.Time,
) error {
	trimmedSecret := strings.TrimSpace(secret)
	if trimmedSecret == "" {
		return ErrWebhookNotConfigured
	}

	var tsStr string
	var candidates []string

	if trimmedV2 := strings.TrimSpace(sigV2Header); trimmedV2 != "" {
		for _, part := range strings.Split(trimmedV2, ",") {
			kv := strings.SplitN(strings.TrimSpace(part), "=", 2)
			if len(kv) != 2 {
				continue
			}
			k := strings.ToLower(strings.TrimSpace(kv[0]))
			v := strings.TrimSpace(kv[1])
			switch k {
			case "t":
				tsStr = v
			case "v1":
				if v != "" {
					candidates = append(candidates, v)
				}
			}
		}
	} else {
		tsStr = strings.TrimSpace(timestampHeader)
		if v := strings.TrimSpace(sigV1Header); v != "" {
			v = strings.TrimPrefix(v, "sha256=")
			candidates = append(candidates, v)
		}
	}

	if tsStr == "" || len(candidates) == 0 {
		return ErrInvalidWebhookSig
	}

	tsUnix, err := strconv.ParseInt(tsStr, 10, 64)
	if err != nil {
		return ErrInvalidWebhookSig
	}
	eventTime := time.Unix(tsUnix, 0)
	delta := now.Sub(eventTime)
	if delta < 0 {
		delta = -delta
	}
	if delta > WebhookReplayWindow {
		return ErrExpiredWebhookTs
	}

	mac := hmac.New(sha256.New, []byte(trimmedSecret))
	_, _ = mac.Write([]byte(tsStr))
	_, _ = mac.Write([]byte("."))
	_, _ = mac.Write(rawBody)
	expectedHex := hex.EncodeToString(mac.Sum(nil))
	expectedBytes := []byte(strings.ToLower(expectedHex))

	for _, candidate := range candidates {
		candBytes := []byte(strings.ToLower(strings.TrimSpace(candidate)))
		if len(candBytes) == len(expectedBytes) && hmac.Equal(candBytes, expectedBytes) {
			return nil
		}
	}
	return ErrInvalidWebhookSig
}
