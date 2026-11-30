import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  BookOpen,
  Clock,
  Copy,
  Filter,
  LayoutTemplate,
  MoreHorizontal,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { AuthApiError, type MeResponse } from "@/lib/auth";
import {
  DENSITY_MODE_OPTIONS,
  archiveLesson,
  createLesson,
  deleteLesson,
  duplicateLesson,
  listLessons,
  unarchiveLesson,
  type DensityMode,
  type LessonListItem,
} from "@/lib/lessons";
import { TemplateGalleryModal } from "@/components/studio/TemplateGalleryModal";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface LessonsLibraryViewProps {
  me: MeResponse;
}

type StatusFilter = "" | "draft" | "published" | "archived";

const statusTabs: Array<{ id: StatusFilter; label: string }> = [
  { id: "", label: "Active" },
  { id: "draft", label: "Drafts" },
  { id: "published", label: "Published" },
  { id: "archived", label: "Archived" },
];

function formatCompactDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const diffMs = Date.now() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins >= 0 && diffMins < 1) return "Just now";
  if (diffMins >= 1 && diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours >= 1 && diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays > 1 && diffDays < 7) return `${diffDays}d ago`;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "2-digit" }),
  });
}

export function LessonsLibraryView({ me }: LessonsLibraryViewProps) {
  const navigate = useNavigate();
  const activeMembership =
    me.memberships.find((m) => m.tenant_id === me.active_tenant_id) ?? null;

  const isLearner = activeMembership?.role === "learner";

  const [lessons, setLessons] = useState<LessonListItem[]>([]);
  const [listState, setListState] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [listError, setListError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [templateGalleryOpen, setTemplateGalleryOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LessonListItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [gradeBand, setGradeBand] = useState("");
  const [topic, setTopic] = useState("");
  const [duration, setDuration] = useState("45");
  const [densityMode, setDensityMode] = useState<DensityMode>("middle");

  const load = useCallback(async () => {
    if (!activeMembership || isLearner) {
      setLessons([]);
      setListState("idle");
      return;
    }
    setListState("loading");
    setListError(null);
    try {
      const res = await listLessons({
        search,
        status: statusFilter,
        subject: subjectFilter,
        grade_band: gradeFilter,
      });
      setLessons(res.lessons);
      setListState("loaded");
    } catch (err) {
      setListState("error");
      setListError(err instanceof AuthApiError ? err.message : "Unable to load lessons.");
    }
  }, [activeMembership, isLearner, search, statusFilter, subjectFilter, gradeFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 150);
    return () => window.clearTimeout(t);
  }, [load]);

  const knownSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const item of lessons) {
      if (item.lesson.subject.trim()) set.add(item.lesson.subject.trim());
    }
    return Array.from(set).sort();
  }, [lessons]);

  const knownGrades = useMemo(() => {
    const set = new Set<string>();
    for (const item of lessons) {
      if (item.lesson.grade_band.trim()) set.add(item.lesson.grade_band.trim());
    }
    return Array.from(set).sort();
  }, [lessons]);

  if (!activeMembership) {
    return (
      <section className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 p-6 backdrop-blur-md">
        <h1 className="font-display text-2xl font-semibold text-[#F3F0E8]">Lessons</h1>
        <p className="mt-2 text-sm text-[#A6B0A8]">
          Select an active Teaching Space in the top-left workspace pill to author lessons.
        </p>
      </section>
    );
  }

  if (isLearner) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-[#D6C29F]/30 bg-[#181F1A]/84 p-6 backdrop-blur-md">
        <div className="flex items-center gap-2.5 text-[#D6C29F]">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          <h1 className="font-display text-xl font-semibold text-[#F3F0E8]">
            Teacher &amp; Admin Studio Only
          </h1>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-[#A6B0A8]">
          Lesson Studio authoring is restricted to teachers and organization admins. Published
          lessons will be delivered directly inside your live classrooms.
        </p>
      </section>
    );
  }

  const activeExtraFilterCount =
    (subjectFilter.trim() ? 1 : 0) + (gradeFilter.trim() ? 1 : 0);
  const hasAnyFilter = Boolean(
    search.trim() || statusFilter || subjectFilter.trim() || gradeFilter.trim(),
  );

  const handleClearFilters = () => {
    setSearch("");
    setStatusFilter("");
    setSubjectFilter("");
    setGradeFilter("");
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Please enter a lesson title.");
      return;
    }
    setCreating(true);
    try {
      const durNum = duration.trim() ? Number(duration.trim()) : null;
      const created = await createLesson({
        title: title.trim(),
        subject: subject.trim(),
        grade_band: gradeBand.trim(),
        topic: topic.trim(),
        estimated_duration_minutes: durNum !== null && !Number.isNaN(durNum) ? durNum : null,
        density_mode: densityMode,
      });
      toast.success(`Created "${created.lesson.title}"`);
      setCreateOpen(false);
      setTitle("");
      setSubject("");
      setGradeBand("");
      setTopic("");
      navigate(`/lessons/${created.lesson.id}`);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to create lesson.");
    } finally {
      setCreating(false);
    }
  };

  const handleDuplicate = async (item: LessonListItem) => {
    try {
      const copied = await duplicateLesson(item.lesson.id);
      toast.success(`Duplicated "${item.lesson.title}"`);
      navigate(`/lessons/${copied.lesson.id}`);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to duplicate lesson.");
    }
  };

  const handleArchiveToggle = async (item: LessonListItem) => {
    try {
      if (item.lesson.status === "archived") {
        await unarchiveLesson(item.lesson.id);
        toast.success(`Restored "${item.lesson.title}"`);
      } else {
        await archiveLesson(item.lesson.id);
        toast.success(`Archived "${item.lesson.title}"`);
      }
      await load();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to update lesson status.");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteLesson(deleteTarget.lesson.id);
      toast.success(`Deleted "${deleteTarget.lesson.title}"`);
      setLessons((prev) => prev.filter((l) => l.lesson.id !== deleteTarget.lesson.id));
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to delete lesson.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 30 }}
      className="space-y-4"
    >
      {/* Slim Page Title Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="font-display text-xl font-semibold tracking-tight text-[#F3F0E8] sm:text-2xl">
            Lessons
          </h1>
          {listState === "loaded" && (
            <span className="rounded-full border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#A6B0A8]">
              {lessons.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <motion.button
            whileTap={{ scale: 0.985 }}
            type="button"
            onClick={() => setTemplateGalleryOpen(true)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F3F0E8]/16 bg-[#181F1A]/85 px-3 text-xs font-medium text-[#F3F0E8] backdrop-blur-md transition-colors hover:border-[#8FAF94]/50 hover:text-[#8FAF94]"
          >
            <LayoutTemplate className="h-3.5 w-3.5 text-[#D6C29F]" aria-hidden="true" />
            <span>From Template</span>
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.985 }}
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-[#8FAF94] px-3 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Lesson</span>
          </motion.button>
        </div>
      </div>

      {/* Unified Table Card (GitHub Issues / Linear Style) */}
      <section className="overflow-hidden rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 backdrop-blur-md">
        {/* Docked Filter Strip */}
        <div className="flex flex-col gap-2.5 border-b border-[#F3F0E8]/10 bg-[#141A16]/75 px-3.5 py-2.5 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-0.5 rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/70 p-0.5">
            {statusTabs.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.label}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-[#8FAF94]/20 text-[#F3F0E8]"
                      : "text-[#A6B0A8] hover:text-[#F3F0E8]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-52 sm:flex-none">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#7E8A80]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search lessons"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search lessons..."
                className="h-8 w-full rounded-lg border border-[#F3F0E8]/12 bg-[#101411]/85 py-1 pr-2.5 pl-8 text-xs text-[#F3F0E8] placeholder:text-[#7E8A80] focus-visible:border-[#8FAF94] focus-visible:outline-none"
              />
            </div>

            <Popover open={filterPopoverOpen} onOpenChange={setFilterPopoverOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                    activeExtraFilterCount > 0
                      ? "border-[#8FAF94]/50 bg-[#8FAF94]/14 text-[#F3F0E8]"
                      : "border-[#F3F0E8]/12 bg-[#101411]/85 text-[#A6B0A8] hover:border-[#F3F0E8]/24 hover:text-[#F3F0E8]"
                  }`}
                >
                  <Filter className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
                  <span>Filter</span>
                  {activeExtraFilterCount > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#8FAF94] px-1 text-[10px] font-semibold text-[#101411]">
                      {activeExtraFilterCount}
                    </span>
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-72 rounded-xl border border-[#F3F0E8]/14 bg-[#1A221C]/96 p-3.5 text-[#F3F0E8] shadow-none backdrop-blur-md"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A6B0A8]">
                    Filter Lessons
                  </span>
                  {activeExtraFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubjectFilter("");
                        setGradeFilter("");
                      }}
                      className="cursor-pointer text-[11px] font-medium text-[#8FAF94] hover:underline"
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="mt-3 space-y-3">
                  <div>
                    <label
                      htmlFor="lessons-filter-subject"
                      className="block text-[11px] font-medium text-[#E3E1D8]"
                    >
                      Subject
                    </label>
                    <input
                      id="lessons-filter-subject"
                      type="text"
                      value={subjectFilter}
                      onChange={(e) => setSubjectFilter(e.target.value)}
                      placeholder="e.g., Mathematics"
                      className="mt-1 h-8 w-full rounded-lg border border-[#F3F0E8]/14 bg-[#101411]/85 px-2.5 text-xs text-[#F3F0E8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
                    />
                    {knownSubjects.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {knownSubjects.slice(0, 6).map((sub) => (
                          <button
                            key={sub}
                            type="button"
                            onClick={() => setSubjectFilter(subjectFilter === sub ? "" : sub)}
                            className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] transition-colors ${
                              subjectFilter === sub
                                ? "border-[#8FAF94]/60 bg-[#8FAF94]/18 text-[#F3F0E8]"
                                : "border-[#F3F0E8]/12 bg-[#101411]/65 text-[#A6B0A8] hover:text-[#F3F0E8]"
                            }`}
                          >
                            {sub}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="lessons-filter-grade"
                      className="block text-[11px] font-medium text-[#E3E1D8]"
                    >
                      Grade / Level
                    </label>
                    <input
                      id="lessons-filter-grade"
                      type="text"
                      value={gradeFilter}
                      onChange={(e) => setGradeFilter(e.target.value)}
                      placeholder="e.g., Grades 3-5"
                      className="mt-1 h-8 w-full rounded-lg border border-[#F3F0E8]/14 bg-[#101411]/85 px-2.5 text-xs text-[#F3F0E8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
                    />
                    {knownGrades.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {knownGrades.slice(0, 6).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setGradeFilter(gradeFilter === g ? "" : g)}
                            className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] transition-colors ${
                              gradeFilter === g
                                ? "border-[#8FAF94]/60 bg-[#8FAF94]/18 text-[#F3F0E8]"
                                : "border-[#F3F0E8]/12 bg-[#101411]/65 text-[#A6B0A8] hover:text-[#F3F0E8]"
                            }`}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </PopoverContent>
            </Popover>

            {activeExtraFilterCount > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                {subjectFilter.trim() && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-2 py-0.5 text-[10px] text-[#8FAF94]">
                    {subjectFilter.trim()}
                    <button
                      type="button"
                      aria-label="Clear subject filter"
                      onClick={() => setSubjectFilter("")}
                      className="cursor-pointer hover:text-[#F3F0E8]"
                    >
                      <X className="h-2.5 w-2.5" aria-hidden="true" />
                    </button>
                  </span>
                )}
                {gradeFilter.trim() && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#D6C29F]/35 bg-[#D6C29F]/12 px-2 py-0.5 text-[10px] text-[#D6C29F]">
                    {gradeFilter.trim()}
                    <button
                      type="button"
                      aria-label="Clear grade filter"
                      onClick={() => setGradeFilter("")}
                      className="cursor-pointer hover:text-[#F3F0E8]"
                    >
                      <X className="h-2.5 w-2.5" aria-hidden="true" />
                    </button>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Desktop Column Headers */}
        <div
          aria-hidden="true"
          className="hidden border-b border-[#F3F0E8]/8 bg-[#101411]/45 px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-[#7E8A80] md:grid md:grid-cols-[minmax(0,1fr)_175px_124px_66px_88px_104px] md:items-center md:gap-3"
        >
          <span>Lesson</span>
          <span>Subject / Grade</span>
          <span>Status</span>
          <span>Time</span>
          <span>Updated</span>
          <span className="text-right">Action</span>
        </div>

        {/* Loading / Error / Empty States */}
        {listState === "loading" && (
          <div
            role="status"
            className="flex items-center justify-center gap-2.5 px-4 py-12 text-xs text-[#A6B0A8]"
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#8FAF94]" />
            Loading lessons...
          </div>
        )}

        {listState === "error" && (
          <div className="p-4">
            <p
              role="alert"
              className="rounded-xl border border-[#D97373]/40 bg-[#101411]/85 px-4 py-3 text-xs text-[#F4C2C2]"
            >
              {listError}
            </p>
          </div>
        )}

        {listState === "loaded" && lessons.length === 0 && (
          <div className="px-4 py-12 text-center">
            <BookOpen className="mx-auto h-5 w-5 text-[#7E8A80]" aria-hidden="true" />
            <p className="mt-2.5 text-sm font-medium text-[#F3F0E8]">No lessons found</p>
            <p className="mt-1 text-xs text-[#A6B0A8]">
              {hasAnyFilter
                ? "Try clearing your search or status filters."
                : "Create a blank lesson or start from a Pre-K–12 instructional blueprint."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {hasAnyFilter ? (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-[#F3F0E8]/16 bg-[#222B24] px-3 text-xs font-medium text-[#F3F0E8] hover:border-[#8FAF94]/45"
                >
                  Clear Filters
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setTemplateGalleryOpen(true)}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#F3F0E8]/16 bg-[#222B24] px-3 text-xs font-medium text-[#F3F0E8] hover:border-[#8FAF94]/45"
                  >
                    <LayoutTemplate className="h-3.5 w-3.5 text-[#D6C29F]" aria-hidden="true" />
                    Browse Templates
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#8FAF94] px-3 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    New Lesson
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* High-Density Single-Line Lesson Rows */}
        {listState === "loaded" && lessons.length > 0 && (
          <ul className="divide-y divide-[#F3F0E8]/8">
            {lessons.map((item) => {
              const l = item.lesson;
              const isPublished = l.latest_published_version_number > 0;
              const subjectGrade = [l.subject.trim(), l.grade_band.trim()]
                .filter(Boolean)
                .join(" · ");

              return (
                <li
                  key={l.id}
                  className="group transition-colors hover:bg-[#222B24]/55"
                >
                  <div className="flex flex-col gap-2 px-4 py-2.5 md:grid md:min-h-[48px] md:grid-cols-[minmax(0,1fr)_175px_124px_66px_88px_104px] md:items-center md:gap-3 md:py-2">
                    {/* Col 1: Lesson Title */}
                    <div className="flex min-w-0 items-center justify-between gap-2 md:justify-start">
                      <Link
                        to={`/lessons/${l.id}`}
                        className="truncate text-sm font-medium text-[#F3F0E8] transition-colors hover:text-[#8FAF94]"
                      >
                        {l.title}
                      </Link>

                      {/* Mobile Actions inline on row 1 */}
                      <div className="flex shrink-0 items-center gap-1.5 md:hidden">
                        <Link
                          to={`/lessons/${l.id}`}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-2.5 text-[11px] font-medium text-[#8FAF94]"
                        >
                          {item.can_edit ? "Open" : "View"}
                        </Link>
                        <LessonRowMenu
                          item={item}
                          onDuplicate={() => void handleDuplicate(item)}
                          onArchiveToggle={() => void handleArchiveToggle(item)}
                          onRequestDelete={() => setDeleteTarget(item)}
                        />
                      </div>
                    </div>

                    {/* Col 2: Subject / Grade */}
                    <div className="hidden min-w-0 items-center gap-1.5 text-xs md:flex">
                      {l.subject.trim() ? (
                        <span className="truncate text-[#C7CFC8]">
                          <span className="text-[#8FAF94]">{l.subject.trim()}</span>
                          {l.grade_band.trim() && (
                            <span className="text-[#7E8A80]"> · {l.grade_band.trim()}</span>
                          )}
                        </span>
                      ) : l.grade_band.trim() ? (
                        <span className="truncate text-[#A6B0A8]">{l.grade_band.trim()}</span>
                      ) : (
                        <span className="text-[#6E7A70]">—</span>
                      )}
                    </div>

                    {/* Col 3: Status / Version */}
                    <div className="hidden items-center md:flex">
                      {l.status === "archived" ? (
                        <span className="inline-flex items-center rounded-full border border-[#F3F0E8]/12 bg-[#101411]/70 px-2 py-0.5 text-[10px] font-medium text-[#7E8A80]">
                          Archived
                        </span>
                      ) : isPublished ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-2 py-0.5 text-[10px] font-semibold text-[#8FAF94]">
                          Published · v{l.latest_published_version_number}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-[#D6C29F]/28 bg-[#D6C29F]/10 px-2 py-0.5 text-[10px] font-medium text-[#D6C29F]">
                          Draft
                        </span>
                      )}
                    </div>

                    {/* Col 4: Duration */}
                    <div className="hidden items-center text-xs tabular-nums text-[#A6B0A8] md:flex">
                      {typeof l.estimated_duration_minutes === "number" &&
                      l.estimated_duration_minutes > 0 ? (
                        <span>{l.estimated_duration_minutes}m</span>
                      ) : (
                        <span className="text-[#6E7A70]">—</span>
                      )}
                    </div>

                    {/* Col 5: Updated */}
                    <div className="hidden items-center text-[11px] tabular-nums text-[#7E8A80] md:flex">
                      {formatCompactDate(l.updated_at)}
                    </div>

                    {/* Col 6: Explicit Open Pill + ••• Menu (Desktop) */}
                    <div className="hidden shrink-0 items-center justify-end gap-1.5 md:flex">
                      <Link
                        to={`/lessons/${l.id}`}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-2.5 text-[11px] font-medium text-[#8FAF94] transition-colors hover:bg-[#8FAF94]/22"
                      >
                        <span>{item.can_edit ? "Open" : "View"}</span>
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                      <LessonRowMenu
                        item={item}
                        onDuplicate={() => void handleDuplicate(item)}
                        onArchiveToggle={() => void handleArchiveToggle(item)}
                        onRequestDelete={() => setDeleteTarget(item)}
                      />
                    </div>

                    {/* Mobile Metadata Sub-Row (<md) */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#A6B0A8] md:hidden">
                      {l.status === "archived" ? (
                        <span className="rounded-full border border-[#F3F0E8]/12 bg-[#101411]/70 px-2 py-0.5 text-[10px] text-[#7E8A80]">
                          Archived
                        </span>
                      ) : isPublished ? (
                        <span className="rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-2 py-0.5 text-[10px] font-semibold text-[#8FAF94]">
                          Published · v{l.latest_published_version_number}
                        </span>
                      ) : (
                        <span className="rounded-full border border-[#D6C29F]/28 bg-[#D6C29F]/10 px-2 py-0.5 text-[10px] text-[#D6C29F]">
                          Draft
                        </span>
                      )}
                      {subjectGrade && <span className="truncate">{subjectGrade}</span>}
                      {typeof l.estimated_duration_minutes === "number" &&
                        l.estimated_duration_minutes > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {l.estimated_duration_minutes}m
                          </span>
                        )}
                      <span className="text-[#7E8A80]">{formatCompactDate(l.updated_at)}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Delete Draft Confirmation Modal */}
      {deleteTarget && (
        <OverlayPortal>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-lesson-title"
            aria-describedby="delete-lesson-desc"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#101411]/78 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-md rounded-2xl border border-[#D97373]/35 bg-[#181F1A] p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 text-[#F4C2C2]">
                  <Trash2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <h2
                    id="delete-lesson-title"
                    className="font-display text-lg font-semibold text-[#F3F0E8]"
                  >
                    Delete Unpublished Draft
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Close delete confirmation"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/14 text-[#A6B0A8] hover:bg-[#222B24] hover:text-[#F3F0E8] disabled:opacity-50"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <p id="delete-lesson-desc" className="mt-3 text-sm leading-relaxed text-[#A6B0A8]">
                Permanently delete draft{" "}
                <span className="font-medium text-[#F3F0E8]">
                  &ldquo;{deleteTarget.lesson.title}&rdquo;
                </span>
                ? This action removes all sections and blocks in this draft and cannot be undone.
              </p>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="min-h-9 cursor-pointer rounded-xl border border-[#F3F0E8]/14 px-4 py-1.5 text-xs font-medium text-[#A6B0A8] hover:text-[#F3F0E8] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-9 cursor-pointer rounded-xl border border-[#D97373]/50 bg-[#D97373]/22 px-4 py-1.5 text-xs font-semibold text-[#F4C2C2] transition-colors hover:bg-[#D97373]/32 disabled:opacity-50"
                >
                  {deleting ? "Deleting..." : "Delete Draft"}
                </button>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}

      {/* Create Lesson Modal */}
      {createOpen && (
        <OverlayPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-lesson-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#101411]/78 p-4 backdrop-blur-sm"
          >
            <form
              onSubmit={(e) => void handleCreateSubmit(e)}
              className="w-full max-w-lg rounded-2xl border border-[#F3F0E8]/16 bg-[#181F1A] p-6"
            >
              <div className="flex items-center justify-between">
                <h2
                  id="create-lesson-title"
                  className="font-display text-lg font-semibold text-[#F3F0E8]"
                >
                  Create New Lesson
                </h2>
                <button
                  type="button"
                  aria-label="Close create lesson modal"
                  onClick={() => setCreateOpen(false)}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/14 text-[#A6B0A8] hover:bg-[#222B24] hover:text-[#F3F0E8]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#E3E1D8]">
                    Lesson Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Equivalent Fractions & Visual Models"
                    className="mt-1 w-full rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/85 px-3 py-2 text-sm text-[#F3F0E8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#E3E1D8]">Subject</label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Mathematics"
                      className="mt-1 w-full rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/85 px-3 py-2 text-xs text-[#F3F0E8] focus-visible:border-[#8FAF94] focus-visible:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#E3E1D8]">
                      Grade / Level
                    </label>
                    <input
                      type="text"
                      value={gradeBand}
                      onChange={(e) => setGradeBand(e.target.value)}
                      placeholder="Grades 3-5"
                      className="mt-1 w-full rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/85 px-3 py-2 text-xs text-[#F3F0E8] focus-visible:border-[#8FAF94] focus-visible:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#E3E1D8]">Topic</label>
                    <input
                      type="text"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder="Fractions"
                      className="mt-1 w-full rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/85 px-3 py-2 text-xs text-[#F3F0E8] focus-visible:border-[#8FAF94] focus-visible:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#E3E1D8]">
                      Estimated Duration (min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/85 px-3 py-2 text-xs text-[#F3F0E8] focus-visible:border-[#8FAF94] focus-visible:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#E3E1D8]">
                    Age-Appropriate Density Mode
                  </label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {DENSITY_MODE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDensityMode(opt.value)}
                        className={`cursor-pointer rounded-xl border p-2 text-left transition-colors ${
                          densityMode === opt.value
                            ? "border-[#8FAF94]/60 bg-[#8FAF94]/16 text-[#F3F0E8]"
                            : "border-[#F3F0E8]/12 bg-[#101411]/70 text-[#A6B0A8] hover:border-[#F3F0E8]/24"
                        }`}
                      >
                        <p className="text-xs font-semibold">{opt.label}</p>
                        <p className="text-[10px] text-[#A6B0A8]">{opt.subtitle}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="min-h-9 cursor-pointer rounded-xl border border-[#F3F0E8]/14 px-4 py-1.5 text-xs font-medium text-[#A6B0A8] hover:text-[#F3F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="min-h-9 cursor-pointer rounded-xl bg-[#8FAF94] px-4 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8] disabled:opacity-60"
                >
                  {creating ? "Creating..." : "Create & Open Studio"}
                </button>
              </div>
            </form>
          </div>
        </OverlayPortal>
      )}

      <TemplateGalleryModal
        open={templateGalleryOpen}
        onClose={() => setTemplateGalleryOpen(false)}
        onLessonCreated={(created) => navigate(`/lessons/${created.lesson.id}`)}
      />
    </motion.div>
  );
}

interface LessonRowMenuProps {
  item: LessonListItem;
  onDuplicate: () => void;
  onArchiveToggle: () => void;
  onRequestDelete: () => void;
}

function LessonRowMenu({
  item,
  onDuplicate,
  onArchiveToggle,
  onRequestDelete,
}: LessonRowMenuProps) {
  const l = item.lesson;
  const canDeleteDraft = item.can_edit && l.latest_published_version_number === 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${l.title}`}
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/12 bg-[#101411]/70 text-[#A6B0A8] transition-colors hover:border-[#F3F0E8]/26 hover:text-[#F3F0E8]"
        >
          <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-48 rounded-xl border border-[#F3F0E8]/14 bg-[#1A221C]/96 p-1.5 text-[#F3F0E8] shadow-none backdrop-blur-md"
      >
        <DropdownMenuItem
          onSelect={onDuplicate}
          className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[#F3F0E8] focus:bg-[#222B24]"
        >
          <Copy className="h-3.5 w-3.5 text-[#A6B0A8]" aria-hidden="true" />
          Duplicate Lesson
        </DropdownMenuItem>

        {item.can_edit && (
          <DropdownMenuItem
            onSelect={onArchiveToggle}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[#D6C29F] focus:bg-[#D6C29F]/12 focus:text-[#D6C29F]"
          >
            {l.status === "archived" ? (
              <>
                <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                Restore from Archive
              </>
            ) : (
              <>
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                Archive Lesson
              </>
            )}
          </DropdownMenuItem>
        )}

        {canDeleteDraft && (
          <>
            <DropdownMenuSeparator className="my-1 bg-[#F3F0E8]/10" />
            <DropdownMenuItem
              onSelect={onRequestDelete}
              className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[#F4C2C2] focus:bg-[#D97373]/16 focus:text-[#F4C2C2]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete Draft
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
