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
      "Zero monthly lock-in. Keep credits across breaks",
      "Full 5-type Activity & Game Engine included",
      "Card, Bank Transfer, Mobile Money & Stablecoins",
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
      "Built for active tutors and small teams. One pooled credit balance shared across unlimited teachers.",
    features: [
      "6,000 live audio/video teaching minutes",
      "Zero per-seat tax. Invite unlimited teachers",
      "Shared workspace lesson, board & activity library",
      "Instant Bachs receipt & workspace credit ledger",
    ],
  },
  {
    sku: "center_pass_monthly",
    name: "Tutoring Center & School Pass",
    price: "$99",
    unit: "500 pooled hours · Center tier",
    badge: "Teams & Schools",
    description:
      "High-volume capacity for daily multi-teacher cohorts, academies, and online tutoring organizations.",
    features: [
      "30,000 pooled live teaching minutes (500 hrs)",
      "Center Pass workspace tier & shared curriculum controls",
      "Automated malware scanning & isolated workspace storage",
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
    a: "Most platforms charge $20–$30/month per teacher seat, even for part-time tutors teaching 3 hours a week or during holidays. TutorGrid lets you invite your whole teaching team for free and pool live credits across everyone.",
  },
  {
    q: "Which payment methods are supported?",
    a: "Checkout is powered by Bachs (bachs.io), supporting global Visa/Mastercard, local bank transfers, African mobile money wallets (M-Pesa, MTN MoMo, Airtel Money), and stablecoins (USDC/USDT).",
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
          : "Unable to start Bachs checkout right now. You can also apply for Founding Pilot credits.",
      );
    }
  };

  return (
    <div className="tg-grid-bg">
      <div className="mx-auto max-w-6xl space-y-10 px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        {billingStatus === "cancelled" && (
          <div className="rounded-xl border border-ochre/35 bg-card px-4 py-3 text-sm text-ochre">
            Checkout was cancelled and no charges were made. You can resume anytime or apply for
            Founding Pilot credits below.
          </div>
        )}

        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-3xl"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Author Free Forever · Zero Per-Seat Tax
          </span>
          <h1 className="mt-4 font-display text-4xl font-extrabold tracking-[-0.03em] text-foreground sm:text-5xl">
            Pay only when you teach live.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Build unlimited lessons, whiteboards, and interactive games for free. Every new
            workspace starts with <strong className="text-foreground">5 free live teaching hours</strong>{" "}
            (300 minutes). Top up rollover Live Credit Packs whenever you need more, pooled across
            your whole team.
          </p>
        </motion.section>

        {/* Free Starter Banner */}
        <section className="tg-card flex flex-col items-start justify-between gap-4 rounded-2xl border-primary/30 p-6 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-lg font-bold text-foreground">Starter Workspace</h2>
              <span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-xs font-semibold text-accent-foreground">
                $0 Forever
              </span>
            </div>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Unlimited Lesson Studio &amp; Whiteboard prep · 5 free starter live hours · All 5
              Activity templates · Google &amp; GitHub sign-in
            </p>
          </div>
          <Link
            to={me ? "/dashboard" : "/sign-in"}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-92"
          >
            {me ? "Open Workspace" : "Start Free Now"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>

        {/* Paid Credit Packs */}
        <section className="grid gap-6 lg:grid-cols-3">
          {CREDIT_PACKS.map((pack) => (
            <div
              key={pack.sku}
              className={`tg-card flex flex-col justify-between rounded-2xl p-6 sm:p-7 ${
                pack.highlight ? "ring-2 ring-primary" : ""
              }`}
            >
              <div>
                <span
                  className={`inline-flex rounded-full px-3 py-0.5 text-xs font-semibold ${
                    pack.highlight
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {pack.badge}
                </span>
                <h2 className="mt-4 font-display text-xl font-bold text-foreground">{pack.name}</h2>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-display text-4xl font-extrabold tracking-tight text-foreground">
                    {pack.price}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    USD · {pack.unit}
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  {pack.description}
                </p>

                <ul className="mt-6 space-y-2.5 text-sm text-foreground">
                  {pack.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-7">
                {canPurchase ? (
                  <button
                    type="button"
                    disabled={pendingSku !== null}
                    onClick={() => void handleCheckout(pack.sku)}
                    className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-55 ${
                      pack.highlight
                        ? "bg-primary text-primary-foreground hover:opacity-92"
                        : "border border-border bg-background text-foreground hover:bg-muted"
                    }`}
                  >
                    <CreditCard className="h-4 w-4" aria-hidden="true" />
                    {pendingSku === pack.sku
                      ? "Opening Bachs Checkout..."
                      : "Buy with Bachs Checkout"}
                  </button>
                ) : me ? (
                  <Link
                    to="/settings"
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-muted"
                  >
                    Manage Workspace Billing
                  </Link>
                ) : (
                  <Link
                    to="/sign-in?next=/pricing"
                    className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity ${
                      pack.highlight
                        ? "bg-primary text-primary-foreground hover:opacity-92"
                        : "border border-border bg-background text-foreground hover:bg-muted"
                    }`}
                  >
                    Sign in to Purchase
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>
          ))}
        </section>

        {/* Founding Pilot + Global Payments */}
        <section className="grid gap-6 md:grid-cols-2">
          <div className="tg-card rounded-2xl border-ochre/35 p-6 sm:p-7">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-ochre uppercase">
              <Users className="h-4 w-4" aria-hidden="true" />
              Founding Educator &amp; Center Pilot
            </div>
            <h3 className="mt-2 font-display text-xl font-bold text-foreground">
              Apply for bonus Founding Pilot credits
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Active tutors, schools, and tutoring centers joining our early cohort receive bonus
              live teaching hours directly in their workspace plus a permanent Founding Member rate
              lock.
            </p>
            <Link
              to="/contact?type=founding_pilot"
              className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-xl bg-ochre px-4 py-2 text-sm font-semibold text-ochre-foreground transition-opacity hover:opacity-92"
            >
              Apply for Founding Pilot
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="tg-card rounded-2xl p-6 sm:p-7">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-primary uppercase">
              <Globe className="h-4 w-4" aria-hidden="true" />
              Global &amp; Local Multi-Currency Checkout
            </div>
            <h3 className="mt-2 font-display text-xl font-bold text-foreground">
              Powered by Bachs (bachs.io)
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Accepts international Visa/Mastercard, Nigerian bank transfers &amp; virtual accounts,
              African mobile money wallets (M-Pesa, MTN MoMo, Airtel Money), and USDT/USDC, with
              idempotent server-verified credit fulfillment.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              Signed webhooks · Append-only workspace credit ledger
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="tg-card rounded-2xl p-6 sm:p-8">
          <h2 className="font-display text-2xl font-bold text-foreground">
            Frequently Asked Questions
          </h2>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            {FAQ_ITEMS.map((item) => (
              <div key={item.q} className="space-y-1.5">
                <h3 className="text-sm font-semibold text-foreground">{item.q}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{item.a}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <PublicFooter />
    </div>
  );
}
