import { API_URL } from "@/config/env";
import { AuthApiError } from "@/lib/auth";
import type { CreditLedgerEntry, PlanTier, TenantStatus } from "@/lib/admin";

export interface BillingPack {
  sku: "pack_25h" | "pack_100h" | "center_pass_monthly";
  name: string;
  description: string;
  hours: number;
  credits_minutes: number;
  amount_decimal: string;
  currency: string;
  target_plan_tier: PlanTier;
  badge?: string;
}

export interface BillingCheckoutSession {
  id: string;
  tenant_id: string;
  user_id?: string | null;
  pack_sku: string;
  credits_minutes: number;
  target_plan_tier: PlanTier;
  amount_decimal: string;
  currency: string;
  provider: string;
  provider_checkout_id: string;
  checkout_url: string;
  status: "open" | "completed" | "expired" | "cancelled";
  provider_event_id?: string | null;
  paid_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TenantBillingSummary {
  tenant_id: string;
  tenant_name: string;
  tenant_status: TenantStatus;
  plan_tier: PlanTier;
  live_credit_minutes_balance: number;
  bachs_configured: boolean;
  bachs_mode: string;
  catalog: BillingPack[];
  recent_checkouts: BillingCheckoutSession[];
  credit_ledger: CreditLedgerEntry[];
}

async function requestBillingJSON<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    ...init,
  });

  const payload = (await response.json().catch(() => ({}))) as T & {
    code?: string;
    message?: string;
    error?: { code?: string; message?: string };
  };

  if (!response.ok) {
    throw new AuthApiError(
      response.status,
      payload.error?.code ?? payload.code ?? "REQUEST_FAILED",
      payload.error?.message ?? payload.message ?? `Request failed (HTTP ${response.status})`,
    );
  }
  return payload;
}

export function fetchBillingSummary(): Promise<{ billing: TenantBillingSummary }> {
  return requestBillingJSON("/api/v1/billing/summary");
}

export function createBachsCheckout(
  pack_sku: BillingPack["sku"],
): Promise<{ checkout: BillingCheckoutSession }> {
  return requestBillingJSON("/api/v1/billing/checkout", {
    method: "POST",
    body: JSON.stringify({ pack_sku }),
  });
}

export function verifyBachsCheckout(checkoutId: string): Promise<{
  checkout: BillingCheckoutSession;
  newly_credited: boolean;
  status: "completed" | "pending";
}> {
  return requestBillingJSON(`/api/v1/billing/checkout/${encodeURIComponent(checkoutId)}/verify`, {
    method: "POST",
  });
}

export function formatMinutesAsHours(minutes: number): string {
  const hrs = minutes / 60;
  if (Number.isInteger(hrs)) {
    return `${hrs} hr${hrs === 1 ? "" : "s"}`;
  }
  return `${hrs.toFixed(1)} hrs`;
}
