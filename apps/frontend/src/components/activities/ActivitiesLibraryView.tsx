import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  Copy,
  Gamepad2,
  KeyRound,
  MoreHorizontal,
  Play,
  Plus,
  Radio,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { MeResponse } from "@/lib/auth";
import {
  ACTIVITY_TYPE_META,
  GAMEPLAY_MODE_META,
  archiveActivity,
  createActivity,
  createStarterConfigForType,
  deleteActivity,
  duplicateActivity,
  getActivityRunByCode,
  listActiveActivityRuns,
  listActivities,
  unarchiveActivity,
  type ActivityDetail,
  type ActivityRun,
  type ActivityType,
} from "@/lib/activities";
import type { DensityMode } from "@/lib/lessons";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LaunchActivityRunModal } from "./LaunchActivityRunModal";

interface ActivitiesLibraryViewProps {
  me: MeResponse;
}

type StatusTab = "" | "draft" | "published" | "archived";

const STATUS_TABS: Array<{ id: StatusTab; label: string }> = [
  { id: "", label: "Active" },
  { id: "draft", label: "Drafts" },
  { id: "published", label: "Published" },
  { id: "archived", label: "Archived" },
];

const ALL_TYPES: ActivityType[] = [
  "quick_quiz",
  "sort_match",
  "fill_blank",
  "memory_match",
  "diagram_label",
];

interface StarterTemplate {
  id: string;
  title: string;
  type: ActivityType;
  subject: string;
  gradeBand: string;
  density: DensityMode;
  summary: string;
}

const CURATED_TEMPLATES: StarterTemplate[] = [
  {
    id: "tpl-quiz",
    title: "Linear Equations Quick Quiz",
    type: "quick_quiz",
    subject: "Mathematics",
    gradeBand: "Grades 7–9",
    density: "middle",
    summary: "3 KaTeX algebra questions ready for Mastery Summit or Live Arena.",
  },
  {
    id: "tpl-sort",
    title: "Expression Families Sort & Match",
    type: "sort_match",
    subject: "Mathematics",
    gradeBand: "Grades 8–10",
    density: "middle",
    summary: "PixiJS drag-and-drop categorization into Linear vs Quadratic cards.",
  },
  {
    id: "tpl-cloze",
    title: "Photosynthesis Cloze Passage",
    type: "fill_blank",
    subject: "Biology",
    gradeBand: "Grades 5–8",
    density: "middle",
    summary: "Interactive fill-in-the-blank passage with word bank & distractors.",
  },
  {
    id: "tpl-memory",
    title: "Physics Formulas Memory Match",
    type: "memory_match",
    subject: "Physics",
    gradeBand: "Grades 9–12",
    density: "high_school",
    summary: "PixiJS card-flip pairs matching formulas to core physical laws.",
  },
  {
    id: "tpl-diagram",
    title: "Plant Cell Diagram Labeling",
    type: "diagram_label",
    subject: "Life Science",
    gradeBand: "Grades 4–8",
    density: "primary",
    summary: "Interactive SVG Plant Cell with clickable hotspot pins & hints.",
  },
];

export function ActivitiesLibraryView({ me }: ActivitiesLibraryViewProps) {
  const navigate = useNavigate();
  const activeMembership =
    me.memberships.find((m) => m.tenant_id === me.active_tenant_id) ?? null;
  const isTeacher =
    activeMembership?.role === "teacher" ||
    activeMembership?.role === "org_admin" ||
    activeMembership?.role === "platform_admin";

  const [activeRuns, setActiveRuns] = useState<ActivityRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [joiningByCode, setJoiningByCode] = useState(false);

  const [activities, setActivities] = useState<ActivityDetail[]>([]);
  const [loading, setLoading] = useState(isTeacher);
  const [statusTab, setStatusTab] = useState<StatusTab>("");
  const [typeFilter, setTypeFilter] = useState<ActivityType | "">("");
  const [search, setSearch] = useState("");

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<ActivityType>("quick_quiz");
  const [newSubject, setNewSubject] = useState("");
  const [newGradeBand, setNewGradeBand] = useState("");
  const [newDensity, setNewDensity] = useState<DensityMode>("middle");
  const [creating, setCreating] = useState(false);
  const [creatingTemplateId, setCreatingTemplateId] = useState<string | null>(
    null,
  );

  // Launch modal & delete confirmation modal
  const [launchTarget, setLaunchTarget] = useState<ActivityDetail | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ActivityDetail | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadLiveRuns = useCallback(async () => {
    setRunsLoading(true);
    try {
      const res = await listActiveActivityRuns();
      setActiveRuns(res.runs ?? []);
    } catch {
      // non-fatal banner refresh
    } finally {
      setRunsLoading(false);
    }
  }, []);

  const loadActivities = useCallback(async () => {
    if (!isTeacher) return;
    setLoading(true);
    try {
      const res = await listActivities({
        status: statusTab || undefined,
        activity_type: typeFilter || undefined,
        search: search.trim() || undefined,
      });
      setActivities(res.activities ?? []);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load activities.",
      );
    } finally {
      setLoading(false);
    }
  }, [isTeacher, statusTab, typeFilter, search]);

  useEffect(() => {
    void loadLiveRuns();
    const poll = window.setInterval(() => {
      void loadLiveRuns();
    }, 15_000);
    return () => window.clearInterval(poll);
  }, [loadLiveRuns]);

  useEffect(() => {
    if (!isTeacher) return;
    const t = window.setTimeout(() => void loadActivities(), 160);
    return () => window.clearTimeout(t);
  }, [isTeacher, loadActivities]);

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length < 4) {
      toast.error("Enter a valid 6-character Join Code.");
      return;
    }
    setJoiningByCode(true);
    try {
      const detail = await getActivityRunByCode(cleaned);
      navigate(`/activities/runs/${detail.run.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "No active game found for that code in your workspace.",
      );
    } finally {
      setJoiningByCode(false);
    }
  };

  const handleCreateCustom = async () => {
    const trimmed = newTitle.trim();
    if (!trimmed) {
      toast.error("Please enter an activity title.");
      return;
    }
    setCreating(true);
    try {
      const created = await createActivity({
        title: trimmed,
        activity_type: newType,
        subject: newSubject.trim(),
        grade_band: newGradeBand.trim(),
        density_mode: newDensity,
        config: createStarterConfigForType(newType),
      });
      toast.success("Activity created");
      setCreateOpen(false);
      setNewTitle("");
      navigate(`/activities/${created.activity.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to create activity.",
      );
    } finally {
      setCreating(false);
    }
  };

  const handleCreateFromTemplate = async (tpl: StarterTemplate) => {
    setCreatingTemplateId(tpl.id);
    try {
      const created = await createActivity({
        title: tpl.title,
        description: tpl.summary,
        activity_type: tpl.type,
        subject: tpl.subject,
        grade_band: tpl.gradeBand,
        density_mode: tpl.density,
        config: createStarterConfigForType(tpl.type),
      });
      toast.success(`Created "${tpl.title}" from template`);
      navigate(`/activities/${created.activity.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to create from template.",
      );
    } finally {
      setCreatingTemplateId(null);
    }
  };

  const handleDuplicate = async (item: ActivityDetail) => {
    try {
      const copy = await duplicateActivity(item.activity.id);
      toast.success(`Duplicated "${item.activity.title}"`);
      navigate(`/activities/${copy.activity.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to duplicate activity.",
      );
    }
  };

  const handleToggleArchive = async (item: ActivityDetail) => {
    try {
      if (item.activity.status === "archived") {
        await unarchiveActivity(item.activity.id);
        toast.success("Activity restored");
      } else {
        await archiveActivity(item.activity.id);
        toast.success("Activity archived");
      }
      await loadActivities();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to update status.",
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteActivity(deleteTarget.activity.id);
      toast.success(`Deleted draft "${deleteTarget.activity.title}"`);
      setDeleteTarget(null);
      await loadActivities();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to delete draft.",
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-[#8FAF94] uppercase">
            Educational Activity &amp; Game Engine
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-semibold tracking-tight text-[#F3F0E8] sm:text-3xl">
            Activities &amp; Live Games
          </h1>
          <p className="mt-1 text-sm text-[#A6B0A8]">
            {isTeacher
              ? "Build declarative Pre-K–12 learning games, host Mastery Summit arenas, or embed directly into Lessons and Whiteboards."
              : "Join a live game with your class code or jump into an active arena below."}
          </p>
        </div>

        {isTeacher && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[#8FAF94] px-4 py-2 text-sm font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Activity
          </button>
        )}
      </div>

      {/* Live Games Now + Join By Code (Visible to Teachers & Learners) */}
      <section className="rounded-2xl border border-[#8FAF94]/30 bg-[#181F1A]/86 p-4 backdrop-blur-md sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#8FAF94]/35 bg-[#8FAF94]/15 text-[#8FAF94]">
              <Radio className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-base font-semibold text-[#F3F0E8]">
                Live Games Now
              </h2>
              <p className="text-xs text-[#A6B0A8]">
                Enter a 6-character workspace Join Code or click an active game below.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleJoinByCode(e)}
            className="flex w-full max-w-sm items-center gap-2"
          >
            <div className="relative flex-1">
              <KeyRound
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#A6B0A8]"
                aria-hidden="true"
              />
              <input
                type="text"
                maxLength={8}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="JOIN CODE (E.G. K7M4P2)"
                aria-label="Game join code"
                className="w-full rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/85 py-2 pr-3 pl-9 font-mono text-xs tracking-widest text-[#F3F0E8] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#7E8A80] focus:border-[#8FAF94]/60 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={joiningByCode}
              className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#D6C29F] px-3.5 py-2 text-xs font-semibold text-[#101411] hover:bg-[#E4D3B5] disabled:opacity-60"
            >
              {joiningByCode ? "Joining..." : "Join Game"}
            </button>
          </form>
        </div>

        <div className="mt-4">
          {runsLoading ? (
            <p className="text-xs text-[#A6B0A8]">Checking active games...</p>
          ) : activeRuns.length === 0 ? (
            <div className="rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/55 px-4 py-3 text-xs text-[#A6B0A8]">
              No live game sessions are running in your workspace right now.
              {isTeacher ? " Launch any activity below to start a live arena." : ""}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {activeRuns.map((run) => {
                const modeMeta = GAMEPLAY_MODE_META[run.gameplay_mode];
                return (
                  <Link
                    key={run.id}
                    to={`/activities/runs/${run.id}`}
                    className="group flex items-center justify-between gap-3 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/72 px-3.5 py-3 transition-colors hover:border-[#8FAF94]/50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#8FAF94]" />
                        <span className="text-[11px] font-semibold text-[#8FAF94] uppercase">
                          {run.state === "active" ? "Live" : run.state}
                        </span>
                        <span className="text-[11px] text-[#7E8A80]">•</span>
                        <span className="truncate text-[11px] text-[#D6C29F]">
                          {modeMeta?.label ?? run.gameplay_mode}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-sm font-semibold tracking-wider text-[#F3F0E8]">
                        {run.join_code || "LIVE ARENA"}
                      </p>
                      <p className="text-[11px] text-[#A6B0A8]">
                        {run.pacing_mode === "teacher_paced"
                          ? "Teacher-paced"
                          : "Self-paced"}
                      </p>
                    </div>
                    <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#8FAF94]/18 px-2.5 text-xs font-semibold text-[#8FAF94] group-hover:bg-[#8FAF94] group-hover:text-[#101411]">
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Enter
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {isTeacher && (
        <>
          {/* Curated 5-Type Starter Templates */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#F3F0E8]">
                Quick-Start Templates
              </h2>
              <span className="text-xs text-[#A6B0A8]">
                5 declarative game engines — zero code execution
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {CURATED_TEMPLATES.map((tpl) => {
                const meta = ACTIVITY_TYPE_META[tpl.type];
                const busy = creatingTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    disabled={creatingTemplateId !== null}
                    onClick={() => void handleCreateFromTemplate(tpl)}
                    className="flex cursor-pointer flex-col justify-between rounded-2xl border border-[#F3F0E8]/12 bg-[#181F1A]/82 p-3.5 text-left backdrop-blur-md transition-colors hover:border-[#8FAF94]/50 hover:bg-[#1E2721]/90 disabled:opacity-60"
                  >
                    <div>
                      <span className="inline-flex rounded-full border border-[#D6C29F]/30 bg-[#D6C29F]/12 px-2 py-0.5 text-[10px] font-semibold text-[#D6C29F]">
                        {meta.shortLabel}
                      </span>
                      <p className="mt-2 text-sm font-semibold text-[#F3F0E8]">
                        {tpl.title}
                      </p>
                      <p className="mt-1 text-[11px] leading-snug text-[#A6B0A8]">
                        {tpl.summary}
                      </p>
                    </div>
                    <p className="mt-3 text-[11px] font-medium text-[#8FAF94]">
                      {busy ? "Creating..." : "+ Use Template"}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Teacher Activity Library */}
          <section className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-4 backdrop-blur-md sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab.id || "all"}
                    type="button"
                    onClick={() => setStatusTab(tab.id)}
                    className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                      statusTab === tab.id
                        ? "bg-[#8FAF94]/20 text-[#F3F0E8] ring-1 ring-[#8FAF94]/45"
                        : "text-[#A6B0A8] hover:bg-[#222B24] hover:text-[#F3F0E8]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#A6B0A8]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search activities..."
                  aria-label="Search activities"
                  className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 py-1.5 pr-3 pl-8 text-xs text-[#F3F0E8] placeholder:text-[#7E8A80] focus:border-[#8FAF94]/50 focus:outline-none"
                />
              </div>
            </div>

            {/* Type Filter Chips */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTypeFilter("")}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                  typeFilter === ""
                    ? "border-[#8FAF94]/50 bg-[#8FAF94]/16 text-[#F3F0E8]"
                    : "border-[#F3F0E8]/10 bg-[#101411]/55 text-[#A6B0A8] hover:text-[#F3F0E8]"
                }`}
              >
                All Types
              </button>
              {ALL_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                    typeFilter === t
                      ? "border-[#8FAF94]/50 bg-[#8FAF94]/16 text-[#F3F0E8]"
                      : "border-[#F3F0E8]/10 bg-[#101411]/55 text-[#A6B0A8] hover:text-[#F3F0E8]"
                  }`}
                >
                  {ACTIVITY_TYPE_META[t].label}
                </button>
              ))}
            </div>

            {/* List */}
            <div className="mt-4">
              {loading ? (
                <div className="py-10 text-center text-sm text-[#A6B0A8]">
                  Loading activities...
                </div>
              ) : activities.length === 0 ? (
                <div className="rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/55 px-6 py-10 text-center">
                  <Gamepad2
                    className="mx-auto h-7 w-7 text-[#8FAF94]"
                    aria-hidden="true"
                  />
                  <p className="mt-2 font-display text-base font-semibold text-[#F3F0E8]">
                    No activities match this view
                  </p>
                  <p className="mt-1 text-xs text-[#A6B0A8]">
                    Pick a Quick-Start Template above or click New Activity to build one.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#F3F0E8]/10 rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/50">
                  {activities.map((item) => {
                    const a = item.activity;
                    const meta = ACTIVITY_TYPE_META[a.activity_type];
                    return (
                      <div
                        key={a.id}
                        className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to={`/activities/${a.id}`}
                              className="truncate text-sm font-semibold text-[#F3F0E8] hover:text-[#8FAF94]"
                            >
                              {a.title}
                            </Link>
                            <span className="rounded-full border border-[#D6C29F]/30 bg-[#D6C29F]/10 px-2 py-0.5 text-[10px] font-semibold text-[#D6C29F]">
                              {meta.shortLabel}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                a.status === "published"
                                  ? "bg-[#8FAF94]/18 text-[#8FAF94]"
                                  : a.status === "archived"
                                    ? "bg-[#F3F0E8]/10 text-[#A6B0A8]"
                                    : "bg-[#D6C29F]/15 text-[#D6C29F]"
                              }`}
                            >
                              {a.status}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-xs text-[#A6B0A8]">
                            {[a.subject, a.grade_band, `Rev ${a.draft_revision}`]
                              .filter(Boolean)
                              .join(" • ")}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setLaunchTarget(item)}
                            className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#8FAF94] px-3 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8]"
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            Host Live
                          </button>
                          <Link
                            to={`/activities/${a.id}`}
                            className="inline-flex min-h-8 items-center rounded-lg border border-[#F3F0E8]/14 bg-[#181F1A] px-3 py-1.5 text-xs font-medium text-[#F3F0E8] hover:border-[#8FAF94]/50"
                          >
                            Edit
                          </Link>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                aria-label={`More actions for ${a.title}`}
                                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/12 bg-[#181F1A] text-[#A6B0A8] hover:text-[#F3F0E8]"
                              >
                                <MoreHorizontal
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="end"
                              className="w-44 rounded-xl border border-[#F3F0E8]/14 bg-[#181F1A] text-[#F3F0E8]"
                            >
                              <DropdownMenuItem
                                onClick={() => void handleDuplicate(item)}
                                className="cursor-pointer gap-2 text-xs"
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                Duplicate
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => void handleToggleArchive(item)}
                                className="cursor-pointer gap-2 text-xs"
                              >
                                {a.status === "archived" ? (
                                  <>
                                    <ArchiveRestore
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    Restore
                                  </>
                                ) : (
                                  <>
                                    <Archive
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    Archive
                                  </>
                                )}
                              </DropdownMenuItem>
                              {!a.latest_published_version_id && (
                                <>
                                  <DropdownMenuSeparator className="bg-[#F3F0E8]/10" />
                                  <DropdownMenuItem
                                    onClick={() => setDeleteTarget(item)}
                                    className="cursor-pointer gap-2 text-xs text-[#F4C2C2] focus:text-[#F4C2C2]"
                                  >
                                    <Trash2
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    Delete Draft
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* Create Activity Modal */}
      {createOpen && (
        <OverlayPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-activity-heading"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#101411]/75 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-lg rounded-2xl border border-[#F3F0E8]/16 bg-[#181F1A]/95 p-5 text-[#F3F0E8] backdrop-blur-md">
              <div className="flex items-center justify-between">
                <h2
                  id="create-activity-heading"
                  className="font-display text-lg font-semibold text-[#F3F0E8]"
                >
                  New Educational Activity
                </h2>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  aria-label="Close modal"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/12 bg-[#101411]/70 text-[#A6B0A8] hover:text-[#F3F0E8]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#A6B0A8]">
                    Activity Title
                  </label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Fraction Equivalence Warm-Up"
                    className="w-full rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/80 px-3 py-2 text-sm text-[#F3F0E8] focus:border-[#8FAF94]/60 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#A6B0A8]">
                    Activity Engine Type
                  </label>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {ALL_TYPES.map((t) => {
                      const meta = ACTIVITY_TYPE_META[t];
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setNewType(t)}
                          className={`cursor-pointer rounded-xl border p-2.5 text-left transition-colors ${
                            newType === t
                              ? "border-[#8FAF94]/60 bg-[#8FAF94]/16 text-[#F3F0E8]"
                              : "border-[#F3F0E8]/10 bg-[#101411]/60 text-[#A6B0A8] hover:text-[#F3F0E8]"
                          }`}
                        >
                          <p className="text-xs font-semibold text-[#F3F0E8]">
                            {meta.label}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#A6B0A8]">
                            {meta.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#A6B0A8]">
                      Subject
                    </label>
                    <input
                      type="text"
                      value={newSubject}
                      onChange={(e) => setNewSubject(e.target.value)}
                      placeholder="Math, Biology..."
                      className="w-full rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/80 px-3 py-1.5 text-xs text-[#F3F0E8] focus:border-[#8FAF94]/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#A6B0A8]">
                      Grade Band
                    </label>
                    <input
                      type="text"
                      value={newGradeBand}
                      onChange={(e) => setNewGradeBand(e.target.value)}
                      placeholder="Grades 6–8"
                      className="w-full rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/80 px-3 py-1.5 text-xs text-[#F3F0E8] focus:border-[#8FAF94]/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#A6B0A8]">
                      Age Density
                    </label>
                    <select
                      value={newDensity}
                      onChange={(e) =>
                        setNewDensity(e.target.value as DensityMode)
                      }
                      className="w-full rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/90 px-2.5 py-1.5 text-xs text-[#F3F0E8] focus:border-[#8FAF94]/60 focus:outline-none"
                    >
                      <option value="early_learners">Pre-K – 2</option>
                      <option value="primary">Grades 3 – 5</option>
                      <option value="middle">Grades 6 – 8</option>
                      <option value="high_school">Grades 9 – 12</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="inline-flex min-h-9 cursor-pointer items-center rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/70 px-3.5 py-1.5 text-xs font-medium text-[#A6B0A8] hover:text-[#F3F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleCreateCustom()}
                  className="inline-flex min-h-9 cursor-pointer items-center rounded-xl bg-[#8FAF94] px-4 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8] disabled:opacity-60"
                >
                  {creating ? "Creating..." : "Create & Open Studio"}
                </button>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}

      {/* Launch Live Game Modal */}
      <LaunchActivityRunModal
        open={launchTarget !== null}
        activity={launchTarget}
        onClose={() => setLaunchTarget(null)}
        onLaunched={(detail) => navigate(`/activities/runs/${detail.run.id}`)}
      />

      {/* Delete Draft Confirm Modal (no window.confirm) */}
      {deleteTarget && (
        <OverlayPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-activity-heading"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#101411]/75 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/95 p-5 text-[#F3F0E8]">
              <h2
                id="delete-activity-heading"
                className="font-display text-lg font-semibold text-[#F3F0E8]"
              >
                Delete Unpublished Draft?
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#A6B0A8]">
                This permanently removes &ldquo;{deleteTarget.activity.title}&rdquo;. Published activities cannot be deleted and must be archived instead.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="inline-flex min-h-9 cursor-pointer items-center rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/70 px-3.5 py-1.5 text-xs font-medium text-[#A6B0A8] hover:text-[#F3F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="inline-flex min-h-9 cursor-pointer items-center rounded-xl bg-[#D97373] px-4 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#E48B8B] disabled:opacity-60"
                >
                  {deleting ? "Deleting..." : "Delete Draft"}
                </button>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </div>
  );
}
