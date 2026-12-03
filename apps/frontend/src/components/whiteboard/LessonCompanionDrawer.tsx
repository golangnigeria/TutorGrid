import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  PlusCircle,
  RefreshCw,
  X,
} from "lucide-react";
import {
  blockTypeLabel,
  type LessonBlock,
  type LessonVersionDetail,
  type MathEquationPayload,
  type ResourceAttachmentPayload,
  type TeacherNotePayload,
  type TiptapJSONDoc,
  type WorkedExamplePayload,
} from "@/lib/lessons";
import { extractPlainTextFromTiptap } from "@/whiteboard/education/lessonImporter";

interface LessonCompanionDrawerProps {
  open: boolean;
  lessonId: string;
  pinnedVersionNumber: number;
  latestVersionNumber: number | null;
  detail: LessonVersionDetail | null;
  loading: boolean;
  canEdit: boolean;
  onClose: () => void;
  onSendBlockToPage: (block: LessonBlock) => void;
  onSwitchToLatestVersion: () => void;
  onAppendLatestVersionPages: () => void;
  onOpenImportAnother: () => void;
}

function blockPreviewText(block: LessonBlock): string {
  switch (block.block_type) {
    case "rich_text":
      return (
        extractPlainTextFromTiptap(block.payload as TiptapJSONDoc).slice(0, 88) ||
        "Rich text notes"
      );
    case "math_equation":
      return (block.payload as MathEquationPayload).latex || "Equation";
    case "worked_example":
      return (block.payload as WorkedExamplePayload).prompt || "Worked example";
    case "resource_attachment":
      return (block.payload as ResourceAttachmentPayload).filename || "Reference file";
    case "teacher_note":
      return (
        extractPlainTextFromTiptap((block.payload as TeacherNotePayload).body).slice(0, 72) ||
        "Teacher note"
      );
    default:
      return blockTypeLabel(block.block_type);
  }
}

export function LessonCompanionDrawer({
  open,
  lessonId,
  pinnedVersionNumber,
  latestVersionNumber,
  detail,
  loading,
  canEdit,
  onClose,
  onSendBlockToPage,
  onSwitchToLatestVersion,
  onAppendLatestVersionPages,
  onOpenImportAnother,
}: LessonCompanionDrawerProps) {
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [showObjectives, setShowObjectives] = useState(true);

  if (!open) return null;

  const hasNewerVersion =
    latestVersionNumber !== null && latestVersionNumber > pinnedVersionNumber;

  const snap = detail?.snapshot;
  const sections = [...(snap?.sections ?? [])].sort(
    (a, b) => a.position - b.position,
  );
  const blocks = [...(snap?.blocks ?? [])].sort(
    (a, b) => a.position - b.position,
  );

  return (
    <aside className="z-20 flex h-full w-80 shrink-0 flex-col border-r border-white/10 bg-[#181F1A]/94 backdrop-blur-md">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-white/10 px-3.5 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#8FAF94]" />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8FAF94]">
              Lesson Companion · v{pinnedVersionNumber}
            </span>
          </div>
          <h3 className="mt-1 truncate font-display text-sm font-semibold text-[#F3F0E8]">
            {snap?.title || "Pinned Published Lesson"}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close Lesson Companion"
          className="rounded-lg p-1 text-[#A6B0A8] hover:bg-white/10 hover:text-[#F3F0E8]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Non-destructive v(N+1) Update Banner */}
      {hasNewerVersion && (
        <div className="border-b border-[#D6C29F]/30 bg-[#D6C29F]/12 px-3.5 py-2.5 text-xs">
          <p className="font-medium text-[#F3F0E8]">
            Version v{latestVersionNumber} is now published
          </p>
          <p className="mt-0.5 text-[11px] text-[#D6C29F]">
            Your board stays pinned to v{pinnedVersionNumber} so edits are never
            overwritten.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={onSwitchToLatestVersion}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#D6C29F]/45 bg-[#101411]/80 px-2 py-1 text-[11px] font-medium text-[#F3F0E8] hover:bg-[#101411]"
            >
              <RefreshCw className="h-3 w-3 text-[#D6C29F]" />
              View v{latestVersionNumber}
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={onAppendLatestVersionPages}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#8FAF94]/45 bg-[#8FAF94]/20 px-2 py-1 text-[11px] font-medium text-[#F3F0E8] hover:bg-[#8FAF94]/30"
              >
                <ArrowUpRight className="h-3 w-3 text-[#8FAF94]" />
                Append v{latestVersionNumber} Pages
              </button>
            )}
          </div>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {loading ? (
          <p className="py-10 text-center text-xs text-[#A6B0A8]">
            Loading pinned lesson snapshot...
          </p>
        ) : !snap ? (
          <p className="py-8 text-center text-xs text-[#A6B0A8]">
            Pinned snapshot unavailable.
          </p>
        ) : (
          <>
            {/* Objectives & Prep Notes */}
            {((snap.instructional_meta?.learning_objectives?.length ?? 0) > 0 ||
              snap.instructional_meta?.teacher_prep_notes) && (
              <div className="rounded-xl border border-white/10 bg-[#101411]/65 p-2.5">
                <button
                  type="button"
                  onClick={() => setShowObjectives((v) => !v)}
                  className="flex w-full items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#D6C29F]"
                >
                  <span>Objectives &amp; Prep</span>
                  {showObjectives ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
                {showObjectives && (
                  <div className="mt-2 space-y-1.5 text-[11px] text-[#E3E1D8]">
                    {snap.instructional_meta.learning_objectives.map(
                      (obj, i) => (
                        <p key={`lo-${i}`}>• {obj}</p>
                      ),
                    )}
                    {snap.instructional_meta.teacher_prep_notes && (
                      <p className="border-t border-white/8 pt-1.5 italic text-[#D6C29F]">
                        Prep: {snap.instructional_meta.teacher_prep_notes}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Outline Sections & Send-to-Page Blocks */}
            <div className="space-y-2">
              {sections.map((sec) => {
                const secBlocks = blocks.filter((b) => b.section_id === sec.id);
                const isOpen = expandedSections[sec.id] ?? true;
                return (
                  <div
                    key={sec.id}
                    className={`rounded-xl border border-white/10 bg-[#101411]/60 ${
                      sec.parent_section_id ? "ml-3" : ""
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSections((prev) => ({
                          ...prev,
                          [sec.id]: !isOpen,
                        }))
                      }
                      className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left"
                    >
                      <span className="truncate text-xs font-semibold text-[#F3F0E8]">
                        {sec.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-[10px] text-[#A6B0A8]">
                        {secBlocks.length}
                        {isOpen ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )}
                      </span>
                    </button>

                    {isOpen && secBlocks.length > 0 && (
                      <div className="space-y-1.5 border-t border-white/8 p-2">
                        {secBlocks.map((blk) => (
                          <div
                            key={blk.id}
                            className="rounded-lg border border-white/8 bg-[#181F1A]/80 p-2"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span
                                className={`text-[10px] font-semibold uppercase tracking-wider ${
                                  blk.block_type === "teacher_note"
                                    ? "text-[#D6C29F]"
                                    : "text-[#8FAF94]"
                                }`}
                              >
                                {blockTypeLabel(blk.block_type)}
                              </span>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => onSendBlockToPage(blk)}
                                  title="Send this block onto the active whiteboard page"
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#8FAF94]/35 bg-[#8FAF94]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#F3F0E8] hover:bg-[#8FAF94]/28"
                                >
                                  <PlusCircle className="h-3 w-3 text-[#8FAF94]" />
                                  Send
                                </button>
                              )}
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] text-[#A6B0A8]">
                              {blockPreviewText(blk)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-2.5">
        <Link
          to={`/lessons/${lessonId}`}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A6B0A8] hover:text-[#F3F0E8]"
        >
          Open Lesson
          <ExternalLink className="h-3 w-3" />
        </Link>
        {canEdit && (
          <button
            type="button"
            onClick={onOpenImportAnother}
            className="cursor-pointer rounded-lg border border-white/12 px-2.5 py-1 text-[11px] text-[#F3F0E8] hover:border-[#8FAF94]/45"
          >
            Import Another
          </button>
        )}
      </div>
    </aside>
  );
}
