package realtime

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/rs/zerolog"
)

// Publisher broadcasts server-validated real-time events to Centrifugo channels.
type Publisher interface {
	Publish(ctx context.Context, channel string, data any) error
}

// TokenMinter issues short-lived HMAC-SHA256 JWTs for Centrifugo connection and private channel subscriptions.
type TokenMinter interface {
	WSURL() string
	MintConnectionToken(userID string, info map[string]any, ttl time.Duration) (string, error)
	MintSubscriptionToken(userID, channel string, info map[string]any, ttl time.Duration) (string, error)
}

// CentrifugoClient is TutorGrid's adapter over Centrifugo v5 HTTP Server API + HMAC JWT minting.
type CentrifugoClient struct {
	apiURL     string
	wsURL      string
	apiKey     string
	hmacSecret []byte
	httpClient *http.Client
	logger     *zerolog.Logger
}

func NewCentrifugoClient(apiURL, wsURL, apiKey, hmacSecret string, logger *zerolog.Logger) *CentrifugoClient {
	return &CentrifugoClient{
		apiURL:     strings.TrimRight(strings.TrimSpace(apiURL), "/"),
		wsURL:      strings.TrimSpace(wsURL),
		apiKey:     strings.TrimSpace(apiKey),
		hmacSecret: []byte(hmacSecret),
		httpClient: &http.Client{Timeout: 4 * time.Second},
		logger:     logger,
	}
}

func (c *CentrifugoClient) WSURL() string {
	return c.wsURL
}

func (c *CentrifugoClient) Enabled() bool {
	return c.apiURL != "" && c.apiKey != "" && len(c.hmacSecret) >= 16
}

func (c *CentrifugoClient) MintConnectionToken(userID string, info map[string]any, ttl time.Duration) (string, error) {
	if len(c.hmacSecret) == 0 {
		return "", fmt.Errorf("centrifugo hmac secret is not configured")
	}
	if ttl <= 0 {
		ttl = 15 * time.Minute
	}
	claims := map[string]any{
		"sub": userID,
		"exp": time.Now().Add(ttl).Unix(),
		"iat": time.Now().Unix(),
	}
	if len(info) > 0 {
		claims["info"] = info
	}
	return signHS256JWT(claims, c.hmacSecret)
}

func (c *CentrifugoClient) MintSubscriptionToken(userID, channel string, info map[string]any, ttl time.Duration) (string, error) {
	if len(c.hmacSecret) == 0 {
		return "", fmt.Errorf("centrifugo hmac secret is not configured")
	}
	if strings.TrimSpace(channel) == "" {
		return "", fmt.Errorf("channel is required")
	}
	if ttl <= 0 {
		ttl = 15 * time.Minute
	}
	claims := map[string]any{
		"sub":     userID,
		"channel": channel,
		"exp":     time.Now().Add(ttl).Unix(),
		"iat":     time.Now().Unix(),
	}
	if len(info) > 0 {
		claims["info"] = info
	}
	return signHS256JWT(claims, c.hmacSecret)
}

func (c *CentrifugoClient) Publish(ctx context.Context, channel string, data any) error {
	if !c.Enabled() {
		return nil
	}
	bodyBytes, err := json.Marshal(map[string]any{
		"channel": channel,
		"data":    data,
	})
	if err != nil {
		return fmt.Errorf("marshal centrifugo publish payload: %w", err)
	}

	endpoint := c.apiURL + "/publish"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-API-Key", c.apiKey)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("centrifugo publish %s: %w", channel, err)
	}
	defer resp.Body.Close()

	respBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("centrifugo publish status %d: %s", resp.StatusCode, strings.TrimSpace(string(respBytes)))
	}

	var apiResp struct {
		Error *struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.Unmarshal(respBytes, &apiResp); err == nil && apiResp.Error != nil {
		return fmt.Errorf("centrifugo api error %d: %s", apiResp.Error.Code, apiResp.Error.Message)
	}
	return nil
}

func signHS256JWT(claims map[string]any, secret []byte) (string, error) {
	headerJSON := `{"alg":"HS256","typ":"JWT"}`
	claimsJSON, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	hEnc := base64.RawURLEncoding.EncodeToString([]byte(headerJSON))
	cEnc := base64.RawURLEncoding.EncodeToString(claimsJSON)
	signingInput := hEnc + "." + cEnc

	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(signingInput))
	sigEnc := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return signingInput + "." + sigEnc, nil
}
