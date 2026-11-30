import { useCallback, useEffect, useState } from "react";
import { Clock, CornerDownRight, Eye, History, Lock, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { AuthApiError } from "@/lib/auth";
import {
  blockTypeLabel,
  getLessonVersion,
  listLessonVersions,
  stageTagLabel,
  type LessonVersionDetail,
  type LessonVersionSummary,
} from "@/lib/lessons";
import { BlockRenderer } from "@/components/studio/BlockRenderer";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

interface VersionHistoryDrawerProps {
  open: boolean;
  lessonId: string;
  canEdit: boolean;
  onClose: () => void;
  onRestoreVersion: (versionNumber: number) => Promise<void>;
  onPreviewSnapshot?: (detail: LessonVersionDetail) => void;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function VersionHistoryDrawer({
  open,
  lessonId,
  canEdit,
  onClose,
  onRestoreVersion,
  onPreviewSnapshot,
}: VersionHistoryDrawerProps) {
  const [versions, setVersions] = useState<LessonVersionSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedNum, setSelectedNum] = useState<number | null>(null);
  const [detail, setDetail] = useState<LessonVersionDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [confirmRestoreNum, setConfirmRestoreNum] = useState<number | null>(null);
  const [restoring, setRestoring] = useState(false);

  const loadDetail = useCallback(
    async (verNum: number) => {
      setSelectedNum(verNum);
      setConfirmRestoreNum(null);
      setLoadingDetail(true);
      try {
        const res = await getLessonVersion(lessonId, verNum);
        setDetail(res);
      } catch (err) {
        toast.error(err instanceof AuthApiError ? err.message : "Unable to load version snapshot.");
      } finally {
        setLoadingDetail(false);
      }
    },
    [lessonId],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingList(true);
    setConfirmRestoreNum(null);
    void (async () => {
      try {
        const res = await listLessonVersions(lessonId);
        if (cancelled) return;
        setVersions(res.versions);
        if (res.versions.length > 0) {
          void loadDetail(res.versions[0].version_number);
        } else {
          setSelectedNum(null);
          setDetail(null);
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(
            err instanceof AuthApiError ? err.message : "Unable to load version history.",
          );
        }
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, lessonId, loadDetail]);

  if (!open) return null;

  const handleConfirmRestore = async () => {
    if (confirmRestoreNum === null) return;
    setRestoring(true);
    try {
      await onRestoreVersion(confirmRestoreNum);
      setConfirmRestoreNum(null);
      onClose();
    } finally {
      setRestoring(false);
    }
  };

  const roots = detail
    ? detail.snapshot.sections
        .filter((s) => !s.parent_section_id)
        .sort((a, b) => a.position - b.position)
    : [];

  return (
    <OverlayPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="version-history-title"
        className="fixed inset-0 z-50 flex justify-end bg-[#101411]/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !restoring) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-4xl flex-col border-l border-[#F3F0E8]/14 bg-[#181F1A]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#F3F0E8]/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <History className="h-4 w-4 text-[#8FAF94]" aria-hidden="true" />
            <div>
              <h2
                id="version-history-title"
                className="font-display text-lg font-semibold text-[#F3F0E8]"
              >
                Published Version History
              </h2>
              <p className="text-[11px] text-[#A6B0A8]">
                Every published version is immutable. Restoring copies a snapshot into your editable
                draft.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={restoring}
            aria-label="Close version history"
            onClick={onClose}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/14 text-[#A6B0A8] hover:bg-[#222B24] hover:text-[#F3F0E8]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body Split: Left Version Timeline + Right Immutable Snapshot Viewer */}
        <div className="grid min-h-0 flex-1 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="overflow-y-auto border-b border-[#F3F0E8]/10 p-3.5 lg:border-r lg:border-b-0">
            {loadingList && <p className="text-xs text-[#A6B0A8]">Loading versions...</p>}
            {!loadingList && versions.length === 0 && (
              <p className="text-xs text-[#A6B0A8]">No published versions yet.</p>
            )}
            <ul className="space-y-2">
              {versions.map((v) => {
                const active = selectedNum === v.version_number;
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      onClick={() => void loadDetail(v.version_number)}
                      className={`w-full cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                        active
                          ? "border-[#8FAF94]/50 bg-[#8FAF94]/14"
                          : "border-[#F3F0E8]/10 bg-[#101411]/60 hover:border-[#F3F0E8]/22"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-display text-sm font-semibold text-[#F3F0E8]">
                          <Lock className="h-3 w-3 text-[#8FAF94]" aria-hidden="true" />v
                          {v.version_number}
                        </span>
                        <span className="text-[10px] text-[#A6B0A8]">
                          {formatDateTime(v.created_at)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-[#C7CFC8]">
                        {v.change_summary || "No release notes provided."}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          <section className="flex min-h-0 flex-col overflow-y-auto p-5">
            {loadingDetail && <p className="text-xs text-[#A6B0A8]">Loading snapshot...</p>}
            {!loadingDetail && detail && (
              <div className="space-y-4">
                <div className="flex flex-col gap-3 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/14 px-2 py-0.5 text-[11px] font-semibold text-[#8FAF94]">
                        Immutable v{detail.version.version_number}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#A6B0A8]">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatDateTime(detail.version.created_at)}
                      </span>
                    </div>
                    <h3 className="mt-1.5 font-display text-lg font-semibold text-[#F3F0E8]">
                      {detail.snapshot.title}
                    </h3>
                    {detail.version.change_summary && (
                      <p className="mt-0.5 text-xs text-[#C7CFC8]">
                        {detail.version.change_summary}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {onPreviewSnapshot && (
                      <button
                        type="button"
                        onClick={() => onPreviewSnapshot(detail)}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#8FAF94]/40 bg-[#8FAF94]/14 px-3 py-1.5 text-xs font-semibold text-[#8FAF94] hover:bg-[#8FAF94]/24"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Open in Preview
                      </button>
                    )}

                    {canEdit && confirmRestoreNum !== detail.version.version_number && (
                      <button
                        type="button"
                        onClick={() => setConfirmRestoreNum(detail.version.version_number)}
                        className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#D6C29F]/40 bg-[#D6C29F]/12 px-3.5 py-1.5 text-xs font-semibold text-[#D6C29F] hover:bg-[#D6C29F]/22"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Restore into Draft
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Restore Confirmation Banner (no window.confirm) */}
                {confirmRestoreNum === detail.version.version_number && (
                  <div
                    role="alertdialog"
                    className="flex flex-col gap-3 rounded-xl border border-[#D6C29F]/45 bg-[#D6C29F]/10 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <p className="text-xs text-[#F3F0E8]">
                      Replace your current editable draft with immutable snapshot{" "}
                      <strong>v{detail.version.version_number}</strong>? All published versions
                      remain untouched.
                    </p>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => setConfirmRestoreNum(null)}
                        className="min-h-8 cursor-pointer rounded-lg border border-[#F3F0E8]/16 px-3 py-1 text-xs text-[#A6B0A8] hover:text-[#F3F0E8]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => void handleConfirmRestore()}
                        className="min-h-8 cursor-pointer rounded-lg bg-[#D6C29F] px-3 py-1 text-xs font-semibold text-[#101411] hover:bg-[#E4D3B5] disabled:opacity-60"
                      >
                        {restoring ? "Restoring..." : "Confirm Restore"}
                      </button>
                    </div>
                  </div>
                )}

                {/* Read-Only Rendered Sections & Blocks */}
                <div className="space-y-4">
                  {roots.map((root, rootIdx) => {
                    const subs = detail.snapshot.sections
                      .filter((s) => s.parent_section_id === root.id)
                      .sort((a, b) => a.position - b.position);
                    const renderSection = (
                      sec: typeof root,
                      isSub: boolean,
                      prefix: string,
                    ) => {
                      const secBlocks = detail.snapshot.blocks
                        .filter((b) => b.section_id === sec.id)
                        .sort((a, b) => a.position - b.position);
                      return (
                        <div
                          key={sec.id}
                          className={`space-y-3 rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/55 p-4 ${
                            isSub ? "ml-4" : ""
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            {isSub && (
                              <CornerDownRight
                                className="h-3.5 w-3.5 text-[#7E8A80]"
                                aria-hidden="true"
                              />
                            )}
                            <h4 className="font-display text-sm font-semibold text-[#F3F0E8]">
                              {prefix}
                              {sec.title}
                            </h4>
                            {sec.stage_tag && (
                              <span className="rounded-full border border-[#F3F0E8]/12 bg-[#181F1A] px-2 py-0.5 text-[10px] text-[#D6C29F]">
                                {stageTagLabel(sec.stage_tag)}
                              </span>
                            )}
                          </div>

                          <div className="space-y-3">
                            {secBlocks.map((blk) => (
                              <div key={blk.id} className="space-y-1">
                                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#7E8A80]">
                                  {blockTypeLabel(blk.block_type)}
                                </span>
                                <BlockRenderer
                                  block={blk}
                                  editable={false}
                                  resourceAvailability={detail.resource_availability}
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    };

                    return (
                      <div key={root.id} className="space-y-2.5">
                        {renderSection(root, false, `${rootIdx + 1}. `)}
                        {subs.map((sub) => renderSection(sub, true, ""))}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
      </div>
    </OverlayPortal>
  );
}
