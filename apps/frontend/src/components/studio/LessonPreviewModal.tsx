import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CornerDownRight,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Monitor,
  Presentation,
  Smartphone,
  Tablet,
  X,
} from "lucide-react";
import {
  DENSITY_MODE_OPTIONS,
  stageTagLabel,
  type DensityMode,
  type LessonSection,
  type LessonSnapshot,
  type ResourceRefInfo,
} from "@/lib/lessons";
import { BlockRenderer } from "@/components/studio/BlockRenderer";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

interface LessonPreviewModalProps {
  open: boolean;
  snapshot: LessonSnapshot | null;
  resourceAvailability: Record<string, ResourceRefInfo>;
  badgeLabel?: string;
  initialSectionId?: string | null;
  onClose: () => void;
}

type AudienceMode = "teacher" | "learner";
type PresentationMode = "document" | "slides";
type ViewportMode = "desktop" | "tablet" | "mobile";

interface OrderedSlide {
  section: LessonSection;
  parentTitle: string | null;
  numberLabel: string;
  isSub: boolean;
}

function densityWrapperClasses(mode: DensityMode): {
  canvas: string;
  title: string;
  sectionHeading: string;
  subHeading: string;
} {
  switch (mode) {
    case "early_learners":
      return {
        canvas: "space-y-6 text-[16px] leading-relaxed",
        title: "text-3xl",
        sectionHeading: "text-2xl",
        subHeading: "text-xl",
      };
    case "primary":
      return {
        canvas: "space-y-5 text-[15px] leading-relaxed",
        title: "text-2xl",
        sectionHeading: "text-xl",
        subHeading: "text-lg",
      };
    case "high_school":
      return {
        canvas: "space-y-3.5 text-[13.5px] leading-normal",
        title: "text-xl",
        sectionHeading: "text-lg",
        subHeading: "text-base",
      };
    case "middle":
    default:
      return {
        canvas: "space-y-4 text-sm leading-relaxed",
        title: "text-2xl",
        sectionHeading: "text-lg",
        subHeading: "text-base",
      };
  }
}

function viewportWidthClass(vp: ViewportMode): string {
  switch (vp) {
    case "mobile":
      return "mx-auto w-full max-w-[390px] rounded-3xl border border-[#F3F0E8]/22 bg-[#141A16]/95 p-4";
    case "tablet":
      return "mx-auto w-full max-w-[768px] rounded-2xl border border-[#F3F0E8]/18 bg-[#141A16]/92 p-6";
    case "desktop":
    default:
      return "mx-auto w-full max-w-4xl";
  }
}

export function LessonPreviewModal({
  open,
  snapshot,
  resourceAvailability,
  badgeLabel = "Live Draft Preview",
  initialSectionId = null,
  onClose,
}: LessonPreviewModalProps) {
  const [audience, setAudience] = useState<AudienceMode>("teacher");
  const [mode, setMode] = useState<PresentationMode>("document");
  const [density, setDensity] = useState<DensityMode>(snapshot?.density_mode ?? "middle");
  const [viewport, setViewport] = useState<ViewportMode>("desktop");
  const [slideIdx, setSlideIdx] = useState(0);
  const [speakerNotesOpen, setSpeakerNotesOpen] = useState(true);

  const orderedSlides = useMemo<OrderedSlide[]>(() => {
    if (!snapshot) return [];
    const roots = snapshot.sections
      .filter((s) => !s.parent_section_id)
      .sort((a, b) => a.position - b.position);

    const out: OrderedSlide[] = [];
    roots.forEach((root, rIdx) => {
      out.push({
        section: root,
        parentTitle: null,
        numberLabel: `${rIdx + 1}`,
        isSub: false,
      });
      const children = snapshot.sections
        .filter((s) => s.parent_section_id === root.id)
        .sort((a, b) => a.position - b.position);
      children.forEach((child, cIdx) => {
        out.push({
          section: child,
          parentTitle: root.title,
          numberLabel: `${rIdx + 1}.${cIdx + 1}`,
          isSub: true,
        });
      });
    });
    return out;
  }, [snapshot]);

  useEffect(() => {
    if (!open || !snapshot) return;
    setDensity(snapshot.density_mode ?? "middle");
    if (initialSectionId) {
      const idx = orderedSlides.findIndex((s) => s.section.id === initialSectionId);
      setSlideIdx(idx >= 0 ? idx : 0);
    } else {
      setSlideIdx(0);
    }
  }, [open, snapshot, initialSectionId, orderedSlides]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (mode === "slides" && orderedSlides.length > 0) {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          setSlideIdx((i) => Math.min(orderedSlides.length - 1, i + 1));
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          setSlideIdx((i) => Math.max(0, i - 1));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, mode, orderedSlides.length, onClose]);

  if (!open || !snapshot) return null;

  const dCls = densityWrapperClasses(density);
  const currentSlide = orderedSlides[Math.min(slideIdx, Math.max(0, orderedSlides.length - 1))] ?? null;

  const blocksForSection = (sectionId: string) =>
    snapshot.blocks
      .filter((b) => b.section_id === sectionId)
      .sort((a, b) => a.position - b.position);

  const visibleBlocksForSection = (sectionId: string) =>
    blocksForSection(sectionId).filter(
      (b) => !(audience === "learner" && b.block_type === "teacher_note"),
    );

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(`preview-sec-${sectionId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <OverlayPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lesson-preview-title"
        className="fixed inset-0 z-[60] flex flex-col bg-[#101411]/95 backdrop-blur-md"
      >
      {/* Top Preview Chrome */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F3F0E8]/12 bg-[#181F1A]/94 px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/14 px-2 py-0.5 text-[10px] font-semibold text-[#8FAF94]">
              {badgeLabel}
            </span>
            {audience === "learner" && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#D6C29F]/35 bg-[#D6C29F]/12 px-2 py-0.5 text-[10px] font-medium text-[#D6C29F]">
                <EyeOff className="h-2.5 w-2.5" aria-hidden="true" />
                Teacher-only notes stripped
              </span>
            )}
          </div>
          <h2
            id="lesson-preview-title"
            className="mt-0.5 truncate font-display text-base font-semibold text-[#F3F0E8]"
          >
            {snapshot.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Audience Toggle */}
          <div
            role="group"
            aria-label="Preview audience"
            className="flex items-center gap-0.5 rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/85 p-0.5"
          >
            <button
              type="button"
              onClick={() => setAudience("teacher")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                audience === "teacher"
                  ? "bg-[#D6C29F]/20 text-[#F3F0E8]"
                  : "text-[#A6B0A8] hover:text-[#F3F0E8]"
              }`}
            >
              <Eye className="h-3.5 w-3.5 text-[#D6C29F]" aria-hidden="true" />
              Teacher
            </button>
            <button
              type="button"
              onClick={() => setAudience("learner")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                audience === "learner"
                  ? "bg-[#8FAF94]/22 text-[#F3F0E8]"
                  : "text-[#A6B0A8] hover:text-[#F3F0E8]"
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
              Learner
            </button>
          </div>

          {/* Document vs Slide Deck */}
          <div
            role="group"
            aria-label="Presentation mode"
            className="flex items-center gap-0.5 rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/85 p-0.5"
          >
            <button
              type="button"
              onClick={() => setMode("document")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                mode === "document"
                  ? "bg-[#8FAF94]/22 text-[#F3F0E8]"
                  : "text-[#A6B0A8] hover:text-[#F3F0E8]"
              }`}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Document
            </button>
            <button
              type="button"
              onClick={() => setMode("slides")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                mode === "slides"
                  ? "bg-[#8FAF94]/22 text-[#F3F0E8]"
                  : "text-[#A6B0A8] hover:text-[#F3F0E8]"
              }`}
            >
              <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
              Slide Deck
            </button>
          </div>

          {/* Age-Appropriate Density Selector */}
          <select
            aria-label="Age-appropriate density preview"
            value={density}
            onChange={(e) => setDensity(e.target.value as DensityMode)}
            className="min-h-8 rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/85 px-2.5 py-1 text-xs text-[#E3E1D8] focus-visible:border-[#8FAF94] focus-visible:outline-none"
          >
            {DENSITY_MODE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} ({opt.subtitle})
              </option>
            ))}
          </select>

          {/* Viewport Switcher */}
          <div
            role="group"
            aria-label="Viewport size"
            className="hidden items-center gap-0.5 rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/85 p-0.5 md:flex"
          >
            {(
              [
                { id: "desktop", label: "Desktop", Icon: Monitor },
                { id: "tablet", label: "Tablet (768px)", Icon: Tablet },
                { id: "mobile", label: "Mobile (390px)", Icon: Smartphone },
              ] as Array<{ id: ViewportMode; label: string; Icon: typeof Monitor }>
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                title={label}
                aria-label={label}
                onClick={() => setViewport(id)}
                className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors ${
                  viewport === id
                    ? "bg-[#222B24] text-[#8FAF94]"
                    : "text-[#A6B0A8] hover:text-[#F3F0E8]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-label="Close lesson preview"
            onClick={onClose}
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[#F3F0E8]/16 bg-[#222B24] px-3 text-xs font-medium text-[#F3F0E8] hover:border-[#8FAF94]/45"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Close
          </button>
        </div>
      </header>

      {/* Body */}
      {mode === "document" ? (
        <div className="grid min-h-0 flex-1 lg:grid-cols-[240px_minmax(0,1fr)]">
          {/* Document Mode Jump Outline */}
          <aside className="hidden overflow-y-auto border-r border-[#F3F0E8]/10 bg-[#141A16]/75 p-4 lg:block">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#7E8A80]">
              Lesson Outline
            </p>
            <ul className="mt-2.5 space-y-1">
              {orderedSlides.map((entry) => (
                <li key={entry.section.id}>
                  <button
                    type="button"
                    onClick={() => scrollToSection(entry.section.id)}
                    className={`flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs text-[#C7CFC8] transition-colors hover:bg-[#222B24] hover:text-[#F3F0E8] ${
                      entry.isSub ? "pl-5 text-[11px] text-[#A6B0A8]" : "font-medium"
                    }`}
                  >
                    {entry.isSub && (
                      <CornerDownRight className="h-3 w-3 shrink-0 text-[#7E8A80]" aria-hidden="true" />
                    )}
                    <span className="truncate">
                      {entry.numberLabel}. {entry.section.title}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          {/* Document Reading Surface */}
          <main className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-8">
            <div className={viewportWidthClass(viewport)}>
              <article className={dCls.canvas}>
                {/* Lesson Cover Card */}
                <div className="rounded-2xl border border-[#F3F0E8]/12 bg-[#181F1A]/85 p-6">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#A6B0A8]">
                    {snapshot.subject && (
                      <span className="rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-2.5 py-0.5 font-medium text-[#8FAF94]">
                        {snapshot.subject}
                      </span>
                    )}
                    {snapshot.grade_band && (
                      <span className="rounded-full border border-[#F3F0E8]/14 bg-[#101411]/75 px-2.5 py-0.5 text-[#E3E1D8]">
                        {snapshot.grade_band}
                      </span>
                    )}
                    {typeof snapshot.estimated_duration_minutes === "number" &&
                      snapshot.estimated_duration_minutes > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {snapshot.estimated_duration_minutes} min
                        </span>
                      )}
                  </div>

                  <h1 className={`mt-2.5 font-display font-semibold text-[#F3F0E8] ${dCls.title}`}>
                    {snapshot.title}
                  </h1>
                  {snapshot.description && (
                    <p className="mt-2 text-[#C7CFC8]">{snapshot.description}</p>
                  )}

                  {snapshot.instructional_meta.learning_objectives.length > 0 && (
                    <div className="mt-4 rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/60 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8FAF94]">
                        Learning Objectives
                      </p>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-[#E3E1D8]">
                        {snapshot.instructional_meta.learning_objectives.map((obj, i) => (
                          <li key={i}>{obj}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {audience === "teacher" && snapshot.instructional_meta.teacher_prep_notes.trim() && (
                    <div className="mt-3 rounded-xl border border-[#D6C29F]/30 bg-[#D6C29F]/10 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D6C29F]">
                        Teacher Preparation Notes (Hidden from Learners)
                      </p>
                      <p className="mt-1.5 whitespace-pre-wrap text-xs text-[#F3F0E8]">
                        {snapshot.instructional_meta.teacher_prep_notes}
                      </p>
                    </div>
                  )}
                </div>

                {/* All Sections in Sequence */}
                {orderedSlides.map((entry) => {
                  const blocks = visibleBlocksForSection(entry.section.id);
                  return (
                    <section
                      key={entry.section.id}
                      id={`preview-sec-${entry.section.id}`}
                      className={`rounded-2xl border border-[#F3F0E8]/12 bg-[#181F1A]/80 p-5 sm:p-6 ${
                        entry.isSub ? "ml-3 sm:ml-6" : ""
                      }`}
                    >
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#F3F0E8]/10 pb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-[#222B24] px-2 py-0.5 font-mono text-xs text-[#8FAF94]">
                            {entry.numberLabel}
                          </span>
                          <h2
                            className={`font-display font-semibold text-[#F3F0E8] ${
                              entry.isSub ? dCls.subHeading : dCls.sectionHeading
                            }`}
                          >
                            {entry.section.title}
                          </h2>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[#A6B0A8]">
                          {entry.section.stage_tag && (
                            <span className="rounded-full border border-[#D6C29F]/30 bg-[#D6C29F]/10 px-2.5 py-0.5 text-[#D6C29F]">
                              {stageTagLabel(entry.section.stage_tag)}
                            </span>
                          )}
                          {typeof entry.section.estimated_minutes === "number" &&
                            entry.section.estimated_minutes > 0 && (
                              <span>{entry.section.estimated_minutes} min</span>
                            )}
                        </div>
                      </div>

                      {blocks.length === 0 ? (
                        <p className="text-xs italic text-[#7E8A80]">
                          {audience === "learner"
                            ? "No learner-facing content in this section."
                            : "No blocks in this section yet."}
                        </p>
                      ) : (
                        <div className="space-y-4">
                          {blocks.map((blk) => (
                            <BlockRenderer
                              key={blk.id}
                              block={blk}
                              editable={false}
                              audience={audience}
                              resourceAvailability={resourceAvailability}
                            />
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}
              </article>
            </div>
          </main>
        </div>
      ) : (
        /* Slide Deck Mode */
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Progress Bar */}
          <div className="h-1 w-full bg-[#181F1A]">
            <div
              className="h-full bg-[#8FAF94] transition-all duration-200"
              style={{
                width:
                  orderedSlides.length > 0
                    ? `${((slideIdx + 1) / orderedSlides.length) * 100}%`
                    : "0%",
              }}
            />
          </div>

          <main className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-8">
            <div className={viewportWidthClass(viewport)}>
              {!currentSlide ? (
                <div className="rounded-2xl border border-[#F3F0E8]/12 bg-[#181F1A]/80 p-10 text-center text-sm text-[#A6B0A8]">
                  This lesson has no sections to present.
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Slide Card */}
                  <section className="min-h-[48vh] rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/88 p-6 sm:p-8">
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[#F3F0E8]/10 pb-3.5">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#A6B0A8]">
                          <span className="font-mono text-[#8FAF94]">
                            Slide {slideIdx + 1} / {orderedSlides.length}
                          </span>
                          {currentSlide.parentTitle && (
                            <>
                              <span>·</span>
                              <span>{currentSlide.parentTitle}</span>
                            </>
                          )}
                          {currentSlide.section.stage_tag && (
                            <span className="rounded-full border border-[#D6C29F]/30 bg-[#D6C29F]/10 px-2 py-0.5 text-[#D6C29F]">
                              {stageTagLabel(currentSlide.section.stage_tag)}
                            </span>
                          )}
                        </div>
                        <h3
                          className={`mt-1 font-display font-semibold text-[#F3F0E8] ${dCls.sectionHeading}`}
                        >
                          {currentSlide.numberLabel}. {currentSlide.section.title}
                        </h3>
                      </div>

                      {typeof currentSlide.section.estimated_minutes === "number" &&
                        currentSlide.section.estimated_minutes > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#F3F0E8]/12 bg-[#101411]/70 px-2.5 py-1 text-xs text-[#A6B0A8]">
                            <Clock className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
                            {currentSlide.section.estimated_minutes} min
                          </span>
                        )}
                    </div>

                    {(() => {
                      const allSecBlocks = blocksForSection(currentSlide.section.id);
                      // In Slide Deck mode, keep main stage student-facing and place teacher_note blocks
                      // into the dedicated Teacher Speaker Notes strip below when in Teacher View!
                      const stageBlocks = allSecBlocks.filter(
                        (b) => b.block_type !== "teacher_note",
                      );
                      return (
                        <div className={dCls.canvas}>
                          {stageBlocks.length === 0 ? (
                            <p className="py-10 text-center text-xs italic text-[#7E8A80]">
                              No learner-facing content blocks on this slide.
                            </p>
                          ) : (
                            stageBlocks.map((blk) => (
                              <BlockRenderer
                                key={blk.id}
                                block={blk}
                                editable={false}
                                audience={audience}
                                resourceAvailability={resourceAvailability}
                              />
                            ))
                          )}
                        </div>
                      );
                    })()}
                  </section>

                  {/* Collapsible Teacher Speaker Notes Tray (strictly Teacher View only) */}
                  {audience === "teacher" &&
                    (() => {
                      const slideTeacherNotes = blocksForSection(currentSlide.section.id).filter(
                        (b) => b.block_type === "teacher_note",
                      );
                      const hasPrepOnFirstSlide =
                        slideIdx === 0 &&
                        Boolean(snapshot.instructional_meta.teacher_prep_notes.trim());
                      if (slideTeacherNotes.length === 0 && !hasPrepOnFirstSlide) {
                        return null;
                      }
                      return (
                        <section className="rounded-2xl border border-[#D6C29F]/30 bg-[#181F1A]/90">
                          <button
                            type="button"
                            onClick={() => setSpeakerNotesOpen((o) => !o)}
                            className="flex w-full cursor-pointer items-center justify-between px-5 py-3 text-left text-xs font-semibold text-[#D6C29F]"
                          >
                            <span>
                              Teacher Speaker Notes ({slideTeacherNotes.length + (hasPrepOnFirstSlide ? 1 : 0)}) — Hidden from Learners
                            </span>
                            {speakerNotesOpen ? (
                              <ChevronUp className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                          {speakerNotesOpen && (
                            <div className="space-y-3 border-t border-[#D6C29F]/15 px-5 py-4">
                              {hasPrepOnFirstSlide && (
                                <div className="rounded-xl border border-[#D6C29F]/25 bg-[#D6C29F]/10 p-3 text-xs text-[#F3F0E8]">
                                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#D6C29F]">
                                    Lesson Preparation Notes
                                  </p>
                                  <p className="mt-1 whitespace-pre-wrap">
                                    {snapshot.instructional_meta.teacher_prep_notes}
                                  </p>
                                </div>
                              )}
                              {slideTeacherNotes.map((blk) => (
                                <BlockRenderer
                                  key={blk.id}
                                  block={blk}
                                  editable={false}
                                  audience="teacher"
                                  resourceAvailability={resourceAvailability}
                                />
                              ))}
                            </div>
                          )}
                        </section>
                      );
                    })()}
                </div>
              )}
            </div>
          </main>

          {/* Slide Navigation Footer */}
          <footer className="flex items-center justify-between gap-3 border-t border-[#F3F0E8]/12 bg-[#181F1A]/94 px-4 py-3 sm:px-6">
            <button
              type="button"
              disabled={slideIdx <= 0}
              onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F3F0E8]/16 bg-[#222B24] px-3.5 py-1.5 text-xs font-medium text-[#F3F0E8] hover:border-[#8FAF94]/45 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </button>

            <div className="flex items-center gap-1.5 overflow-x-auto px-2">
              {orderedSlides.map((s, idx) => (
                <button
                  key={s.section.id}
                  type="button"
                  title={`${s.numberLabel}. ${s.section.title}`}
                  onClick={() => setSlideIdx(idx)}
                  className={`h-2 cursor-pointer rounded-full transition-all ${
                    idx === slideIdx
                      ? "w-6 bg-[#8FAF94]"
                      : "w-2 bg-[#F3F0E8]/22 hover:bg-[#F3F0E8]/45"
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              disabled={slideIdx >= orderedSlides.length - 1}
              onClick={() => setSlideIdx((i) => Math.min(orderedSlides.length - 1, i + 1))}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#8FAF94] px-3.5 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </footer>
        </div>
      )}
      </div>
    </OverlayPortal>
  );
}
