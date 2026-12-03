package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tutorgrid/tutorgrid/internal/database"
	"github.com/tutorgrid/tutorgrid/internal/model"
)

var (
	ErrCheckoutSessionNotFound = errors.New("billing: checkout session not found")
)

type BillingRepository struct {
	pool *pgxpool.Pool
}

func NewBillingRepository(pool *pgxpool.Pool) *BillingRepository {
	return &BillingRepository{pool: pool}
}

func (r *BillingRepository) GetTenantBillingSummary(
	ctx context.Context,
	tc model.TenantContext,
	bachsConfigured bool,
	bachsMode string,
) (model.TenantBillingSummary, error) {
	summary := model.TenantBillingSummary{
		TenantID:        tc.TenantID,
		BachsConfigured: bachsConfigured,
		BachsMode:       bachsMode,
		Catalog:         model.BillingPackCatalog,
		RecentCheckouts: make([]model.BillingCheckoutSession, 0),
		CreditLedger:    make([]model.CreditLedgerEntry, 0),
	}

	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			SELECT name, status, plan_tier, live_credit_minutes_balance
			FROM tenants
			WHERE id = @tenant_id
		`, pgx.StrictNamedArgs{"tenant_id": tc.TenantID}).Scan(
			&summary.TenantName,
			&summary.TenantStatus,
			&summary.PlanTier,
			&summary.LiveCreditMinutesBalance,
		); err != nil {
			return err
		}

		checkoutRows, err := tx.Query(ctx, `
			SELECT
				id, tenant_id, user_id, pack_sku, credits_minutes, target_plan_tier,
				amount_decimal, currency, provider, provider_checkout_id, checkout_url,
				status, provider_event_id, paid_at, created_at, updated_at
			FROM billing_checkout_sessions
			WHERE tenant_id = @tenant_id
			ORDER BY created_at DESC
			LIMIT 20
		`, pgx.StrictNamedArgs{"tenant_id": tc.TenantID})
		if err != nil {
			return err
		}
		defer checkoutRows.Close()
		for checkoutRows.Next() {
			var cs model.BillingCheckoutSession
			if err := checkoutRows.Scan(
				&cs.ID, &cs.TenantID, &cs.UserID, &cs.PackSKU, &cs.CreditsMinutes, &cs.TargetPlanTier,
				&cs.AmountDecimal, &cs.Currency, &cs.Provider, &cs.ProviderCheckoutID, &cs.CheckoutURL,
				&cs.Status, &cs.ProviderEventID, &cs.PaidAt, &cs.CreatedAt, &cs.UpdatedAt,
			); err != nil {
				return err
			}
			summary.RecentCheckouts = append(summary.RecentCheckouts, cs)
		}
		if err := checkoutRows.Err(); err != nil {
			return err
		}

		ledgerRows, err := tx.Query(ctx, `
			SELECT
				l.id, l.tenant_id, l.delta_minutes, l.balance_after_minutes,
				l.source, l.external_provider, l.external_payment_ref,
				l.reason, l.actor_user_id, COALESCE(u.email, ''), l.created_at
			FROM tenant_credit_ledger l
			LEFT JOIN users u ON u.id = l.actor_user_id
			WHERE l.tenant_id = @tenant_id
			ORDER BY l.created_at DESC
			LIMIT 30
		`, pgx.StrictNamedArgs{"tenant_id": tc.TenantID})
		if err != nil {
			return err
		}
		defer ledgerRows.Close()
		for ledgerRows.Next() {
			var e model.CreditLedgerEntry
			if err := ledgerRows.Scan(
				&e.ID, &e.TenantID, &e.DeltaMinutes, &e.BalanceAfterMinutes,
				&e.Source, &e.ExternalProvider, &e.ExternalPaymentRef,
				&e.Reason, &e.ActorUserID, &e.ActorEmail, &e.CreatedAt,
			); err != nil {
				return err
			}
			summary.CreditLedger = append(summary.CreditLedger, e)
		}
		return ledgerRows.Err()
	})
	if err != nil {
		return model.TenantBillingSummary{}, fmt.Errorf("repository: get tenant billing summary: %w", err)
	}
	return summary, nil
}

func (r *BillingRepository) CreateCheckoutSessionRecord(
	ctx context.Context,
	tc model.TenantContext,
	pack model.BillingPack,
	providerCheckoutID string,
	checkoutURL string,
) (model.BillingCheckoutSession, error) {
	var cs model.BillingCheckoutSession
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		return tx.QueryRow(ctx, `
			INSERT INTO billing_checkout_sessions (
				tenant_id, user_id, pack_sku, credits_minutes, target_plan_tier,
				amount_decimal, currency, provider, provider_checkout_id, checkout_url, status
			)
			VALUES (
				@tenant_id, @user_id, @pack_sku, @credits_minutes, @target_plan_tier,
				@amount_decimal, @currency, 'bachs', @provider_checkout_id, @checkout_url, 'open'
			)
			RETURNING id, tenant_id, user_id, pack_sku, credits_minutes, target_plan_tier,
			          amount_decimal, currency, provider, provider_checkout_id, checkout_url,
			          status, provider_event_id, paid_at, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"tenant_id":            tc.TenantID,
			"user_id":              tc.UserID,
			"pack_sku":             pack.SKU,
			"credits_minutes":      pack.CreditsMinutes,
			"target_plan_tier":     pack.TargetPlanTier,
			"amount_decimal":       pack.AmountDecimal,
			"currency":             pack.Currency,
			"provider_checkout_id": strings.TrimSpace(providerCheckoutID),
			"checkout_url":         strings.TrimSpace(checkoutURL),
		}).Scan(
			&cs.ID, &cs.TenantID, &cs.UserID, &cs.PackSKU, &cs.CreditsMinutes, &cs.TargetPlanTier,
			&cs.AmountDecimal, &cs.Currency, &cs.Provider, &cs.ProviderCheckoutID, &cs.CheckoutURL,
			&cs.Status, &cs.ProviderEventID, &cs.PaidAt, &cs.CreatedAt, &cs.UpdatedAt,
		)
	})
	if err != nil {
		return model.BillingCheckoutSession{}, fmt.Errorf("repository: create billing checkout session: %w", err)
	}
	return cs, nil
}

func (r *BillingRepository) GetTenantCheckoutByProviderID(
	ctx context.Context,
	tc model.TenantContext,
	providerCheckoutID string,
) (model.BillingCheckoutSession, error) {
	var cs model.BillingCheckoutSession
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT
				id, tenant_id, user_id, pack_sku, credits_minutes, target_plan_tier,
				amount_decimal, currency, provider, provider_checkout_id, checkout_url,
				status, provider_event_id, paid_at, created_at, updated_at
			FROM billing_checkout_sessions
			WHERE tenant_id = @tenant_id AND provider_checkout_id = @provider_checkout_id
		`, pgx.StrictNamedArgs{
			"tenant_id":            tc.TenantID,
			"provider_checkout_id": strings.TrimSpace(providerCheckoutID),
		}).Scan(
			&cs.ID, &cs.TenantID, &cs.UserID, &cs.PackSKU, &cs.CreditsMinutes, &cs.TargetPlanTier,
			&cs.AmountDecimal, &cs.Currency, &cs.Provider, &cs.ProviderCheckoutID, &cs.CheckoutURL,
			&cs.Status, &cs.ProviderEventID, &cs.PaidAt, &cs.CreatedAt, &cs.UpdatedAt,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrCheckoutSessionNotFound
		}
		return err
	})
	if err != nil {
		return model.BillingCheckoutSession{}, err
	}
	return cs, nil
}

// FulfillPaidCheckoutByProviderID atomically & idempotently marks a Bachs checkout session completed,
// increments tenants.live_credit_minutes_balance, upgrades plan_tier if appropriate, and appends
// an immutable row to tenant_credit_ledger keyed by external_payment_ref.
// Returns (session, newlyCredited, error). Repeated calls return (session, false, nil).
func (r *BillingRepository) FulfillPaidCheckoutByProviderID(
	ctx context.Context,
	providerCheckoutID string,
	providerEventID string,
) (model.BillingCheckoutSession, bool, error) {
	var cs model.BillingCheckoutSession
	newlyCredited := false

	err := database.RunInBillingSystemTx(ctx, r.pool, func(ctx context.Context, tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT
				id, tenant_id, user_id, pack_sku, credits_minutes, target_plan_tier,
				amount_decimal, currency, provider, provider_checkout_id, checkout_url,
				status, provider_event_id, paid_at, created_at, updated_at
			FROM billing_checkout_sessions
			WHERE provider_checkout_id = @provider_checkout_id
			FOR UPDATE
		`, pgx.StrictNamedArgs{
			"provider_checkout_id": strings.TrimSpace(providerCheckoutID),
		}).Scan(
			&cs.ID, &cs.TenantID, &cs.UserID, &cs.PackSKU, &cs.CreditsMinutes, &cs.TargetPlanTier,
			&cs.AmountDecimal, &cs.Currency, &cs.Provider, &cs.ProviderCheckoutID, &cs.CheckoutURL,
			&cs.Status, &cs.ProviderEventID, &cs.PaidAt, &cs.CreatedAt, &cs.UpdatedAt,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrCheckoutSessionNotFound
			}
			return err
		}

		// Strictly idempotent: already fulfilled.
		if cs.Status == "completed" {
			return nil
		}

		var currentBalance int
		var currentPlan string
		if err := tx.QueryRow(ctx, `
			SELECT live_credit_minutes_balance, plan_tier
			FROM tenants
			WHERE id = @tenant_id
			FOR UPDATE
		`, pgx.StrictNamedArgs{"tenant_id": cs.TenantID}).Scan(&currentBalance, &currentPlan); err != nil {
			return err
		}

		newBalance := currentBalance + cs.CreditsMinutes
		nextPlan := cs.TargetPlanTier
		// Preserve center_pass or founding_pilot if purchasing a top-up credit pack.
		if cs.TargetPlanTier == model.PlanTierCreditPack &&
			(currentPlan == model.PlanTierCenterPass || currentPlan == model.PlanTierFoundingPilot) {
			nextPlan = currentPlan
		}

		if _, err := tx.Exec(ctx, `
			UPDATE tenants
			SET live_credit_minutes_balance = @balance,
			    plan_tier = @plan_tier,
			    updated_at = NOW()
			WHERE id = @tenant_id
		`, pgx.StrictNamedArgs{
			"tenant_id": cs.TenantID,
			"balance":   newBalance,
			"plan_tier": nextPlan,
		}); err != nil {
			return err
		}

		ledgerSource := model.CreditSourceBachsCreditPack
		if cs.TargetPlanTier == model.PlanTierCenterPass {
			ledgerSource = model.CreditSourceBachsCenterPass
		}
		reason := fmt.Sprintf("Bachs checkout %s (%s)", cs.ProviderCheckoutID, cs.PackSKU)

		if _, err := tx.Exec(ctx, `
			INSERT INTO tenant_credit_ledger (
				tenant_id, delta_minutes, balance_after_minutes, source,
				external_provider, external_payment_ref, reason, actor_user_id
			)
			VALUES (
				@tenant_id, @delta_minutes, @balance_after_minutes, @source,
				'bachs', @external_payment_ref, @reason, @actor_user_id
			)
		`, pgx.StrictNamedArgs{
			"tenant_id":             cs.TenantID,
			"delta_minutes":         cs.CreditsMinutes,
			"balance_after_minutes": newBalance,
			"source":                ledgerSource,
			"external_payment_ref":  cs.ProviderCheckoutID,
			"reason":                reason,
			"actor_user_id":         cs.UserID,
		}); err != nil {
			return err
		}

		var evID *string
		if trimmedEv := strings.TrimSpace(providerEventID); trimmedEv != "" {
			evID = &trimmedEv
		}

		if err := tx.QueryRow(ctx, `
			UPDATE billing_checkout_sessions
			SET status = 'completed',
			    provider_event_id = COALESCE(@provider_event_id, provider_event_id),
			    paid_at = COALESCE(paid_at, NOW()),
			    updated_at = NOW()
			WHERE id = @id
			RETURNING id, tenant_id, user_id, pack_sku, credits_minutes, target_plan_tier,
			          amount_decimal, currency, provider, provider_checkout_id, checkout_url,
			          status, provider_event_id, paid_at, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":                cs.ID,
			"provider_event_id": evID,
		}).Scan(
			&cs.ID, &cs.TenantID, &cs.UserID, &cs.PackSKU, &cs.CreditsMinutes, &cs.TargetPlanTier,
			&cs.AmountDecimal, &cs.Currency, &cs.Provider, &cs.ProviderCheckoutID, &cs.CheckoutURL,
			&cs.Status, &cs.ProviderEventID, &cs.PaidAt, &cs.CreatedAt, &cs.UpdatedAt,
		); err != nil {
			return err
		}

		newlyCredited = true
		return nil
	})
	if err != nil {
		return model.BillingCheckoutSession{}, false, err
	}
	return cs, newlyCredited, nil
}
