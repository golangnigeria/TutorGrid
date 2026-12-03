import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { AuthApiError } from "@/lib/auth";
import {
  createBachsCheckout,
  fetchBillingSummary,
  formatMinutesAsHours,
  verifyBachsCheckout,
  type BillingPack,
  type TenantBillingSummary,
} from "@/lib/billing";

interface WorkspaceBillingCardProps {
  tenantId: string;
  isAdmin: boolean;
  onRefreshMe: () => Promise<void>;
}

function planBadge(tier: string): { label: string; className: string } {
  switch (tier) {
    case "founding_pilot":
      return {
        label: "Founding Pilot",
        className: "border-[#D6C29F]/45 bg-[#D6C29F]/14 text-[#D6C29F]",
      };
    case "center_pass":
      return {
        label: "Center Pass",
        className: "border-[#8FAF94]/45 bg-[#8FAF94]/16 text-[#8FAF94]",
      };
    case "credit_pack":
      return {
        label: "Live Credit Pack",
        className: "border-[#8FAF94]/35 bg-[#8FAF94]/12 text-[#8FAF94]",
      };
    default:
      return {
        label: "Starter (Free Forever)",
        className: "border-[#F3F0E8]/18 bg-[#222B24] text-[#E3E1D8]",
      };
  }
}

export function WorkspaceBillingCard({
  tenantId,
  isAdmin,
  onRefreshMe,
}: WorkspaceBillingCardProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [summary, setSummary] = useState<TenantBillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [purchasingSku, setPurchasingSku] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const verifiedCheckoutRef = useRef<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchBillingSummary();
      setSummary(res.billing);
    } catch (err) {
      setErrorMsg(
        err instanceof AuthApiError ? err.message : "Unable to load workspace credits.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [tenantId, loadSummary]);

  // Automatic server-side verification when returning from Bachs checkout (?billing=success&checkout_id=...)
  const returnCheckoutId = searchParams.get("checkout_id");
  const billingState = searchParams.get("billing");
  useEffect(() => {
    if (
      billingState !== "success" ||
      !returnCheckoutId ||
      !isAdmin ||
      verifiedCheckoutRef.current === returnCheckoutId
    ) {
      return;
    }
    verifiedCheckoutRef.current = returnCheckoutId;
    setVerifying(true);
    void (async () => {
      try {
        const res = await verifyBachsCheckout(returnCheckoutId);
        if (res.status === "completed") {
          toast.success(
            res.newly_credited
              ? "Live teaching credits added to your workspace!"
              : "Payment already verified and credited.",
          );
          await Promise.all([loadSummary(), onRefreshMe()]);
        } else {
          toast.info("Payment is still confirming with Bachs — check back shortly.");
        }
      } catch (err) {
        toast.error(
          err instanceof AuthApiError
            ? err.message
            : "Could not confirm Bachs payment yet.",
        );
      } finally {
        setVerifying(false);
        const next = new URLSearchParams(searchParams);
        next.delete("billing");
        next.delete("checkout_id");
        setSearchParams(next, { replace: true });
      }
    })();
  }, [billingState, returnCheckoutId, isAdmin, loadSummary, onRefreshMe, searchParams, setSearchParams]);

  const handleBuyPack = async (sku: BillingPack["sku"]) => {
    setPurchasingSku(sku);
    try {
      const { checkout } = await createBachsCheckout(sku);
      toast.info("Opening Bachs secure checkout...");
      window.location.assign(checkout.checkout_url);
    } catch (err) {
      setPurchasingSku(null);
      toast.error(
        err instanceof AuthApiError
          ? err.message
          : "Unable to create Bachs checkout session.",
      );
    }
  };

  if (loading && !summary) {
    return (
      <div className="p-5 sm:p-6">
        <p className="text-xs text-[#A6B0A8]">Loading workspace plan &amp; live credits...</p>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="p-5 sm:p-6">
        <p className="rounded-xl border border-[#D97373]/40 bg-[#101411]/85 px-3.5 py-2.5 text-xs text-[#F4C2C2]">
          {errorMsg}
        </p>
      </div>
    );
  }

  if (!summary) return null;

  const badge = planBadge(summary.plan_tier);

  return (
    <div className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[#F3F0E8]">
              Plan &amp; Live Teaching Credits
            </h2>
            <span
              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${badge.className}`}
            >
              {badge.label}
            </span>
            {summary.bachs_configured && (
              <span className="rounded-full border border-[#F3F0E8]/14 bg-[#101411]/80 px-2 py-0.5 font-mono text-[10px] text-[#A6B0A8]">
                Bachs · {summary.bachs_mode}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#A6B0A8]">
            Lesson Studio, Whiteboard prep, and async games are free forever. Live credits pool
            across every teacher in this workspace with zero per-seat fees.
          </p>
        </div>

        <div className="rounded-xl border border-[#8FAF94]/35 bg-[#101411]/80 px-4 py-2.5 text-right">
          <p className="flex items-center justify-end gap-1.5 text-[10px] font-semibold tracking-wider text-[#8FAF94] uppercase">
            <Clock className="h-3 w-3" aria-hidden="true" />
            Available Live Credits
          </p>
          <p className="mt-0.5 font-display text-xl font-semibold text-[#F3F0E8]">
            {formatMinutesAsHours(summary.live_credit_minutes_balance)}
            <span className="ml-1.5 font-sans text-xs font-normal text-[#A6B0A8]">
              ({summary.live_credit_minutes_balance.toLocaleString()} mins)
            </span>
          </p>
        </div>
      </div>

      {verifying && (
        <div className="flex items-center gap-2 rounded-xl border border-[#8FAF94]/35 bg-[#8FAF94]/10 px-3.5 py-2.5 text-xs text-[#F3F0E8]">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#8FAF94]" aria-hidden="true" />
          Verifying your Bachs checkout payment...
        </div>
      )}

      {/* Pack Purchase Grid */}
      {isAdmin ? (
        <div className="grid gap-3 md:grid-cols-3">
          {summary.catalog.map((pack) => (
            <div
              key={pack.sku}
              className="flex flex-col justify-between rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/70 p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F3F0E8]">{pack.name}</span>
                  {pack.badge && (
                    <span className="rounded-full bg-[#D6C29F]/14 px-2 py-0.5 text-[9px] font-semibold text-[#D6C29F]">
                      {pack.badge}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 font-display text-lg font-semibold text-[#8FAF94]">
                  ${pack.amount_decimal}{" "}
                  <span className="font-sans text-[11px] font-normal text-[#A6B0A8]">
                    {pack.currency}
                  </span>
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#A6B0A8]">
                  {pack.description}
                </p>
              </div>
              <button
                type="button"
                disabled={purchasingSku !== null || !summary.bachs_configured}
                onClick={() => void handleBuyPack(pack.sku)}
                className="mt-3 inline-flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#8FAF94] px-3 py-1.5 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                {purchasingSku === pack.sku
                  ? "Redirecting..."
                  : summary.bachs_configured
                    ? "Buy via Bachs"
                    : "Bachs Not Configured"}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/60 px-3.5 py-2.5 text-xs text-[#A6B0A8]">
          Workspace admins can top up rollover Live Credit Packs via Bachs checkout.{" "}
          <Link to="/pricing" className="text-[#8FAF94] underline">
            View pricing tiers
          </Link>
          .
        </p>
      )}

      {/* Credit Ledger History */}
      <div>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold tracking-wider text-[#D6C29F] uppercase">
            Credit Ledger History
          </h3>
          <Link
            to="/contact?type=founding_pilot"
            className="inline-flex items-center gap-1 text-[11px] text-[#8FAF94] hover:underline"
          >
            Request Founding Pilot Grant
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        {summary.credit_ledger.length === 0 ? (
          <p className="mt-2 rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/55 px-3.5 py-3 text-xs text-[#7E8A80]">
            No credit transactions yet. Your workspace includes 300 starter live minutes (5 hrs).
          </p>
        ) : (
          <div className="mt-2 divide-y divide-[#F3F0E8]/10 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/65">
            {summary.credit_ledger.slice(0, 8).map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#8FAF94]" aria-hidden="true" />
                    <span className="truncate font-medium text-[#F3F0E8]">{entry.reason}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#7E8A80]">
                    {entry.source.replace(/_/g, " ")} ·{" "}
                    {new Date(entry.created_at).toLocaleString()}
                  </p>
                </div>
                <div className="text-right">
                  <span
                    className={`font-mono font-semibold ${
                      entry.delta_minutes > 0 ? "text-[#8FAF94]" : "text-[#F4C2C2]"
                    }`}
                  >
                    {entry.delta_minutes > 0 ? "+" : ""}
                    {entry.delta_minutes} mins
                  </span>
                  <p className="text-[10px] text-[#7E8A80]">
                    Bal: {entry.balance_after_minutes.toLocaleString()}m
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
