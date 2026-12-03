package model

import (
	"time"

	"github.com/google/uuid"
)

const (
	PackSKU25Hours          = "pack_25h"
	PackSKU100Hours         = "pack_100h"
	PackSKUCenterPassMonth  = "center_pass_monthly"

	CreditSourceFoundingPilotGrant = "founding_pilot_grant"
	CreditSourceAdminAdjustment    = "admin_adjustment"
	CreditSourceMonthlyAllowance   = "monthly_allowance"
	CreditSourceBachsCreditPack    = "bachs_credit_pack"
	CreditSourceBachsCenterPass    = "bachs_center_pass"
	CreditSourceLiveSessionUsage   = "live_session_usage"
)

// BillingPack represents a server-authoritative TutorGrid Live Credit Pack or Center Pass SKU.
// Clients select a SKU ID only; prices and credits are never accepted from the browser.
type BillingPack struct {
	SKU            string `json:"sku"`
	Name           string `json:"name"`
	Description    string `json:"description"`
	Hours          int    `json:"hours"`
	CreditsMinutes int    `json:"credits_minutes"`
	AmountDecimal  string `json:"amount_decimal"`
	Currency       string `json:"currency"`
	TargetPlanTier string `json:"target_plan_tier"`
	LedgerSource   string `json:"-"`
	Badge          string `json:"badge,omitempty"`
}

var BillingPackCatalog = []BillingPack{
	{
		SKU:            PackSKU25Hours,
		Name:           "25 Live Teaching Hours",
		Description:    "Rollover live audio/video credits with zero monthly lock-in. Pooled across your workspace.",
		Hours:          25,
		CreditsMinutes: 1500,
		AmountDecimal:  "12.00",
		Currency:       "USD",
		TargetPlanTier: PlanTierCreditPack,
		LedgerSource:   CreditSourceBachsCreditPack,
		Badge:          "Rollover Pack",
	},
	{
		SKU:            PackSKU100Hours,
		Name:           "100 Live Teaching Hours",
		Description:    "Best value for busy tutors & small teams. Pooled across unlimited teachers with zero per-seat tax.",
		Hours:          100,
		CreditsMinutes: 6000,
		AmountDecimal:  "39.00",
		Currency:       "USD",
		TargetPlanTier: PlanTierCreditPack,
		LedgerSource:   CreditSourceBachsCreditPack,
		Badge:          "Most Popular",
	},
	{
		SKU:            PackSKUCenterPassMonth,
		Name:           "Tutoring Center & School Pass",
		Description:    "500 pooled live teaching hours + Center Pass workspace tier for daily multi-teacher delivery.",
		Hours:          500,
		CreditsMinutes: 30000,
		AmountDecimal:  "99.00",
		Currency:       "USD",
		TargetPlanTier: PlanTierCenterPass,
		LedgerSource:   CreditSourceBachsCenterPass,
		Badge:          "Teams & Schools",
	},
}

func LookupBillingPack(sku string) (BillingPack, bool) {
	for _, p := range BillingPackCatalog {
		if p.SKU == sku {
			return p, true
		}
	}
	return BillingPack{}, false
}

type BillingCheckoutSession struct {
	ID                 uuid.UUID  `json:"id"`
	TenantID           uuid.UUID  `json:"tenant_id"`
	UserID             *uuid.UUID `json:"user_id,omitempty"`
	PackSKU            string     `json:"pack_sku"`
	CreditsMinutes     int        `json:"credits_minutes"`
	TargetPlanTier     string     `json:"target_plan_tier"`
	AmountDecimal      string     `json:"amount_decimal"`
	Currency           string     `json:"currency"`
	Provider           string     `json:"provider"`
	ProviderCheckoutID string     `json:"provider_checkout_id"`
	CheckoutURL        string     `json:"checkout_url"`
	Status             string     `json:"status"`
	ProviderEventID    *string    `json:"provider_event_id,omitempty"`
	PaidAt             *time.Time `json:"paid_at,omitempty"`
	CreatedAt          time.Time  `json:"created_at"`
	UpdatedAt          time.Time  `json:"updated_at"`
}

type TenantBillingSummary struct {
	TenantID                 uuid.UUID                `json:"tenant_id"`
	TenantName               string                   `json:"tenant_name"`
	TenantStatus             string                   `json:"tenant_status"`
	PlanTier                 string                   `json:"plan_tier"`
	LiveCreditMinutesBalance int                      `json:"live_credit_minutes_balance"`
	BachsConfigured          bool                     `json:"bachs_configured"`
	BachsMode                string                   `json:"bachs_mode"`
	Catalog                  []BillingPack            `json:"catalog"`
	RecentCheckouts          []BillingCheckoutSession `json:"recent_checkouts"`
	CreditLedger             []CreditLedgerEntry      `json:"credit_ledger"`
}
