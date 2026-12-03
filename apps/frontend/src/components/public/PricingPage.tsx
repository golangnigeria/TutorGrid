import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowRight,
  Check,
  Clock,
  CreditCard,
  Globe,
  ShieldCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { AuthApiError, type MeResponse } from "@/lib/auth";
import { createBachsCheckout, type BillingPack } from "@/lib/billing";
import { PublicFooter } from "@/components/public/PublicFooter";

interface PricingPageProps {
  me?: MeResponse | null;
}

const CREDIT_PACKS: Array<{
  sku: BillingPack["sku"];
  name: string;
  price: string;
  unit: string;
  badge: string;
  highlight?: boolean;
  description: string;
  features: string[];
}> = [
  {
    sku: "pack_25h",
    name: "25 Live Teaching Hours",
    price: "$12",
    unit: "one-time · rollover",
    badge: "Solo & Part-Time Tutors",
    description:
      "Top up only when you teach live. Credits never force a monthly subscription and pool across your workspace.",
    features: [
      "1,500 live audio/video teaching minutes",
      "Zero monthly lock-in — keep credits across breaks",
      "Full 5-type Activity & Game Engine included",
      "Pay via Card, Bank Transfer, Mobile Money or Stablecoin",
    ],
  },
  {
    sku: "pack_100h",
    name: "100 Live Teaching Hours",
    price: "$39",
    unit: "one-time · rollover",
    badge: "Most Popular",
    highlight: true,
    description:
      "Built for busy tutors and small teams. One pooled credit balance shared across unlimited teachers.",
    features: [
      "6,000 live audio/video teaching minutes",
      "Zero per-seat tax — invite unlimited teachers",
      "Shared workspace lesson, board & activity library",
      "Automatic Bachs receipt & workspace credit ledger",
    ],
  },
  {
    sku: "center_pass_monthly",
    name: "Tutoring Center & School Pass",
    price: "$99",
    unit: "500 pooled hours · Center tier",
    badge: "High-Volume Teams",
    description:
      "Predictable high-volume capacity for daily multi-teacher cohorts, academies, and online tutoring centers.",
    features: [
      "30,000 pooled live teaching minutes (500 hrs)",
      "Center Pass workspace tier & shared curriculum controls",
      "Cloudmersive malware scanning & tenant-isolated storage",
      "Eligible for Founding Pilot 50% lifetime rate lock",
    ],
  },
];

const FAQ_ITEMS = [
  {
    q: "What is genuinely free forever on TutorGrid?",
    a: "Lesson Studio authoring, multi-page Whiteboard preparation, reusable templates, async/standalone educational activities, and 5 free starter live teaching hours (300 minutes) when you create your workspace.",
  },
  {
    q: "Why rollover Live Credits instead of per-seat subscriptions?",
    a: "Most tutoring platforms charge $20–$30/month per teacher seat — even for part-time tutors who only teach 3 hours a week or during school holidays. TutorGrid lets you invite your whole teaching team for free and pool live credits across everyone.",
  },
  {
    q: "Which payment methods are supported?",
    a: "Checkout is powered by Bachs (bachs.io), supporting global Visa/Mastercard, local bank transfers, African mobile money wallets (M-Pesa, MTN MoMo, and more), and stablecoins (USDC/USDT).",
  },
  {
    q: "How does the Founding Educator & Center Pilot work?",
    a: "Early educators and tutoring centers who apply via our Contact page receive bonus Founding Pilot live teaching credits, direct onboarding, and a permanent Founding Member rate lock.",
  },
];

export function PricingPage({ me }: PricingPageProps) {
  const [searchParams] = useSearchParams();
  const billingStatus = searchParams.get("billing");
  const [pendingSku, setPendingSku] = useState<string | null>(null);

  const activeMembership = me?.memberships.find((m) => m.tenant_id === me.active_tenant_id) ?? null;
  const canPurchase =
    activeMembership !== null &&
    (activeMembership.role === "org_admin" || activeMembership.role === "platform_admin");

  const handleCheckout = async (sku: BillingPack["sku"]) => {
    setPendingSku(sku);
    try {
      const { checkout } = await createBachsCheckout(sku);
      toast.info("Redirecting to Bachs secure checkout...");
      window.location.assign(checkout.checkout_url);
    } catch (err) {
      setPendingSku(null);
      toast.error(
        err instanceof AuthApiError
          ? err.message
          : "Unable to start Bachs checkout right now. You can also request Founding Pilot credits.",
      );
    }
  };

  return (
    <div className="space-y-8 py-4 sm:py-6">
      {billingStatus === "cancelled" && (
        <div className="rounded-2xl border border-[#D6C29F]/35 bg-[#181F1A]/86 px-4 py-3 text-xs text-[#D6C29F] backdrop-blur-md">
          Checkout was cancelled — no charges were made. You can resume anytime or apply for
          Founding Pilot credits below.
        </div>
      )}

      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/86 p-6 backdrop-blur-md sm:p-8"
      >
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D6C29F]/35 bg-[#D6C29F]/12 px-3 py-1 text-xs font-medium text-[#D6C29F]">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Anti-Subscription Pricing · Author Free Forever
        </span>
        <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-[#F3F0E8] sm:text-4xl">
          Pay only when you teach live. Zero per-seat tax.
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#A6B0A8] sm:text-base">
          Build unlimited lessons, whiteboards, and interactive games for free. Every new workspace
          starts with <strong className="text-[#F3F0E8]">5 free live teaching hours</strong> (300
          minutes). Top up rollover Live Credit Packs whenever you need more — pooled across your
          entire team.
        </p>

        {/* Free Starter Strip */}
        <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#8FAF94]/30 bg-[#101411]/75 p-4 sm:flex-row sm:items-center sm:p-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-lg font-semibold text-[#F3F0E8]">
                Starter Workspace
              </span>
              <span className="rounded-full bg-[#8FAF94]/18 px-2.5 py-0.5 text-[11px] font-semibold text-[#8FAF94]">
                $0 Forever
              </span>
            </div>
            <p className="mt-1 text-xs text-[#A6B0A8]">
              Unlimited Lesson Studio &amp; Whiteboard prep · 5 free starter live teaching hours ·
              All 5 Activity types · Google &amp; GitHub sign-in
            </p>
          </div>
          <Link
            to={me ? "/dashboard" : "/sign-in"}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8]"
          >
            {me ? "Open Workspace" : "Start Free Now"}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </motion.section>

      {/* Paid Credit Packs & Center Pass */}
      <section className="grid gap-5 lg:grid-cols-3">
        {CREDIT_PACKS.map((pack) => (
          <div
            key={pack.sku}
            className={`flex flex-col justify-between rounded-2xl border p-6 backdrop-blur-md ${
              pack.highlight
                ? "border-[#8FAF94]/45 bg-[#181F1A]/92"
                : "border-[#F3F0E8]/14 bg-[#181F1A]/84"
            }`}
          >
            <div>
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  pack.highlight
                    ? "border border-[#8FAF94]/40 bg-[#8FAF94]/16 text-[#8FAF94]"
                    : "border border-[#D6C29F]/30 bg-[#D6C29F]/10 text-[#D6C29F]"
                }`}
              >
                {pack.badge}
              </span>
              <h2 className="mt-3 font-display text-xl font-semibold text-[#F3F0E8]">
                {pack.name}
              </h2>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-display text-3xl font-semibold text-[#F3F0E8]">
                  {pack.price}
                </span>
                <span className="text-xs text-[#A6B0A8]">USD · {pack.unit}</span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-[#A6B0A8]">{pack.description}</p>

              <ul className="mt-5 space-y-2.5 text-xs text-[#E3E1D8]">
                {pack.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8FAF94]" aria-hidden="true" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 space-y-2">
              {canPurchase ? (
                <button
                  type="button"
                  disabled={pendingSku !== null}
                  onClick={() => void handleCheckout(pack.sku)}
                  className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                    pack.highlight
                      ? "bg-[#8FAF94] text-[#101411] hover:bg-[#A3C2A8]"
                      : "border border-[#F3F0E8]/18 bg-[#222B24] text-[#F3F0E8] hover:border-[#D6C29F]/45"
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                  {pendingSku === pack.sku
                    ? "Opening Bachs Checkout..."
                    : "Buy with Bachs Checkout"}
                </button>
              ) : me ? (
                <Link
                  to="/settings"
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#F3F0E8]/18 bg-[#222B24] px-4 py-2.5 text-xs font-medium text-[#F3F0E8] transition-colors hover:border-[#D6C29F]/45"
                >
                  Manage Workspace Billing in Settings
                </Link>
              ) : (
                <Link
                  to="/sign-in?next=/pricing"
                  className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors ${
                    pack.highlight
                      ? "bg-[#8FAF94] text-[#101411] hover:bg-[#A3C2A8]"
                      : "border border-[#F3F0E8]/18 bg-[#222B24] text-[#F3F0E8] hover:border-[#D6C29F]/45"
                  }`}
                >
                  Sign in to Purchase
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* Founding Pilot + Global Payments Banner */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[#D6C29F]/30 bg-[#181F1A]/86 p-6 backdrop-blur-md">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#D6C29F]">
            <Users className="h-4 w-4" aria-hidden="true" />
            Founding Educator &amp; Center Pilot
          </div>
          <h3 className="mt-2 font-display text-lg font-semibold text-[#F3F0E8]">
            Apply for bonus Founding Pilot credits
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[#A6B0A8]">
            Active tutors, schools, and tutoring centers joining our early cohort receive bonus live
            teaching hours directly in their workspace plus a permanent Founding Member rate lock.
          </p>
          <Link
            to="/contact?type=founding_pilot"
            className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#D6C29F] px-4 py-2 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#E2D1B4]"
          >
            Apply for Founding Pilot
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/86 p-6 backdrop-blur-md">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#8FAF94]">
            <Globe className="h-4 w-4" aria-hidden="true" />
            Global &amp; Local Multi-Currency Checkout
          </div>
          <h3 className="mt-2 font-display text-lg font-semibold text-[#F3F0E8]">
            Powered by Bachs (bachs.io)
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[#A6B0A8]">
            Accepts international Visa/Mastercard, local Nigerian bank transfers &amp; virtual
            accounts, African mobile money wallets (M-Pesa, MTN MoMo, Airtel Money), and USDT/USDC —
            with idempotent server-verified credit fulfillment.
          </p>
          <div className="mt-4 inline-flex items-center gap-1.5 text-xs text-[#A6B0A8]">
            <ShieldCheck className="h-4 w-4 text-[#8FAF94]" aria-hidden="true" />
            HMAC-SHA256 verified webhooks · Append-only credit ledger
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-6 backdrop-blur-md">
        <h2 className="font-display text-xl font-semibold text-[#F3F0E8]">
          Frequently Asked Questions
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {FAQ_ITEMS.map((item) => (
            <div
              key={item.q}
              className="rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/65 p-4"
            >
              <h3 className="text-sm font-semibold text-[#F3F0E8]">{item.q}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A6B0A8]">{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
