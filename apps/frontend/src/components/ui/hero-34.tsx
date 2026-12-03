import { useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, type Variants } from "motion/react";
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Eye,
  Gamepad2,
  Layers,
  Paperclip,
  PenTool,
  ShieldCheck,
  Sigma,
  Video,
} from "lucide-react";
import { PublicFooter } from "@/components/public/PublicFooter";

type EngineTabId = "lesson_studio" | "whiteboard" | "activity" | "classroom";

interface EngineShowcase {
  id: EngineTabId;
  label: string;
  badge: string;
  icon: typeof BookOpen;
  headline: string;
  summary: string;
  highlights: string[];
  schematicTitle: string;
  schematicRows: Array<{ label: string; meta: string; accent?: boolean }>;
}

const ENGINE_SHOWCASES: EngineShowcase[] = [
  {
    id: "lesson_studio",
    label: "Lesson Studio",
    badge: "Available Now",
    icon: BookOpen,
    headline: "Structured Pre-K–12 instructional authoring",
    summary:
      "Author reusable, versioned lessons with 2-level outlines, typed STEM and pedagogical blocks, attached reference files, embedded whiteboards, activities, and live Teacher vs. Learner previews.",
    highlights: [
      "Typed content blocks: Rich Text, KaTeX Math, Syntax Code, Tables, Worked Examples, Private Teacher Notes, Reference Files, Whiteboards & Activities",
      "Immutable published snapshots (v1, v2...) with Restore-to-Draft so live teaching never mutates prepared curriculum",
      "Pre-K–12 age-adaptive density modes plus Document & keyboard-navigable Slide Deck previews",
      "Personal & workspace-shared reusable templates, sections, and blocks (deep-copied safely on insert)",
    ],
    schematicTitle: "Lesson Document Architecture",
    schematicRows: [
      { label: "2-Level Outline · Sections & Subsections", meta: "Stage tags · Pacing", accent: true },
      { label: "Typed STEM & Pedagogical Blocks", meta: "Tiptap · KaTeX · Prism · Tables" },
      { label: "Private Teacher Notes & Prep Cues", meta: "Stripped in Learner View" },
      { label: "Immutable Published Versions", meta: "v1 · v2 · Classroom Pinned", accent: true },
    ],
  },
  {
    id: "whiteboard",
    label: "Whiteboard Engine",
    badge: "Available Now",
    icon: PenTool,
    headline: "Multi-page collaborative whiteboard built for classrooms",
    summary:
      "A TutorGrid-owned canonical whiteboard-core engine on Konva.js with typed STEM & ELA primitives, smooth freehand ink, RoughJS sketch mode, Backblaze B2 file placement, and 6 server-enforced live collaboration modes.",
    highlights: [
      "Renderer-independent canonical whiteboard-core schema with multi-page navigation, grouping, locking, alignment & layers",
      "Typed educational primitives: KaTeX equations, number lines, graphing, ruler/protractor/angle polygons, fraction bars, flowcharts, charts, English NLP tiles with speech & MIT stickers",
      "6 live classroom collaboration modes: Teacher-Only, View-Only, Annotate, Selected Objects, Individual & Group Learner Workspaces",
      "Prepared board vs. Live Session isolation with explicit Save Copy Back so classroom ink never overwrites source boards",
    ],
    schematicTitle: "Prepared vs. Live Board Isolation",
    schematicRows: [
      { label: "Canonical whiteboard-core Engine", meta: "Konva + RoughJS + Freehand", accent: true },
      { label: "Typed Educational Primitives", meta: "Math · Graph · Geom · ELA · Charts", accent: true },
      { label: "Go-Authoritative Collaboration Core", meta: "Centrifugo + Hybrid Op-CRDT" },
      { label: "Live Session & Learner Workspaces", meta: "6 Server-Enforced Modes", accent: true },
    ],
  },
  {
    id: "activity",
    label: "Activity & Game Engine",
    badge: "Available Now",
    icon: Gamepad2,
    headline: "Safe, declarative educational games & live arenas",
    summary:
      "Build and run interactive classroom games across 5 declarative types and 3 engaging modes — Mastery Summit, Team Battle, and Classic Sprint — with zero arbitrary code execution in learner browsers.",
    highlights: [
      "5 declarative activity types: Quiz Arena, Memory & Pair Match, Bucket Sorting, Fill-in-the-Blank, and Sequence Ordering",
      "3 live game modes with PixiJS animations, streaks, spaced-repetition Redemption Rounds, and classroom Power-Ups",
      "Launch directly inside Live Whiteboards, attach to Lessons, or share a 6-character Join Code for standalone play",
      "Server-authoritative scoring, idempotent step submission, and clean teacher accuracy review",
    ],
    schematicTitle: "Controlled Activity Runtime",
    schematicRows: [
      { label: "5 Declarative Activity Templates", meta: "Quiz · Match · Sort · Blanks · Order", accent: true },
      { label: "PixiJS Animated Game Modes", meta: "Mastery Summit · Team Battle", accent: true },
      { label: "Zero Untrusted Code Execution", meta: "Schema-validated components" },
      { label: "Idempotent Server Scoring", meta: "Streaks · Accuracy · Review" },
    ],
  },
  {
    id: "classroom",
    label: "Live Delivery",
    badge: "Available Now",
    icon: Video,
    headline: "Real-time audio, video & collaboration in one tab",
    summary:
      "Deliver live teaching right on top of your interactive whiteboard with LiveKit WebRTC audio/video, Centrifugo real-time state, and backend-enforced participant media permissions.",
    highlights: [
      "LiveKit WebRTC audio, video, and screen sharing minted via short-lived backend tokens",
      "Teachers control learner mic, camera, screen share, and board interaction modes in real time",
      "Zero tab-switching between Zoom, Miro, Kahoot, and Google Docs during live sessions",
      "Strict PostgreSQL FORCE RLS tenant boundaries and Cloudmersive malware scanning on shared files",
    ],
    schematicTitle: "Live Session Delivery Stack",
    schematicRows: [
      { label: "LiveKit Cloud Audio / Video", meta: "Backend-minted short tokens", accent: true },
      { label: "Centrifugo Realtime Presence", meta: "Ephemeral cursors & sync" },
      { label: "Server-Controlled Permissions", meta: "Grant/revoke media & board" },
      { label: "Tenant-Isolated Access Control", meta: "PostgreSQL FORCE RLS + RBAC", accent: true },
    ],
  },
];

const titleContainerVariants: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.12, delayChildren: 0.08 },
  },
};

const titleLineVariants: Variants = {
  hidden: { opacity: 0, y: 20 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", damping: 28, stiffness: 130 },
  },
};

const bodyContainerVariants: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.25 },
  },
};

const bodyItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", damping: 24, stiffness: 140 },
  },
};

export function Hero34() {
  const [activeTab, setActiveTab] = useState<EngineTabId>("lesson_studio");
  const activeEngine =
    ENGINE_SHOWCASES.find((e) => e.id === activeTab) ?? ENGINE_SHOWCASES[0];

  const handleScrollToEngines = () => {
    const el = document.getElementById("engines");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-12 py-4 sm:py-8">
      {/* Hero Section */}
      <section className="max-w-3xl">
        <motion.span
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#D6C29F]/35 bg-[#181F1A]/80 px-3 py-1 text-xs font-medium text-[#D6C29F] backdrop-blur-md"
        >
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          TutorGrid Circle · Author Free Forever · Pre-K through Grade 12
        </motion.span>

        <motion.h1
          variants={titleContainerVariants}
          initial="hidden"
          animate="show"
          className="mt-5 font-display text-4xl leading-[1.08] font-semibold tracking-tight text-[#F3F0E8] sm:text-6xl"
        >
          <motion.span variants={titleLineVariants} className="block">
            Teaching spaces built
          </motion.span>
          <motion.span variants={titleLineVariants} className="block text-[#D6C29F]">
            for real classrooms.
          </motion.span>
        </motion.h1>

        <motion.div
          variants={bodyContainerVariants}
          initial="hidden"
          animate="show"
          className="mt-6 flex flex-col items-start gap-6"
        >
          <motion.p
            variants={bodyItemVariants}
            className="max-w-xl text-base leading-relaxed text-[#E3E1D8] sm:text-lg"
          >
            Replace your four-tab duct-tape stack. Bring Lesson Studio, Collaborative Whiteboard,
            Interactive Educational Games, and Live Audio/Video together in one calm workspace —
            with zero per-seat subscription tax.
          </motion.p>

          <motion.div
            variants={bodyItemVariants}
            className="flex flex-wrap items-center gap-3"
          >
            <Link
              to="/sign-in"
              className="group inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#8FAF94] px-5 py-2.5 text-sm font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6C29F]"
            >
              Start Teaching Free
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              to="/pricing"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#D6C29F]/35 bg-[#181F1A]/82 px-4 py-2.5 text-sm font-medium text-[#D6C29F] backdrop-blur-md transition-colors hover:border-[#D6C29F]/60 hover:bg-[#222B24]/85"
            >
              Pricing &amp; Live Credits
            </Link>
            <button
              type="button"
              onClick={handleScrollToEngines}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F3F0E8]/20 bg-[#181F1A]/78 px-4 py-2.5 text-sm font-medium text-[#F3F0E8] backdrop-blur-md transition-colors hover:border-[#D6C29F]/45 hover:bg-[#222B24]/85"
            >
              <span>Explore Engines</span>
              <ArrowDown className="h-4 w-4 text-[#8FAF94]" aria-hidden="true" />
            </button>
          </motion.div>

          <motion.div
            variants={bodyItemVariants}
            className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#A6B0A8]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Sigma className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
              5 Free Starter Live Hours Included
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Code2 className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
              Rollover Live Credits · Pooled for Teams
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#D6C29F]" aria-hidden="true" />
              PostgreSQL FORCE RLS + Malware Scanning
            </span>
          </motion.div>
        </motion.div>
      </section>

      {/* Interactive 4-Tab Core Engines Showcase */}
      <section
        id="engines"
        className="scroll-mt-6 overflow-hidden rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/86 backdrop-blur-md"
      >
        {/* Tab Strip */}
        <div className="border-b border-[#F3F0E8]/10 bg-[#141A16]/80 px-3 py-2.5 sm:px-4">
          <div
            role="tablist"
            aria-label="TutorGrid Core Engines"
            className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
          >
            {ENGINE_SHOWCASES.map((engine) => {
              const Icon = engine.icon;
              const isSelected = activeTab === engine.id;
              return (
                <button
                  key={engine.id}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(engine.id)}
                  className={`relative flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? "border-[#8FAF94]/45 bg-[#8FAF94]/14 text-[#F3F0E8]"
                      : "border-transparent bg-[#101411]/55 text-[#A6B0A8] hover:border-[#F3F0E8]/12 hover:text-[#F3F0E8]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${isSelected ? "text-[#8FAF94]" : "text-[#7E8A80]"}`}
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-semibold">{engine.label}</span>
                  </div>
                  <span className="hidden shrink-0 rounded-full bg-[#8FAF94]/20 px-1.5 py-0.5 text-[9px] font-semibold text-[#8FAF94] lg:inline-flex">
                    Live
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Tab Panel */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeEngine.id}
            role="tabpanel"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-center"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-[#8FAF94]/40 bg-[#8FAF94]/14 px-2.5 py-0.5 text-[11px] font-semibold text-[#8FAF94]">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  {activeEngine.badge}
                </span>
                <span className="text-xs font-medium text-[#7E8A80]">{activeEngine.label}</span>
              </div>

              <h2 className="mt-3 font-display text-xl font-semibold text-[#F3F0E8] sm:text-2xl">
                {activeEngine.headline}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#A6B0A8] sm:text-sm">
                {activeEngine.summary}
              </p>

              <ul className="mt-4 space-y-2 text-xs leading-relaxed text-[#E3E1D8]">
                {activeEngine.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8FAF94]"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-[#F3F0E8]/12 bg-[#101411]/75 p-4">
              <div className="flex items-center justify-between border-b border-[#F3F0E8]/10 pb-2.5">
                <span className="text-[11px] font-semibold tracking-wider text-[#D6C29F] uppercase">
                  {activeEngine.schematicTitle}
                </span>
                <span className="flex items-center gap-1.5 text-[10px] text-[#7E8A80]">
                  <Eye className="h-3 w-3 text-[#8FAF94]" aria-hidden="true" />
                  Pre-K–12
                </span>
              </div>

              <div className="mt-3 space-y-2">
                {activeEngine.schematicRows.map((row, idx) => (
                  <div
                    key={row.label}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                      row.accent
                        ? "border-[#8FAF94]/30 bg-[#8FAF94]/10"
                        : "border-[#F3F0E8]/10 bg-[#181F1A]/80"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-[10px] text-[#7E8A80]">0{idx + 1}</span>
                      <span className="truncate text-xs font-medium text-[#F3F0E8]">
                        {row.label}
                      </span>
                    </div>
                    <span className="shrink-0 text-[10px] text-[#A6B0A8]">{row.meta}</span>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F3F0E8]/10 pt-3 text-[10px] text-[#A6B0A8]">
                <span className="inline-flex items-center gap-1 rounded-full border border-[#F3F0E8]/12 bg-[#181F1A] px-2 py-0.5">
                  <Paperclip className="h-2.5 w-2.5 text-[#D6C29F]" aria-hidden="true" />
                  Backblaze B2 + Cloudmersive Scan
                </span>
                <Link
                  to="/product"
                  className="font-medium text-[#8FAF94] transition-colors hover:text-[#A3C2A8]"
                >
                  Full engine tour →
                </Link>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* Anti-Subscription Value Strip + Founding Pilot CTA */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col justify-between rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-5 backdrop-blur-md sm:p-6">
          <div>
            <span className="inline-flex rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#8FAF94]">
              Zero Subscription Fatigue
            </span>
            <h2 className="mt-3 font-display text-lg font-semibold text-[#F3F0E8]">
              Author free forever. Top up only when you teach live.
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#A6B0A8]">
              Every workspace starts with 5 free live teaching hours plus unlimited Lesson Studio,
              Whiteboard prep, and async games. When you need more live hours, purchase rollover
              packs pooled across your entire team — with global &amp; local checkout via Bachs.
            </p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link
              to="/pricing"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#F3F0E8]/18 bg-[#222B24] px-4 py-2 text-xs font-medium text-[#F3F0E8] transition-colors hover:border-[#D6C29F]/45"
            >
              See Live Credit Packs
            </Link>
            <Link
              to="/sign-in"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8]"
            >
              Open Free Workspace
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#D6C29F]/28 bg-[#181F1A]/84 p-5 backdrop-blur-md sm:p-6">
          <div>
            <span className="inline-flex rounded-full border border-[#D6C29F]/35 bg-[#D6C29F]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#D6C29F]">
              Founding Educator &amp; Center Pilot
            </span>
            <h2 className="mt-3 font-display text-lg font-semibold text-[#F3F0E8]">
              Running a tutoring center or daily cohort?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#A6B0A8]">
              Apply for our Founding Pilot cohort to receive bonus live teaching credits, direct
              onboarding with the engineering team, and a permanent Founding Member rate lock for
              your organization.
            </p>
          </div>
          <div className="mt-5">
            <Link
              to="/contact?type=founding_pilot"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#D6C29F] px-4 py-2 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#E2D1B4]"
            >
              Apply for Founding Pilot
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
