package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/rs/zerolog"

	"github.com/tutorgrid/tutorgrid/internal/config"
	"github.com/tutorgrid/tutorgrid/internal/lib/billing"
	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/repository"
)

var (
	ErrInvalidPackSKU         = errors.New("billing: invalid or unsupported credit pack SKU")
	ErrCheckoutNotYetPaid     = errors.New("billing: checkout session is not yet marked paid by Bachs")
	ErrBillingNotConfigured   = billing.ErrBillingNotConfigured
	ErrWebhookNotConfigured   = billing.ErrWebhookNotConfigured
	ErrInvalidWebhookSig      = billing.ErrInvalidWebhookSig
	ErrExpiredWebhookTs       = billing.ErrExpiredWebhookTs
)

// BachsGateway abstracts Bachs REST calls so integration tests can deterministically exercise checkout & verify flows.
type BachsGateway interface {
	Configured() bool
	CreateCheckoutSession(ctx context.Context, req billing.CreateCheckoutSessionRequest) (billing.CheckoutSessionResponse, error)
	GetCheckoutSession(ctx context.Context, checkoutID string) (billing.CheckoutSessionResponse, error)
}

type BillingService struct {
	repo            *repository.BillingRepository
	gateway         BachsGateway
	webhookSecret   string
	bachsMode       string
	frontendBaseURL string
	logger          *zerolog.Logger
}

func NewBillingService(
	repo *repository.BillingRepository,
	cfg config.BillingConfig,
	frontendBaseURL string,
	logger *zerolog.Logger,
) *BillingService {
	client := billing.NewClient(cfg.ResolvedAPIBaseURL(), cfg.BachsSecretKey)
	return &BillingService{
		repo:            repo,
		gateway:         client,
		webhookSecret:   strings.TrimSpace(cfg.BachsWebhookSecret),
		bachsMode:       cfg.Mode(),
		frontendBaseURL: strings.TrimRight(strings.TrimSpace(frontendBaseURL), "/"),
		logger:          logger,
	}
}

func (s *BillingService) SetGatewayForTest(gw BachsGateway, webhookSecret, mode string) {
	s.gateway = gw
	s.webhookSecret = strings.TrimSpace(webhookSecret)
	if mode != "" {
		s.bachsMode = mode
	}
}

func (s *BillingService) GetSummary(ctx context.Context, tc model.TenantContext) (model.TenantBillingSummary, error) {
	configured := s.gateway != nil && s.gateway.Configured()
	return s.repo.GetTenantBillingSummary(ctx, tc, configured, s.bachsMode)
}

func (s *BillingService) CreateCheckout(
	ctx context.Context,
	tc model.TenantContext,
	packSKU string,
) (model.BillingCheckoutSession, error) {
	if s.gateway == nil || !s.gateway.Configured() {
		return model.BillingCheckoutSession{}, ErrBillingNotConfigured
	}
	pack, ok := model.LookupBillingPack(strings.TrimSpace(packSKU))
	if !ok {
		return model.BillingCheckoutSession{}, ErrInvalidPackSKU
	}

	successURL := s.frontendBaseURL + "/settings?billing=success"
	cancelURL := s.frontendBaseURL + "/pricing?billing=cancelled"

	resp, err := s.gateway.CreateCheckoutSession(ctx, billing.CreateCheckoutSessionRequest{
		Pricing: billing.CheckoutPricing{
			Amount:   pack.AmountDecimal,
			Currency: pack.Currency,
		},
		SuccessURL: successURL,
		CancelURL:  cancelURL,
		Metadata: map[string]string{
			"tenant_id":       tc.TenantID.String(),
			"user_id":         tc.UserID.String(),
			"pack_sku":        pack.SKU,
			"credits_minutes": fmt.Sprintf("%d", pack.CreditsMinutes),
		},
	})
	if err != nil {
		return model.BillingCheckoutSession{}, err
	}

	return s.repo.CreateCheckoutSessionRecord(ctx, tc, pack, resp.ResolvedCheckoutID(), resp.CheckoutURL)
}

// VerifyCheckout queries Bachs server-side for the session status and idempotently fulfills credits if paid.
func (s *BillingService) VerifyCheckout(
	ctx context.Context,
	tc model.TenantContext,
	providerCheckoutID string,
) (model.BillingCheckoutSession, bool, error) {
	existing, err := s.repo.GetTenantCheckoutByProviderID(ctx, tc, providerCheckoutID)
	if err != nil {
		return model.BillingCheckoutSession{}, false, err
	}
	if existing.Status == "completed" {
		return existing, false, nil
	}
	if s.gateway == nil || !s.gateway.Configured() {
		return model.BillingCheckoutSession{}, false, ErrBillingNotConfigured
	}

	remote, err := s.gateway.GetCheckoutSession(ctx, existing.ProviderCheckoutID)
	if err != nil {
		return model.BillingCheckoutSession{}, false, err
	}
	if !remote.IsPaid() {
		return existing, false, ErrCheckoutNotYetPaid
	}

	return s.repo.FulfillPaidCheckoutByProviderID(ctx, existing.ProviderCheckoutID, "")
}

type WebhookResult struct {
	EventID       string `json:"event_id"`
	EventType     string `json:"event_type"`
	Processed     bool   `json:"processed"`
	NewlyCredited bool   `json:"newly_credited"`
}

// HandleBachsWebhook validates Bachs' HMAC-SHA256 signature and idempotently credits paid checkouts.
func (s *BillingService) HandleBachsWebhook(
	ctx context.Context,
	rawBody []byte,
	sigV2Header string,
	sigV1Header string,
	timestampHeader string,
) (WebhookResult, error) {
	if err := billing.VerifyWebhookSignature(
		rawBody,
		sigV2Header,
		sigV1Header,
		timestampHeader,
		s.webhookSecret,
		time.Now().UTC(),
	); err != nil {
		return WebhookResult{}, err
	}

	var evt billing.WebhookEvent
	if err := json.Unmarshal(rawBody, &evt); err != nil {
		return WebhookResult{}, fmt.Errorf("billing: invalid webhook JSON: %w", err)
	}

	res := WebhookResult{
		EventID:   evt.ID,
		EventType: evt.Type,
	}

	eventType := strings.ToLower(strings.TrimSpace(evt.Type))
	if eventType != "checkout.completed" && eventType != "collection.succeeded" {
		return res, nil
	}

	// For checkout.completed, confirm payment_status/status indicates payment succeeded.
	ps := strings.ToLower(strings.TrimSpace(evt.Data.PaymentStatus))
	st := strings.ToLower(strings.TrimSpace(evt.Data.Status))
	if eventType == "checkout.completed" && ps != "" && ps != "paid" && ps != "succeeded" {
		return res, nil
	}
	if eventType == "checkout.completed" && ps == "" && st != "" && st != "completed" && st != "paid" && st != "succeeded" {
		return res, nil
	}

	checkoutID := evt.Data.ResolvedCheckoutID()
	if checkoutID == "" && evt.Data.Metadata != nil {
		checkoutID = strings.TrimSpace(evt.Data.Metadata["checkout_id"])
	}
	if checkoutID == "" {
		return res, nil
	}

	_, newlyCredited, err := s.repo.FulfillPaidCheckoutByProviderID(ctx, checkoutID, evt.ID)
	if err != nil {
		if errors.Is(err, repository.ErrCheckoutSessionNotFound) {
			if s.logger != nil {
				s.logger.Warn().
					Str("event_id", evt.ID).
					Str("checkout_id", checkoutID).
					Msg("received bachs webhook for unknown checkout session; acknowledging cleanly")
			}
			return res, nil
		}
		return WebhookResult{}, err
	}

	res.Processed = true
	res.NewlyCredited = newlyCredited
	return res, nil
}
