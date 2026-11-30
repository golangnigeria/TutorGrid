import { Link } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  FolderOpen,
  Gamepad2,
  LayoutDashboard,
  Lock,
  PenTool,
  Settings,
  ShieldCheck,
  Video,
} from "lucide-react";
import type { MeResponse, Role } from "@/lib/auth";

interface AuthenticatedHomeViewProps {
  me: MeResponse;
}

function roleBadgeClass(role: Role): string {
  switch (role) {
    case "org_admin":
    case "platform_admin":
      return "border-[#D6C29F]/40 bg-[#D6C29F]/12 text-[#D6C29F]";
    case "teacher":
      return "border-[#8FAF94]/40 bg-[#8FAF94]/12 text-[#8FAF94]";
    default:
      return "border-[#F3F0E8]/18 bg-[#222B24] text-[#E3E1D8]";
  }
}

function firstNameOf(displayName: string): string {
  const trimmed = displayName.trim();
  if (!trimmed) return "there";
  return trimmed.split(/\s+/)[0] ?? trimmed;
}

const UPCOMING_ENGINES = [
  {
    key: "classroom",
    title: "Live Classroom",
    phase: "Phase 4",
    icon: Video,
    description:
      "LiveKit audio/video delivery pinned to immutable published lesson versions with server-enforced media controls.",
  },
  {
    key: "activities",
    title: "Activity Engine",
    phase: "Phase 5",
    icon: Gamepad2,
    description:
      "Declarative, sandboxed educational games and interactive practice embedded directly in lessons and boards.",
  },
];

export function AuthenticatedHomeView({ me }: AuthenticatedHomeViewProps) {
  const activeMembership =
    me.memberships.find((m) => m.tenant_id === me.active_tenant_id) ?? null;
  const isLearner = activeMembership?.role === "learner";
  const canAuthor = Boolean(activeMembership && !isLearner);

  const activeModules = canAuthor
    ? [
        {
          key: "dashboard",
          title: "Workspace Dashboard",
          to: "/dashboard",
          icon: LayoutDashboard,
          accent: "sage" as const,
          description:
            "Resume your latest lesson, inspect workspace pulse metrics, launch starter blueprints, and access recent files.",
          cta: "Open Dashboard",
        },
        {
          key: "lessons",
          title: "Lesson Studio",
          to: "/lessons",
          icon: BookOpen,
          accent: "sage" as const,
          description:
            "Author structured Pre-K–12 lessons with 2-level outlines, STEM blocks, immutable versions, and multi-mode previews.",
          cta: "Open Lessons",
        },
        {
          key: "whiteboards",
          title: "Whiteboard Engine",
          to: "/boards",
          icon: PenTool,
          accent: "sage" as const,
          description:
            "Design multi-page educational canvases with smooth freehand ink, RoughJS sketch shapes, grids, templates, and immutable versions.",
          cta: "Open Whiteboards",
        },
        {
          key: "resources",
          title: "Resource Library",
          to: "/resources",
          icon: FolderOpen,
          accent: "sand" as const,
          description:
            "Upload and organize tenant-isolated PDFs, slide decks, and diagrams on Backblaze B2 for attachment to lessons.",
          cta: "Open Resources",
        },
        {
          key: "settings",
          title: "Workspace & Account",
          to: "/settings",
          icon: Settings,
          accent: "sand" as const,
          description:
            "Rename or create teaching spaces, manage workspace members and email invitations, and update your display name.",
          cta: "Open Settings",
        },
      ]
    : [
        {
          key: "dashboard",
          title: "Workspace Dashboard",
          to: "/dashboard",
          icon: LayoutDashboard,
          accent: "sage" as const,
          description:
            "View your active teaching space, accept pending workspace invitations, and check classroom readiness.",
          cta: "Open Dashboard",
        },
        {
          key: "settings",
          title: "Spaces & Account",
          to: "/settings",
          icon: Settings,
          accent: "sand" as const,
          description:
            "Switch between teaching spaces, manage invitations addressed to your email, and update your profile display name.",
          cta: "Open Settings",
        },
      ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 28 }}
      className="space-y-8 py-2 sm:py-4"
    >
      {/* Calm Personalized Platform Hero */}
      <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            {activeMembership ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-3 py-1 text-xs font-medium text-[#E3E1D8] backdrop-blur-md">
                  <Building2 className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
                  {activeMembership.tenant_name}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md ${roleBadgeClass(activeMembership.role)}`}
                >
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  {activeMembership.role}
                </span>
              </>
            ) : (
              <span className="inline-flex items-center rounded-full border border-[#D6C29F]/35 bg-[#181F1A]/80 px-3 py-1 text-xs font-medium text-[#D6C29F] backdrop-blur-md">
                TutorGrid Circle · Workspace Setup
              </span>
            )}
          </div>

          <h1 className="mt-4 font-display text-3xl leading-tight font-semibold tracking-tight text-[#F3F0E8] sm:text-4xl">
            Welcome to TutorGrid Circle,{" "}
            <span className="text-[#D6C29F]">{firstNameOf(me.user.display_name)}.</span>
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#C7CFC8]">
            {canAuthor
              ? "Choose an active studio engine below to continue building lessons, organizing reference materials, or managing your teaching space."
              : "Your workspace home for TutorGrid Circle. Jump into your dashboard or manage your teaching spaces below."}
          </p>
        </div>

        <Link
          to="/dashboard"
          className="group inline-flex min-h-10 w-fit shrink-0 items-center gap-2 rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8]"
        >
          <span>Open Dashboard</span>
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </section>

      {/* Active Workspace Modules */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold tracking-wider text-[#8FAF94] uppercase">
            Available Now
          </h2>
          <span className="text-[11px] text-[#7E8A80]">
            {activeModules.length} active {activeModules.length === 1 ? "module" : "modules"}
          </span>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          {activeModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.key}
                to={mod.to}
                className="group flex flex-col justify-between rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-5 backdrop-blur-md transition-colors hover:border-[#8FAF94]/50"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${
                        mod.accent === "sage"
                          ? "border-[#8FAF94]/30 bg-[#8FAF94]/12 text-[#8FAF94]"
                          : "border-[#D6C29F]/30 bg-[#D6C29F]/10 text-[#D6C29F]"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="rounded-full border border-[#8FAF94]/30 bg-[#8FAF94]/10 px-2 py-0.5 text-[10px] font-semibold text-[#8FAF94]">
                      Live
                    </span>
                  </div>

                  <h3 className="mt-3.5 font-display text-base font-semibold text-[#F3F0E8] group-hover:text-[#8FAF94]">
                    {mod.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#A6B0A8]">
                    {mod.description}
                  </p>
                </div>

                <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#8FAF94]">
                  <span>{mod.cta}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Upcoming Core Engines Roadmap Strip (honest, non-clickable preview) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold tracking-wider text-[#D6C29F] uppercase">
            Upcoming Platform Engines
          </h2>
          <span className="text-[11px] text-[#7E8A80]">MVP Delivery Roadmap</span>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {UPCOMING_ENGINES.map((engine) => {
            const Icon = engine.icon;
            return (
              <div
                key={engine.key}
                className="rounded-2xl border border-[#F3F0E8]/10 bg-[#181F1A]/72 p-4 backdrop-blur-md"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#F3F0E8]/10 bg-[#101411]/70 text-[#A6B0A8]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#F3F0E8]/12 bg-[#101411]/65 px-2 py-0.5 text-[10px] font-medium text-[#A6B0A8]">
                    <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                    {engine.phase}
                  </span>
                </div>
                <h3 className="mt-3 font-display text-sm font-semibold text-[#E3E1D8]">
                  {engine.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#7E8A80]">{engine.description}</p>
              </div>
            );
          })}
        </div>
      </section>
    </motion.div>
  );
}
