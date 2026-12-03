import { Link } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  Gamepad2,
  PenTool,
  ShieldCheck,
  Users,
  Video,
} from "lucide-react";
import { EngineWalkthroughPlayer } from "@/components/public/HeroProductStage";
import { PublicFooter } from "@/components/public/PublicFooter";

const REPLACED_STACK = [
  {
    replaces: "Replaces Zoom / Meet",
    engine: "Built-in Live Audio & Video",
    icon: Video,
    summary: "Teach live on the same screen as your board, with no meeting links or tab switching.",
  },
  {
    replaces: "Replaces Miro / Jamboard",
    engine: "Educational Whiteboard",
    icon: PenTool,
    summary: "Multi-page graph & chalkboard surfaces with STEM equations, geometry tools, and 6 learner modes.",
  },
  {
    replaces: "Replaces Kahoot / Quizizz",
    engine: "5-Type Activity & Game Engine",
    icon: Gamepad2,
    summary: "Launch Mastery Summit, Team Battle, matching, sorting, and quizzes right inside your lesson.",
  },
  {
    replaces: "Replaces Google Docs / Slides",
    engine: "Versioned Lesson Studio",
    icon: BookOpen,
    summary: "Build reusable Pre-K–12 lessons with private teacher notes and safe immutable snapshots.",
  },
];

export function HomePage() {
  return (
    <div className="tg-grid-bg">
      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 sm:pt-16 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <motion.span
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground"
          >
            <span className="h-2 w-2 rounded-full bg-primary" />
            Pre-K through Grade 12 · Author Free Forever
          </motion.span>

          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="mt-6 font-display text-4xl leading-[1.1] font-extrabold tracking-[-0.03em] text-foreground sm:text-6xl"
          >
            One calm classroom for{" "}
            <span className="relative inline-block text-primary">
              real teaching.
              {/* Original hand-drawn chalk/pen underline motif */}
              <svg
                viewBox="0 0 240 14"
                fill="none"
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-1.5 left-0 w-full"
              >
                <path
                  d="M3 10.5C58 4 176 3.5 237 9.5"
                  stroke="var(--ochre)"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08, duration: 0.35 }}
            className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg"
          >
            Stop duct-taping Zoom, Miro, Kahoot, and Google Docs together. TutorGrid brings
            structured lessons, a collaborative educational whiteboard, interactive classroom games,
            and live audio/video into one workspace, with zero per-seat subscription tax.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.14, duration: 0.3 }}
            className="mt-8 flex flex-wrap items-center justify-center gap-3"
          >
            <Link
              to="/sign-in"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-92"
            >
              Start Teaching Free
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/pricing"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
            >
              See Live Credit Pricing
            </Link>
          </motion.div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              5 Free Starter Live Hours Included
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Unlimited Teachers Per Workspace
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              No Credit Card Required
            </span>
          </div>
        </div>

        {/* Engine 01: Full-Width Animated Whiteboard Studio Showcase */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18, duration: 0.4 }}
          className="mt-12"
        >
          <EngineWalkthroughPlayer engine="whiteboard" />
        </motion.div>
      </section>

      {/* Engine 02: Dedicated Lesson Studio Section */}
      <section className="border-y border-border bg-card py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold tracking-wider text-primary uppercase">
              Engine 02 · Lesson Studio
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-[-0.025em] text-foreground">
              Structure Pre-K to Grade 12 lessons with safe immutable snapshots.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Author reusable two-level outlines with formatted math, worked examples, private teacher
              notes, and scanned PDF references. Publish v1/v2 snapshots so live classes never
              overwrite your master curriculum.
            </p>
          </div>
          <div className="mt-8">
            <EngineWalkthroughPlayer engine="lesson" />
          </div>
        </div>
      </section>

      {/* Engine 03: Dedicated Activity & Game Arena Section */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-semibold tracking-wider text-ochre uppercase">
            Engine 03 · Activity &amp; Game Engine
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-[-0.025em] text-foreground">
            Turn mastery checks into live classroom games in one click.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Run Mastery Summit climbs, Team Battles, matching, sorting, and fill-in-the-blank
            rounds with server-validated scoring and instant 6-character join codes.
          </p>
        </div>
        <div className="mt-8">
          <EngineWalkthroughPlayer engine="game" />
        </div>
      </section>

      {/* Replaces 4 Disconnected Tools */}
      <section className="border-y border-border bg-card py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold tracking-wider text-primary uppercase">
              Four Integrated Teaching Engines
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-[-0.025em] text-foreground">
              Everything happens in one tab, built strictly for teaching.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Independent tutors and schools waste 10 minutes every session juggling links and
              re-sharing screens. TutorGrid keeps your curriculum, board, games, and video in sync.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {REPLACED_STACK.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.engine}
                  className="flex flex-col justify-between rounded-2xl border border-border bg-background p-5"
                >
                  <div>
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-primary">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="mt-4 font-mono text-[11px] font-semibold text-ochre uppercase">
                      {item.replaces}
                    </p>
                    <h3 className="mt-1 font-display text-base font-bold text-foreground">
                      {item.engine}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {item.summary}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-8">
            <Link
              to="/product"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              Explore all 4 engines in detail
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* Anti-Subscription Pricing & Founding Pilot Split */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="tg-card flex flex-col justify-between rounded-2xl p-7">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Zero Subscription Fatigue
              </div>
              <h2 className="mt-4 font-display text-2xl font-bold tracking-[-0.02em] text-foreground">
                Author free forever. Top up rollover credits only when you teach live.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Stop paying monthly per-seat subscriptions during school holidays or slow weeks.
                Lesson prep and async practice are free forever, every workspace starts with 5 free
                live hours, and rollover credit packs pool across your entire team.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/pricing"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-92"
              >
                Explore Live Credit Packs
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/security"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                Classroom Safety
              </Link>
            </div>
          </div>

          <div className="tg-card flex flex-col justify-between rounded-2xl border-ochre/35 p-7">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-ochre/12 px-3 py-1 text-xs font-semibold text-ochre">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                Founding Educator &amp; Center Pilot
              </div>
              <h2 className="mt-4 font-display text-2xl font-bold tracking-[-0.02em] text-foreground">
                Teaching daily or running a tutoring center?
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Join our Founding Pilot cohort to receive bonus live teaching credits directly in
                your workspace, hands-on onboarding with our team, and a permanent Founding Member
                rate lock for your organization.
              </p>
            </div>
            <div className="mt-6">
              <Link
                to="/contact?type=founding_pilot"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-ochre px-5 py-2.5 text-sm font-semibold text-ochre-foreground transition-opacity hover:opacity-92"
              >
                Apply for Founding Pilot
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
