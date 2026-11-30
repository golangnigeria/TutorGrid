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
  Lock,
  Paperclip,
  PenTool,
  ShieldCheck,
  Sigma,
  Video,
} from "lucide-react";

type EngineTabId = "lesson_studio" | "whiteboard" | "activity" | "classroom";

interface EngineShowcase {
  id: EngineTabId;
  label: string;
  badge: string;
  badgeTone: "live" | "upcoming";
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
    badgeTone: "live",
    icon: BookOpen,
    headline: "Structured Pre-K–12 instructional authoring",
    summary:
      "Author reusable, versioned lessons with 2-level outlines, typed STEM and pedagogical blocks, attached reference files, and live Teacher vs. Learner previews.",
    highlights: [
      "7 typed content blocks: Rich Text, KaTeX Math, Syntax Code, Tables, Worked Examples, Private Teacher Notes & Reference Files",
      "Immutable published snapshots (v1, v2...) with Restore-to-Draft so live classrooms never mutate prepared lessons",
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
    badge: "Available Now (5a)",
    badgeTone: "live",
    icon: PenTool,
    headline: "Multi-page educational whiteboard built for classrooms",
    summary:
      "A TutorGrid-owned canonical whiteboard-core engine on Konva.js with smooth freehand ink, RoughJS hand-drawn mode, isolated page surfaces, templates, and immutable published snapshots.",
    highlights: [
      "Renderer-independent canonical whiteboard-core schema with multi-page navigation, grouping, locking, alignment & layers",
      "Isolated Dark Slate, Warm Paper & Chalkboard surfaces with math grids, ruled writing lines, coordinate planes & 4-panel storyboards",
      "Clean vector or RoughJS hand-sketch shapes, arrows, pressure-aware ink, and camera-synced inline text editing",
      "Prepared board snapshots embedded inside Lesson Studio today; educational primitives (5b), activities (5c) & live collaboration (5d) next",
    ],
    schematicTitle: "Prepared vs. Live Board Isolation",
    schematicRows: [
      { label: "Canonical whiteboard-core Engine", meta: "Konva + RoughJS + Freehand", accent: true },
      { label: "Immutable Published Versions", meta: "v1 · v2 · Lesson-linked", accent: true },
      { label: "Object-Level Classroom Permissions", meta: "Schema ready for live sync" },
      { label: "Live Session & Learner Copies", meta: "Centrifugo + Go Core (5d)" },
    ],
  },
  {
    id: "activity",
    label: "Activity Engine",
    badge: "Phase 5",
    badgeTone: "upcoming",
    icon: Gamepad2,
    headline: "Safe, declarative educational games & practice",
    summary:
      "Embed interactive classroom activities directly inside lessons using controlled, schema-validated templates—never executing arbitrary uploaded code in learner browsers.",
    highlights: [
      "Declarative configuration runtime with zero arbitrary third-party script execution",
      "Configure and preview activities directly inside Lesson Studio before teaching",
      "Launch individual learner practice or teacher-led shared classroom rounds",
      "Server-validated, idempotent result persistence with clean teacher review",
    ],
    schematicTitle: "Controlled Activity Runtime",
    schematicRows: [
      { label: "Declarative Activity Templates", meta: "Quiz · Matching · Sorting", accent: true },
      { label: "Sandboxed Browser Execution", meta: "Zero untrusted teacher code" },
      { label: "Classroom Launch Modes", meta: "Individual & Teacher-Led" },
      { label: "Idempotent Result Persistence", meta: "Server-validated scoring" },
    ],
  },
  {
    id: "classroom",
    label: "Live Classroom",
    badge: "Phase 4",
    badgeTone: "upcoming",
    icon: Video,
    headline: "Real-time delivery pinned to published lessons",
    summary:
      "Deliver lessons, collaborative whiteboards, and educational activities together over LiveKit audio/video with server-enforced tenant boundaries and participant controls.",
    highlights: [
      "Every live session pins an immutable published lesson version for reliable delivery",
      "LiveKit real-time audio, video, and screen sharing with short-lived backend tokens",
      "Guided teacher-paced navigation or free learner exploration modes",
      "Server-controlled learner media permissions and tenant-isolated session access",
    ],
    schematicTitle: "Live Session Delivery Stack",
    schematicRows: [
      { label: "Pinned Published Lesson Snapshot", meta: "Immutable vN reference", accent: true },
      { label: "LiveKit Cloud Audio / Video", meta: "Backend-minted short tokens" },
      { label: "Presence & Guided Navigation", meta: "Centrifugo realtime events" },
      { label: "Tenant-Isolated Access Control", meta: "PostgreSQL FORCE RLS + RBAC" },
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
          TutorGrid Circle · Pre-K through Grade 12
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
            Bring Lesson Studio, Whiteboard Engine, Educational Activities, and Live Classroom
            together in one calm, tenant-isolated workspace for tutors and schools.
          </motion.p>

          <motion.div
            variants={bodyItemVariants}
            className="flex flex-wrap items-center gap-3"
          >
            <Link
              to="/sign-in"
              className="group inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#8FAF94] px-5 py-2.5 text-sm font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6C29F]"
            >
              Sign in to Workspace
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <button
              type="button"
              onClick={handleScrollToEngines}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F3F0E8]/20 bg-[#181F1A]/78 px-4 py-2.5 text-sm font-medium text-[#F3F0E8] backdrop-blur-md transition-colors hover:border-[#D6C29F]/45 hover:bg-[#222B24]/85"
            >
              <span>Explore Engines</span>
              <ArrowDown className="h-4 w-4 text-[#D6C29F]" aria-hidden="true" />
            </button>
          </motion.div>

          <motion.div
            variants={bodyItemVariants}
            className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#A6B0A8]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Sigma className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
              KaTeX Math &amp; STEM Blocks
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Code2 className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
              Syntax Code &amp; Worked Examples
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#D6C29F]" aria-hidden="true" />
              PostgreSQL FORCE RLS Tenant Isolation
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
                  <span
                    className={`hidden shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold lg:inline-flex ${
                      engine.badgeTone === "live"
                        ? "bg-[#8FAF94]/20 text-[#8FAF94]"
                        : "bg-[#222B24] text-[#A6B0A8]"
                    }`}
                  >
                    {engine.badgeTone === "live" ? "Live" : engine.badge}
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
            {/* Left: Engine Story & Capabilities */}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    activeEngine.badgeTone === "live"
                      ? "border-[#8FAF94]/40 bg-[#8FAF94]/14 text-[#8FAF94]"
                      : "border-[#D6C29F]/35 bg-[#D6C29F]/10 text-[#D6C29F]"
                  }`}
                >
                  {activeEngine.badgeTone === "live" ? (
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Lock className="h-3 w-3" aria-hidden="true" />
                  )}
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

            {/* Right: Clean Architectural Schematic Card */}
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

              {activeEngine.id === "lesson_studio" && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#F3F0E8]/10 pt-3 text-[10px] text-[#A6B0A8]">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#F3F0E8]/12 bg-[#181F1A] px-2 py-0.5">
                    <Paperclip className="h-2.5 w-2.5 text-[#D6C29F]" aria-hidden="true" />
                    Backblaze B2 Attachments
                  </span>
                  <span className="rounded-full border border-[#F3F0E8]/12 bg-[#181F1A] px-2 py-0.5">
                    5 Curated Blueprints
                  </span>
                  <span className="rounded-full border border-[#F3F0E8]/12 bg-[#181F1A] px-2 py-0.5">
                    Document &amp; Slide Preview
                  </span>
                </div>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* Calm Closing Sign-In Strip */}
      <section className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 p-5 backdrop-blur-md sm:flex-row sm:items-center sm:p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F3F0E8]">
            Ready to open your teaching space?
          </h2>
          <p className="mt-0.5 text-xs text-[#A6B0A8]">
            Sign in with Google or GitHub to create a workspace, author lessons, and invite your
            team.
          </p>
        </div>
        <Link
          to="/sign-in"
          className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8]"
        >
          <span>Continue with Google or GitHub</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </section>
    </div>
  );
}
