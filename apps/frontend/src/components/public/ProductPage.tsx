import { Link } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  Check,
  Gamepad2,
  PenTool,
  ShieldCheck,
  Users,
  Video,
} from "lucide-react";
import {
  EngineWalkthroughPlayer,
  type EngineWalkthroughKind,
} from "@/components/public/HeroProductStage";
import { PublicFooter } from "@/components/public/PublicFooter";

const ENGINES: Array<{
  id: string;
  walkthrough?: EngineWalkthroughKind;
  icon: typeof BookOpen;
  label: string;
  title: string;
  subtitle: string;
  points: string[];
}> = [
  {
    id: "whiteboard",
    walkthrough: "whiteboard",
    icon: PenTool,
    label: "Engine 01",
    title: "Collaborative Whiteboard",
    subtitle: "Multi-page educational canvas with STEM & literacy manipulatives.",
    points: [
      "Built-in math & ELA tools: equations, integer/fraction number lines, function graphing, ruler, protractor, polygon angles, fraction bars, flowcharts, charts & grammar/syllable tiles with read-aloud.",
      "Smooth freehand pen ink, hand-drawn sketch option, and isolated Warm Paper, Dark Slate & Chalkboard canvas surfaces.",
      "6 live classroom collaboration modes: Teacher-Only, View-Only, Annotate, Selected Objects, Individual & Group Learner Workspaces.",
      "Strict prepared-board vs. live-session separation with explicit Save Copy Back.",
    ],
  },
  {
    id: "lesson-studio",
    walkthrough: "lesson",
    icon: BookOpen,
    label: "Engine 02",
    title: "Lesson Studio",
    subtitle: "Structured Pre-K to Grade 12 instructional design, not a basic text document.",
    points: [
      "Two-level outlines (sections & subsections) with pacing tags and age-adaptive UI density.",
      "Typed blocks: Rich Text, Math Equations, Syntax Code, Tables, Worked Examples, Private Teacher Notes, Reference Attachments, Whiteboards & Activities.",
      "Immutable published versions (v1, v2...) with Restore-to-Draft so live teaching never mutates your source lesson.",
      "Personal and workspace-shared reusable templates, sections, and blocks.",
    ],
  },
  {
    id: "activity-engine",
    walkthrough: "game",
    icon: Gamepad2,
    label: "Engine 03",
    title: "Activity & Game Engine",
    subtitle: "Engaging classroom games that are safe and declarative by design.",
    points: [
      "5 built-in templates: Quiz Arena, Memory & Pair Match, Bucket Sorting, Fill-in-the-Blank, and Sequence Ordering.",
      "3 live game modes: Mastery Summit climb, Team Battle, and Classic Sprint, complete with streaks, Redemption Rounds, and Power-Ups.",
      "Launch directly inside Live Whiteboards, attach to Lessons, or share a 6-character join code.",
      "Server-validated scoring and clean accuracy review per learner with zero untrusted browser code.",
    ],
  },
  {
    id: "live-delivery",
    icon: Video,
    label: "Engine 04",
    title: "Live Audio, Video & Delivery",
    subtitle: "Real-time teaching in one tab without switching between 4 apps.",
    points: [
      "Built-in live audio, video, and screen sharing right inside your classroom.",
      "Real-time cursors, low-latency ink sync, and automatic reconnect catch-up.",
      "Teachers grant or revoke learner microphone, camera, and board collaboration permissions in one click.",
      "Built standalone today and architecturally ready for partner embedding & APIs.",
    ],
  },
];

export function ProductPage() {
  return (
    <div className="tg-grid-bg">
      <div className="mx-auto max-w-6xl space-y-12 px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-3xl"
        >
          <p className="font-mono text-xs font-semibold tracking-wider text-primary uppercase">
            Four Integrated Engines
          </p>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-[-0.03em] text-foreground sm:text-5xl">
            Everything you need to author and deliver extraordinary classes.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            TutorGrid is not a bloated school administration LMS or a generic video-call clone.
            Every workflow is purpose-built for lesson design, visual teaching, interactive games,
            and live classroom delivery from Pre-K through Grade 12.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              to="/sign-in"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-92"
            >
              Start Teaching Free
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/pricing"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
            >
              View Live Credit Pricing
            </Link>
          </div>
        </motion.section>

        {/* Dedicated Separate Sections for Each Engine */}
        <div className="space-y-12">
          {ENGINES.map((engine) => {
            const Icon = engine.icon;
            return (
              <section key={engine.id} id={engine.id} className="space-y-5">
                <div className="tg-card rounded-2xl p-6 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-primary uppercase">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-primary">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      {engine.label}
                    </span>
                    <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-accent-foreground">
                      Available Now
                    </span>
                  </div>
                  <h2 className="mt-4 font-display text-2xl font-bold text-foreground">
                    {engine.title}
                  </h2>
                  <p className="mt-1.5 text-sm text-muted-foreground">{engine.subtitle}</p>
                  <ul className="mt-5 grid gap-3 text-sm leading-relaxed text-foreground md:grid-cols-2">
                    {engine.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2.5">
                        <Check className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {engine.walkthrough && <EngineWalkthroughPlayer engine={engine.walkthrough} />}
              </section>
            );
          })}
        </div>

        <section className="tg-card grid gap-6 rounded-2xl p-6 sm:grid-cols-2 sm:p-7">
          <div className="flex items-start gap-3.5">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-foreground">
                Age-Respectful Pre-K–12 Craft
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Playful enough for early learners without talking down to high-school calculus or
                computer-science students. Clean Daylight Paper and Evening Chalkboard themes.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3.5">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ochre/12 text-ochre">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-foreground">
                Safe Reference Attachments
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Attach PDFs, slides, and images cleanly as reference materials backed by private
                object storage and automated malware scanning, without destructive auto-conversion.
              </p>
            </div>
          </div>
        </section>
      </div>

      <PublicFooter />
    </div>
  );
}
