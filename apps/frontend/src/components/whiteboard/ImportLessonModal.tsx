import { useEffect, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Layers,
  Loader2,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  getLessonVersion,
  listLessons,
  listLessonVersions,
  type LessonListItem,
  type LessonVersionDetail,
  type LessonVersionSummary,
} from "@/lib/lessons";

interface ImportLessonModalProps {
  open: boolean;
  hasExistingObjects: boolean;
  onClose: () => void;
  onConfirmImport: (detail: LessonVersionDetail) => void;
}

export function ImportLessonModal({
  open,
  hasExistingObjects,
  onClose,
  onConfirmImport,
}: ImportLessonModalProps) {
  const [lessons, setLessons] = useState<LessonListItem[]>([]);
  const [loadingLessons, setLoadingLessons] = useState(false);
  const [search, setSearch] = useState("");

  const [selectedLesson, setSelectedLesson] = useState<LessonListItem | null>(
    null,
  );
  const [versions, setVersions] = useState<LessonVersionSummary[]>([]);
  const [selectedVersionNum, setSelectedVersionNum] = useState<number>(1);
  const [loadingVersionDetail, setLoadingVersionDetail] = useState(false);
  const [versionDetail, setVersionDetail] =
    useState<LessonVersionDetail | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingLessons(true);
    setSelectedLesson(null);
    setVersions([]);
    setVersionDetail(null);
    void (async () => {
      try {
        const res = await listLessons({ status: "published", limit: 50 });
        if (!cancelled) {
          const published = (res.lessons ?? []).filter(
            (item) => item.lesson.latest_published_version_number > 0,
          );
          setLessons(published);
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(
            err instanceof Error
              ? err.message
              : "Failed to load published lessons.",
          );
        }
      } finally {
        if (!cancelled) setLoadingLessons(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleSelectLesson = async (item: LessonListItem) => {
    setSelectedLesson(item);
    setVersionDetail(null);
    setLoadingVersionDetail(true);
    try {
      const verRes = await listLessonVersions(item.lesson.id);
      const list = verRes.versions ?? [];
      setVersions(list);
      const latest =
        list[0]?.version_number ?? item.lesson.latest_published_version_number;
      setSelectedVersionNum(latest);
      if (latest > 0) {
        const detail = await getLessonVersion(item.lesson.id, latest);
        setVersionDetail(detail);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load lesson snapshot.",
      );
    } finally {
      setLoadingVersionDetail(false);
    }
  };

  const handleSwitchVersion = async (verNum: number) => {
    if (!selectedLesson) return;
    setSelectedVersionNum(verNum);
    setLoadingVersionDetail(true);
    try {
      const detail = await getLessonVersion(selectedLesson.lesson.id, verNum);
      setVersionDetail(detail);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load lesson version.",
      );
    } finally {
      setLoadingVersionDetail(false);
    }
  };

  if (!open) return null;

  const filtered = lessons.filter(({ lesson }) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      lesson.title.toLowerCase().includes(q) ||
      lesson.subject.toLowerCase().includes(q) ||
      lesson.topic.toLowerCase().includes(q)
    );
  });

  const rootSections =
    versionDetail?.snapshot.sections.filter((s) => !s.parent_section_id) ?? [];

  return (
    <OverlayPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
        <div className="flex max-h-[84vh] w-full max-w-2xl flex-col rounded-2xl border border-[#F3F0E8]/15 bg-[#181F1A] p-5">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F3F0E8]">
                Import Published Lesson
              </h2>
              <p className="text-xs text-[#A6B0A8]">
                Pins an immutable lesson version onto your whiteboard and opens
                the Lesson Companion Drawer. Source lessons are never modified.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#A6B0A8] hover:bg-white/10 hover:text-[#F3F0E8]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid min-h-0 flex-1 gap-4 md:grid-cols-[1fr_1.05fr]">
            {/* Left: Published Lesson Picker */}
            <div className="flex min-h-0 flex-col gap-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A6B0A8]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search published lessons..."
                  className="w-full rounded-xl border border-white/12 bg-[#101411] py-2 pl-9 pr-3 text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
                />
              </div>

              <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
                {loadingLessons ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#A6B0A8]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#8FAF94]" />
                    Loading published lessons...
                  </div>
                ) : filtered.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#101411]/65 p-5 text-center text-xs text-[#A6B0A8]">
                    No published lessons found in this workspace yet. Publish a
                    lesson in Lesson Studio first to import an immutable
                    snapshot.
                  </div>
                ) : (
                  filtered.map((item) => {
                    const active = selectedLesson?.lesson.id === item.lesson.id;
                    return (
                      <button
                        key={item.lesson.id}
                        type="button"
                        onClick={() => void handleSelectLesson(item)}
                        className={`flex w-full cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                          active
                            ? "border-[#8FAF94]/55 bg-[#8FAF94]/15"
                            : "border-white/10 bg-[#101411]/65 hover:border-white/20"
                        }`}
                      >
                        <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#8FAF94]" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[#F3F0E8]">
                            {item.lesson.title}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-[#A6B0A8]">
                            {[
                              item.lesson.subject,
                              item.lesson.grade_band,
                              `v${item.lesson.latest_published_version_number}`,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Snapshot Version Preview */}
            <div className="flex min-h-0 flex-col rounded-xl border border-white/10 bg-[#101411]/70 p-3.5">
              {!selectedLesson ? (
                <div className="flex flex-1 flex-col items-center justify-center text-center text-xs text-[#A6B0A8]">
                  <Layers className="h-7 w-7 text-[#8FAF94]/60" />
                  <p className="mt-2 font-medium text-[#F3F0E8]">
                    Select a published lesson
                  </p>
                  <p className="mt-1 max-w-[230px] text-[11px]">
                    Inspect its sections, equations, worked examples, and
                    attached files before importing.
                  </p>
                </div>
              ) : loadingVersionDetail ? (
                <div className="flex flex-1 items-center justify-center gap-2 text-xs text-[#A6B0A8]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#8FAF94]" />
                  Loading immutable snapshot...
                </div>
              ) : versionDetail ? (
                <div className="flex min-h-0 flex-1 flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-display text-sm font-semibold text-[#F3F0E8]">
                      {versionDetail.snapshot.title}
                    </span>
                    <select
                      value={selectedVersionNum}
                      onChange={(e) =>
                        void handleSwitchVersion(Number(e.target.value))
                      }
                      aria-label="Published lesson version"
                      className="rounded-lg border border-white/15 bg-[#181F1A] px-2 py-1 text-xs text-[#8FAF94] outline-none"
                    >
                      {versions.map((v) => (
                        <option key={v.id} value={v.version_number}>
                          v{v.version_number}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11px] text-[#A6B0A8]">
                    <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5">
                      {rootSections.length}{" "}
                      {rootSections.length === 1 ? "page" : "pages"} generated
                    </span>
                    <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5">
                      {versionDetail.snapshot.blocks.length} blocks
                    </span>
                    <span className="rounded-full border border-[#D6C29F]/30 bg-[#D6C29F]/10 px-2 py-0.5 text-[#D6C29F]">
                      Teacher Notes → Teacher-Only
                    </span>
                  </div>

                  <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
                    {rootSections.map((sec, idx) => {
                      const blkCount = versionDetail.snapshot.blocks.filter(
                        (b) => b.section_id === sec.id,
                      ).length;
                      return (
                        <div
                          key={sec.id}
                          className="flex items-center justify-between rounded-lg border border-white/8 bg-[#181F1A]/80 px-2.5 py-2 text-xs"
                        >
                          <span className="truncate font-medium text-[#F3F0E8]">
                            {idx + 1}. {sec.title}
                          </span>
                          <span className="shrink-0 text-[11px] text-[#A6B0A8]">
                            {blkCount} {blkCount === 1 ? "block" : "blocks"}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <p className="rounded-lg border border-[#8FAF94]/25 bg-[#8FAF94]/10 px-2.5 py-2 text-[11px] text-[#C9E4CE]">
                    <CheckCircle2 className="mr-1 inline h-3.5 w-3.5 text-[#8FAF94]" />
                    {hasExistingObjects
                      ? "Imported pages will be appended non-destructively after your existing pages."
                      : "Your blank starter page will be replaced with the imported lesson pages."}
                  </p>
                </div>
              ) : null}
            </div>
          </div>

          {/* Footer */}
          <div className="mt-4 flex justify-end gap-2 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/12 px-4 py-2 text-xs text-[#A6B0A8] hover:text-[#F3F0E8]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!versionDetail || loadingVersionDetail}
              onClick={() => {
                if (versionDetail) {
                  onConfirmImport(versionDetail);
                }
              }}
              className="rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8] disabled:opacity-45"
            >
              Import v{selectedVersionNum} &amp; Open Companion
            </button>
          </div>
        </div>
      </div>
    </OverlayPortal>
  );
}
