import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  Clock,
  Copy,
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
  densityModeLabel,
  duplicateLesson,
  listLessons,
  unarchiveLesson,
  type DensityMode,
  type LessonListItem,
} from "@/lib/lessons";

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

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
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

  const [createOpen, setCreateOpen] = useState(false);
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

  if (!activeMembership) {
    return (
      <section className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 p-6 backdrop-blur-md">
        <h1 className="font-display text-2xl font-semibold text-[#F3F0E8]">Lesson Studio</h1>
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
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 28 }}
      className="space-y-6"
    >
      {/* Header & Create CTA */}
      <section className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 p-6 backdrop-blur-md">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F3F0E8]">
              Lesson Studio
            </h1>
            <p className="mt-1 text-sm text-[#A6B0A8]">
              Design structured Pre-K–12 lessons with 2-level outlines, rich content blocks, and
              attached reference files for{" "}
              <span className="text-[#F3F0E8]">{activeMembership.tenant_name}</span>.
            </p>
          </div>

          <motion.button
            whileTap={{ scale: 0.985 }}
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-2 rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Lesson
          </motion.button>
        </div>

        {/* Search & Filters */}
        <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/70 p-1">
            {statusTabs.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.label}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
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
            <div className="relative flex-1 sm:flex-none">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#A6B0A8]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search lessons"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title or topic..."
                className="min-h-9 w-full rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/85 py-1.5 pr-3 pl-9 text-xs text-[#F3F0E8] placeholder:text-[#7E8A80] focus-visible:border-[#8FAF94] focus-visible:outline-none sm:w-48"
              />
            </div>

            <input
              type="text"
              aria-label="Filter by subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              placeholder="Subject..."
              className="min-h-9 w-32 rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/85 px-3 py-1.5 text-xs text-[#F3F0E8] placeholder:text-[#7E8A80] focus-visible:border-[#8FAF94] focus-visible:outline-none"
            />
            <input
              type="text"
              aria-label="Filter by grade band"
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              placeholder="Grade..."
              className="min-h-9 w-28 rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/85 px-3 py-1.5 text-xs text-[#F3F0E8] placeholder:text-[#7E8A80] focus-visible:border-[#8FAF94] focus-visible:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Lesson List */}
      <section className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 p-6 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#8FAF94]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#F3F0E8]">Workspace Lessons</h2>
        </div>

        {listState === "loading" && (
          <p role="status" className="mt-5 text-sm text-[#A6B0A8]">
            Loading lessons...
          </p>
        )}

        {listState === "error" && (
          <p
            role="alert"
            className="mt-5 rounded-xl border border-[#D97373]/40 bg-[#101411]/85 px-4 py-3 text-sm text-[#F4C2C2]"
          >
            {listError}
          </p>
        )}

        {listState === "loaded" && lessons.length === 0 && (
          <div className="mt-5 rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/55 px-4 py-10 text-center">
            <p className="text-sm font-medium text-[#F3F0E8]">No lessons found</p>
            <p className="mt-1 text-xs text-[#A6B0A8]">
              {search || subjectFilter || gradeFilter || statusFilter
                ? "Try clearing your search or status filters."
                : "Create your first structured lesson to open Lesson Studio."}
            </p>
          </div>
        )}

        {listState === "loaded" && lessons.length > 0 && (
          <ul className="mt-4 divide-y divide-[#F3F0E8]/10">
            {lessons.map((item) => {
              const l = item.lesson;
              return (
                <li
                  key={l.id}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/lessons/${l.id}`}
                      className="block truncate font-display text-base font-semibold text-[#F3F0E8] hover:text-[#8FAF94]"
                    >
                      {l.title}
                    </Link>
                    {l.description && (
                      <p className="mt-0.5 line-clamp-1 text-xs text-[#A6B0A8]">{l.description}</p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#A6B0A8]">
                      <span className="rounded-full border border-[#F3F0E8]/14 bg-[#222B24] px-2 py-0.5 capitalize text-[#E3E1D8]">
                        {l.status}
                      </span>
                      {l.latest_published_version_number > 0 && (
                        <span className="rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/14 px-2 py-0.5 text-[10px] font-semibold text-[#8FAF94]">
                          v{l.latest_published_version_number}
                        </span>
                      )}
                      {l.subject && (
                        <span className="rounded-full border border-[#8FAF94]/30 bg-[#8FAF94]/10 px-2 py-0.5 text-[#8FAF94]">
                          {l.subject}
                        </span>
                      )}
                      {l.grade_band && <span>{l.grade_band}</span>}
                      <span>{densityModeLabel(l.density_mode)}</span>
                      {typeof l.estimated_duration_minutes === "number" &&
                        l.estimated_duration_minutes > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {l.estimated_duration_minutes} min
                          </span>
                        )}
                      <span>Updated {formatDate(l.updated_at)}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link
                      to={`/lessons/${l.id}`}
                      className="inline-flex min-h-8 items-center rounded-lg border border-[#8FAF94]/40 bg-[#8FAF94]/14 px-3 py-1 text-xs font-medium text-[#8FAF94] hover:bg-[#8FAF94]/24"
                    >
                      {item.can_edit ? "Open Studio" : "View"}
                    </Link>
                    <button
                      type="button"
                      title="Duplicate lesson"
                      onClick={() => void handleDuplicate(item)}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#F3F0E8]/14 bg-[#101411]/75 px-2.5 py-1 text-xs text-[#A6B0A8] hover:text-[#F3F0E8]"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    {item.can_edit && (
                      <button
                        type="button"
                        title={l.status === "archived" ? "Unarchive lesson" : "Archive lesson"}
                        onClick={() => void handleArchiveToggle(item)}
                        className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#F3F0E8]/14 bg-[#101411]/75 px-2.5 py-1 text-xs text-[#A6B0A8] hover:text-[#D6C29F]"
                      >
                        {l.status === "archived" ? (
                          <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    )}
                    {item.can_edit && l.latest_published_version_number === 0 && (
                      <button
                        type="button"
                        title="Delete unpublished draft"
                        onClick={() => setDeleteTarget(item)}
                        className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#D97373]/30 bg-[#D97373]/10 px-2.5 py-1 text-xs text-[#F4C2C2] hover:bg-[#D97373]/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Delete Draft Confirmation Modal */}
      {deleteTarget && (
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
      )}

      {/* Create Lesson Modal */}
      {createOpen && (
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
                <label className="block text-xs font-medium text-[#E3E1D8]">Lesson Title *</label>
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
                  <label className="block text-xs font-medium text-[#E3E1D8]">Grade / Level</label>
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
      )}
    </motion.div>
  );
}
