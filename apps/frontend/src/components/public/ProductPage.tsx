import { Link } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Gamepad2,
  Layers,
  PenTool,
  ShieldCheck,
  Users,
  Video,
} from "lucide-react";
import { PublicFooter } from "@/components/public/PublicFooter";

const ENGINES = [
  {
    id: "lesson-studio",
    icon: BookOpen,
    label: "Engine 01",
    title: "Lesson Studio",
    subtitle: "Structured Pre-K–12 instructional design — never a basic text doc.",
    points: [
      "Two-level outlines (sections & subsections) with pacing tags and age-adaptive UI density.",
      "Typed blocks: Rich Text (Tiptap), KaTeX Math, Syntax Code, Tables, Worked Examples, Private Teacher Notes, Backblaze B2 attachments, Whiteboards & Activities.",
      "Immutable published versions (v1, v2...) with Restore-to-Draft so live teaching never overwrites your source curriculum.",
      "Personal and workspace-shared reusable templates, sections, and blocks.",
    ],
  },
  {
    id: "whiteboard",
    icon: PenTool,
    label: "Engine 02",
    title: "Educational Whiteboard Engine",
    subtitle: "Multi-page Konva.js canvas backed by a renderer-independent JSON schema.",
    points: [
      "STEM & English manipulatives: KaTeX equations, integer/fraction number lines, safe function graphing, ruler, protractor, polygon angles, fraction bars, flowcharts, charts & English grammar/syllable tiles with read-aloud.",
      "Smooth freehand ink, RoughJS hand-drawn sketch option, and isolated Dark Slate, Warm Paper & Chalkboard surfaces.",
      "6 server-enforced classroom collaboration modes: Teacher-Only, View-Only, Annotate, Selected Objects, Individual & Group Learner Workspaces.",
      "Strict separation between prepared boards and live sessions with explicit Save Copy Back.",
    ],
  },
  {
    id: "activity-engine",
    icon: Gamepad2,
    label: "Engine 03",
    title: "Educational Activity & Game Engine",
    subtitle: "Safe declarative classroom games — zero arbitrary script execution.",
    points: [
      "5 built-in declarative templates: Quiz Arena, Memory & Pair Match, Bucket Sorting, Fill-in-the-Blank, and Sequence Ordering.",
      "3 live game modes: Mastery Summit (PixiJS mountain climb), Team Battle, and Classic Sprint — complete with streaks, Redemption Rounds, and classroom Power-Ups.",
      "Launch directly on top of a live whiteboard, attach to a lesson, or share a 6-character join code.",
      "Idempotent server-validated scoring and clean accuracy review per learner.",
    ],
  },
  {
    id: "live-delivery",
    icon: Video,
    label: "Engine 04",
    title: "Live Audio, Video & Collaboration",
    subtitle: "Real-time delivery without juggling Zoom, Miro, Kahoot, and Docs.",
    points: [
      "LiveKit Cloud WebRTC audio, video, and screen sharing using short-lived backend-minted tokens.",
      "Centrifugo + Go-authoritative collaboration core for low-latency ink, cursors, and reconnect catch-up.",
      "Teachers grant or revoke learner microphone, camera, and board collaboration permissions server-side.",
      "Built standalone today and architecturally ready for partner embedding & APIs.",
    ],
  },
];

export function ProductPage() {
  return (
    <div className="space-y-8 py-4 sm:py-6">
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/86 p-6 backdrop-blur-md sm:p-8"
      >
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-3 py-1 text-xs font-medium text-[#8FAF94]">
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          Four First-Class Teaching Engines
        </span>
        <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-[#F3F0E8] sm:text-4xl">
          Everything you need to design and deliver extraordinary classes.
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#A6B0A8] sm:text-base">
          TutorGrid is not a bloated school administration LMS or a generic video call clone. Every
          feature is purpose-built for lesson authoring, collaborative visual teaching, interactive
          educational games, and live delivery from Pre-K through Grade 12.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/sign-in"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#8FAF94] px-5 py-2.5 text-sm font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8]"
          >
            Start Teaching Free
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            to="/pricing"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#F3F0E8]/18 bg-[#222B24] px-4 py-2.5 text-sm font-medium text-[#F3F0E8] transition-colors hover:border-[#D6C29F]/45"
          >
            View Live Credit Pricing
          </Link>
        </div>
      </motion.section>

      <div className="grid gap-5 md:grid-cols-2">
        {ENGINES.map((engine) => {
          const Icon = engine.icon;
          return (
            <section
              key={engine.id}
              className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-6 backdrop-blur-md"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#D6C29F] uppercase">
                  <Icon className="h-4 w-4 text-[#8FAF94]" aria-hidden="true" />
                  {engine.label}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/14 px-2 py-0.5 text-[10px] font-semibold text-[#8FAF94]">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Shipped
                </span>
              </div>
              <h2 className="mt-3 font-display text-xl font-semibold text-[#F3F0E8]">
                {engine.title}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A6B0A8]">{engine.subtitle}</p>
              <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-[#E3E1D8]">
                {engine.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8FAF94]"
                    />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <section className="grid gap-4 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-6 backdrop-blur-md sm:grid-cols-2">
        <div className="flex items-start gap-3">
          <Users className="mt-0.5 h-5 w-5 shrink-0 text-[#8FAF94]" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base font-semibold text-[#F3F0E8]">
              Age-Respectful Pre-K–12 Design
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#A6B0A8]">
              Engaging for early learners without talking down to high-school STEM students. Clean
              typography, keyboard shortcuts, KaTeX math, and focused dark studio chrome.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#D6C29F]" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base font-semibold text-[#F3F0E8]">
              Safe Reference Attachments
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#A6B0A8]">
              Upload PDFs, slides, and images directly to private Backblaze B2 storage with
              Cloudmersive malware scanning — kept strictly as reference material without destructive
              auto-conversion.
            </p>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
