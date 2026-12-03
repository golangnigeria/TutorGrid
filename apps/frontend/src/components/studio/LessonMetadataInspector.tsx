import { type KeyboardEvent, useEffect, useState } from "react";
import {
  BookMarked,
  Check,
  ChevronDown,
  Clock,
  Compass,
  EyeOff,
  GraduationCap,
  Layers,
  PanelRightClose,
  Pencil,
  Plus,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  DENSITY_MODE_OPTIONS,
  densityModeLabel,
  type CurriculumMapping,
  type DensityMode,
  type InstructionalMeta,
  type Lesson,
} from "@/lib/lessons";

type CardId = "overview" | "pedagogy" | "standards" | "prep";

interface LessonMetadataInspectorProps {
  open: boolean;
  lesson: Lesson;
  editable: boolean;
  onClose: () => void;
  onChangeLesson: (patch: Partial<Lesson>) => void;
  onFlushSave: () => void;
}

const SUBJECT_SUGGESTIONS = [
  "English Language Arts",
  "Mathematics",
  "Science",
  "Biology",
  "Chemistry",
  "Physics",
  "Social Studies",
  "History",
  "Geography",
  "Computer Science",
  "World Languages",
  "Art & Design",
  "Music",
];

const GRADE_SUGGESTIONS = [
  "Pre-K",
  "Kindergarten",
  "Grade 1",
  "Grade 2",
  "Grade 3",
  "Grade 4",
  "Grade 5",
  "Grades 3-5",
  "Grades 6-8",
  "Grades 9-12",
];

const METHODOLOGY_SUGGESTIONS = [
  "Explicit Phonics (I Do, We Do, You Do)",
  "5E Science Inquiry",
  "Concrete-Pictorial-Abstract",
  "Guided Workshop",
  "Project-Based Learning",
  "Socratic Seminar",
  "Flipped Classroom",
];

const FRAMEWORK_SUGGESTIONS = [
  "CCSS",
  "NGSS",
  "IB",
  "Cambridge",
  "NERDC",
  "WAEC",
  "UK National",
  "GCSE",
];

function SubtopicChipEditor({
  subtopics,
  onChange,
}: {
  subtopics: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState("");

  const commitDraft = () => {
    const parts = draft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) {
      setDraft("");
      return;
    }
    const merged = [...subtopics];
    for (const p of parts) {
      if (!merged.some((existing) => existing.toLowerCase() === p.toLowerCase())) {
        merged.push(p);
      }
    }
    onChange(merged.slice(0, 20));
    setDraft("");
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commitDraft();
    } else if (e.key === "Backspace" && draft === "" && subtopics.length > 0) {
      e.preventDefault();
      onChange(subtopics.slice(0, -1));
    }
  };

  return (
    <div className="rounded-xl border border-border bg-background p-2 focus-within:border-primary">
      <div className="flex flex-wrap gap-1.5">
        {subtopics.map((tag, idx) => (
          <span
            key={`${tag}-${idx}`}
            className="inline-flex items-center gap-1 rounded-full border border-primary/35 bg-primary/14 px-2 py-0.5 text-[11px] font-medium text-foreground/90"
          >
            {tag}
            <button
              type="button"
              aria-label={`Remove subtopic ${tag}`}
              onClick={() => onChange(subtopics.filter((_, i) => i !== idx))}
              className="cursor-pointer text-muted-foreground hover:text-destructive"
            >
              <X className="h-2.5 w-2.5" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={commitDraft}
          placeholder={subtopics.length === 0 ? "Type subtopic & press Enter..." : "Add..."}
          className="min-w-[110px] flex-1 bg-transparent px-1 py-0.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </div>
    </div>
  );
}

function EnterListEditor({
  label,
  placeholder,
  values,
  onChange,
}: {
  label: string;
  placeholder: string;
  values: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState("");

  const addDraft = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onChange([...values, trimmed]);
    setDraft("");
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-[11px] font-medium text-foreground/90">{label}</label>
      {values.length > 0 && (
        <ul className="space-y-1">
          {values.map((val, idx) => (
            <li key={idx} className="group flex items-center gap-1.5">
              <span className="text-[10px] font-semibold text-primary">{idx + 1}.</span>
              <input
                type="text"
                value={val}
                onChange={(e) => {
                  const next = [...values];
                  next[idx] = e.target.value;
                  onChange(next);
                }}
                className="w-full rounded-lg border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
              />
              <button
                type="button"
                aria-label={`Remove ${label} item ${idx + 1}`}
                onClick={() => onChange(values.filter((_, i) => i !== idx))}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/16 hover:text-destructive"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={addDraft}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addDraft();
            }
          }}
          placeholder={placeholder}
          className="w-full rounded-lg border border-dashed border-border bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
        />
        <button
          type="button"
          onClick={addDraft}
          disabled={!draft.trim()}
          title={`Add to ${label}`}
          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-primary/35 bg-primary/14 text-primary hover:bg-primary/24 disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function AccordionCard({
  title,
  icon,
  expanded,
  editing,
  editable,
  filled,
  badge,
  accent = "sage",
  onToggleExpand,
  onStartEdit,
  onDoneEdit,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  expanded: boolean;
  editing: boolean;
  editable: boolean;
  filled: boolean;
  badge?: string;
  accent?: "sage" | "sand";
  onToggleExpand: () => void;
  onStartEdit: () => void;
  onDoneEdit: () => void;
  children: React.ReactNode;
}) {
  const dotClass = filled
    ? accent === "sand"
      ? "bg-ochre"
      : "bg-primary"
    : "border border-border bg-transparent";

  return (
    <div
      className={`overflow-hidden rounded-xl border transition-colors ${
        editing
          ? accent === "sand"
            ? "border-ochre/45 bg-card"
            : "border-primary/45 bg-card"
          : "border-border bg-background"
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
        >
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
          <span className={accent === "sand" ? "text-ochre" : "text-primary"}>{icon}</span>
          <span className="truncate text-xs font-semibold text-foreground">{title}</span>
          {badge && (
            <span className="rounded-full border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {badge}
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {editable &&
            (editing ? (
              <button
                type="button"
                onClick={onDoneEdit}
                className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md bg-primary px-2 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                Done
              </button>
            ) : (
              expanded && (
                <button
                  type="button"
                  onClick={onStartEdit}
                  className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground"
                >
                  <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
                  Edit
                </button>
              )
            ))}

          <button
            type="button"
            onClick={onToggleExpand}
            aria-label={expanded ? `Collapse ${title}` : `Expand ${title}`}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                expanded ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <div className="border-t border-border px-3 py-3">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function LessonMetadataInspector({
  open,
  lesson,
  editable,
  onClose,
  onChangeLesson,
  onFlushSave,
}: LessonMetadataInspectorProps) {
  const [expandedCards, setExpandedCards] = useState<Record<CardId, boolean>>({
    overview: true,
    pedagogy: false,
    standards: false,
    prep: false,
  });
  const [editingCard, setEditingCard] = useState<CardId | null>(null);
  const [newStdFramework, setNewStdFramework] = useState("");
  const [newStdCode, setNewStdCode] = useState("");
  const [newStdLabel, setNewStdLabel] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && window.innerWidth < 1280) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const meta = lesson.instructional_meta;

  const updateMeta = (patch: Partial<InstructionalMeta>) => {
    onChangeLesson({
      instructional_meta: {
        ...meta,
        ...patch,
      },
    });
  };

  const scheduleFlushSave = () => {
    window.setTimeout(() => {
      onFlushSave();
    }, 50);
  };

  const handleToggleCard = (card: CardId) => {
    setExpandedCards((prev) => {
      const nextOpen = !prev[card];
      if (!nextOpen && editingCard === card) {
        setEditingCard(null);
        scheduleFlushSave();
      }
      return { ...prev, [card]: nextOpen };
    });
  };

  const handleStartEdit = (card: CardId) => {
    if (!editable) return;
    if (editingCard && editingCard !== card) {
      scheduleFlushSave();
    }
    setExpandedCards((prev) => ({ ...prev, [card]: true }));
    setEditingCard(card);
  };

  const handleDoneEdit = () => {
    if (
      editingCard === "standards" &&
      (newStdFramework.trim() || newStdCode.trim() || newStdLabel.trim())
    ) {
      handleAddStandard();
    }
    setEditingCard(null);
    scheduleFlushSave();
  };

  const handleAddStandard = () => {
    const fw = newStdFramework.trim();
    const code = newStdCode.trim();
    const label = newStdLabel.trim();
    if (!fw && !code && !label) return;
    updateMeta({
      curriculum_mappings: [...meta.curriculum_mappings, { framework: fw, code, label }],
    });
    setNewStdFramework("");
    setNewStdCode("");
    setNewStdLabel("");
  };

  const updateCurriculum = (idx: number, patch: Partial<CurriculumMapping>) => {
    const next = [...meta.curriculum_mappings];
    next[idx] = { ...next[idx], ...patch };
    updateMeta({ curriculum_mappings: next });
  };

  const overviewFilled = Boolean(
    lesson.description.trim() ||
      lesson.subject.trim() ||
      lesson.grade_band.trim() ||
      lesson.topic.trim() ||
      lesson.subtopics.length > 0,
  );
  const pedagogyCount =
    meta.learning_objectives.length +
    meta.expected_outcomes.length +
    meta.prerequisites.length +
    meta.assessment_criteria.length +
    (meta.teaching_methodology.trim() ? 1 : 0);
  const standardsCount = meta.curriculum_mappings.length;
  const prepFilled = Boolean(meta.teacher_prep_notes.trim());

  const completedGroups = [
    overviewFilled,
    pedagogyCount > 0,
    standardsCount > 0,
    prepFilled,
  ].filter(Boolean).length;

  const inspectorBody = (
    <div className="flex h-full flex-col rounded-2xl border border-border bg-card/90 backdrop-blur-md">
      {/* Shared non-restrictive datalists (free-text always permitted) */}
      <datalist id="tg-subject-list">
        {SUBJECT_SUGGESTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <datalist id="tg-grade-list">
        {GRADE_SUGGESTIONS.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <datalist id="tg-methodology-list">
        {METHODOLOGY_SUGGESTIONS.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <datalist id="tg-framework-list">
        {FRAMEWORK_SUGGESTIONS.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>

      {/* Inspector Header */}
      <div className="flex items-start justify-between gap-2 border-b border-border px-3.5 py-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-semibold text-foreground">Lesson Inspector</h2>
            <span className="rounded-full border border-primary/30 bg-primary/12 px-2 py-0.5 text-[10px] font-medium text-primary">
              {completedGroups}/4 planned
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-1" aria-hidden="true">
            {[overviewFilled, pedagogyCount > 0, standardsCount > 0, prepFilled].map((done, i) => (
              <span
                key={i}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  done ? "bg-primary" : "bg-foreground/12"
                }`}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (editingCard) onFlushSave();
            onClose();
          }}
          title="Hide inspector"
          aria-label="Hide lesson inspector"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <PanelRightClose className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Accordion Stack */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {/* 1. Overview & Audience */}
        <AccordionCard
          title="Overview & Audience"
          icon={<Compass className="h-3.5 w-3.5" aria-hidden="true" />}
          expanded={expandedCards.overview}
          editing={editingCard === "overview"}
          editable={editable}
          filled={overviewFilled}
          onToggleExpand={() => handleToggleCard("overview")}
          onStartEdit={() => handleStartEdit("overview")}
          onDoneEdit={handleDoneEdit}
        >
          {editingCard === "overview" ? (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-foreground/90">Description</label>
                <textarea
                  rows={2}
                  value={lesson.description}
                  onChange={(e) => onChangeLesson({ description: e.target.value })}
                  placeholder="What will learners explore and achieve?"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-foreground/90">Subject</label>
                  <input
                    type="text"
                    list="tg-subject-list"
                    value={lesson.subject}
                    onChange={(e) => onChangeLesson({ subject: e.target.value })}
                    placeholder="English Language Arts"
                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-foreground/90">Grade</label>
                  <input
                    type="text"
                    list="tg-grade-list"
                    value={lesson.grade_band}
                    onChange={(e) => onChangeLesson({ grade_band: e.target.value })}
                    placeholder="Grade 1"
                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-foreground/90">Age Range</label>
                  <input
                    type="text"
                    value={lesson.age_range}
                    onChange={(e) => onChangeLesson({ age_range: e.target.value })}
                    placeholder="6-7"
                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-foreground/90">
                    Duration (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    value={lesson.estimated_duration_minutes ?? ""}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      onChangeLesson({
                        estimated_duration_minutes: val === "" ? null : Math.max(0, Number(val)),
                      });
                    }}
                    placeholder="35"
                    className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-foreground/90">Topic</label>
                <input
                  type="text"
                  value={lesson.topic}
                  onChange={(e) => onChangeLesson({ topic: e.target.value })}
                  placeholder="Phonics & Decoding"
                  className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-foreground/90">
                  Subtopics
                </label>
                <SubtopicChipEditor
                  subtopics={lesson.subtopics}
                  onChange={(next) => onChangeLesson({ subtopics: next })}
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-foreground/90">
                  Age-Appropriate Density
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {DENSITY_MODE_OPTIONS.map((opt) => {
                    const selected = lesson.density_mode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChangeLesson({ density_mode: opt.value as DensityMode })}
                        className={`cursor-pointer rounded-lg border px-2 py-1.5 text-left transition-colors ${
                          selected
                            ? "border-primary/60 bg-primary/18 text-foreground"
                            : "border-border bg-background text-muted-foreground hover:border-foreground/25"
                        }`}
                      >
                        <p className="text-[11px] font-semibold leading-tight">{opt.label}</p>
                        <p className="text-[10px] text-muted-foreground">{opt.subtitle}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {lesson.description.trim() ? (
                <p className="text-xs leading-relaxed text-foreground/90">{lesson.description}</p>
              ) : (
                editable && (
                  <button
                    type="button"
                    onClick={() => handleStartEdit("overview")}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:text-primary"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add lesson description &amp; details
                  </button>
                )
              )}

              <div className="flex flex-wrap gap-1.5">
                {lesson.subject && (
                  <span className="inline-flex items-center rounded-full border border-primary/35 bg-primary/14 px-2 py-0.5 text-[11px] font-medium text-primary">
                    {lesson.subject}
                  </span>
                )}
                {lesson.grade_band && (
                  <span className="inline-flex items-center rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-foreground">
                    {lesson.grade_band}
                  </span>
                )}
                {lesson.age_range && (
                  <span className="inline-flex items-center rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground">
                    Ages {lesson.age_range}
                  </span>
                )}
                {typeof lesson.estimated_duration_minutes === "number" &&
                  lesson.estimated_duration_minutes > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground">
                      <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                      {lesson.estimated_duration_minutes} min
                    </span>
                  )}
              </div>

              <div className="rounded-lg border border-border bg-card px-2.5 py-2 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Density</span>
                  <span className="font-medium text-foreground/90">
                    {densityModeLabel(lesson.density_mode)}
                  </span>
                </div>
                {lesson.topic && (
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Topic</span>
                    <span className="truncate font-medium text-foreground">{lesson.topic}</span>
                  </div>
                )}
              </div>

              {lesson.subtopics.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <Tag className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                  {lesson.subtopics.map((tag, i) => (
                    <span
                      key={`${tag}-${i}`}
                      className="rounded-full border border-border bg-card px-2 py-0.5 text-[10px] text-muted-foreground"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </AccordionCard>

        {/* 2. Learning Design */}
        <AccordionCard
          title="Learning Design"
          icon={<GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />}
          expanded={expandedCards.pedagogy}
          editing={editingCard === "pedagogy"}
          editable={editable}
          filled={pedagogyCount > 0}
          badge={pedagogyCount > 0 ? String(pedagogyCount) : undefined}
          onToggleExpand={() => handleToggleCard("pedagogy")}
          onStartEdit={() => handleStartEdit("pedagogy")}
          onDoneEdit={handleDoneEdit}
        >
          {editingCard === "pedagogy" ? (
            <div className="space-y-3.5">
              <EnterListEditor
                label="Learning Objectives"
                placeholder="Add objective & press Enter..."
                values={meta.learning_objectives}
                onChange={(next) => updateMeta({ learning_objectives: next })}
              />
              <EnterListEditor
                label="Expected Outcomes"
                placeholder="Add observable outcome & press Enter..."
                values={meta.expected_outcomes}
                onChange={(next) => updateMeta({ expected_outcomes: next })}
              />
              <EnterListEditor
                label="Prerequisites"
                placeholder="Add prior skill & press Enter..."
                values={meta.prerequisites}
                onChange={(next) => updateMeta({ prerequisites: next })}
              />
              <div>
                <label className="block text-[11px] font-medium text-foreground/90">
                  Teaching Methodology
                </label>
                <input
                  type="text"
                  list="tg-methodology-list"
                  value={meta.teaching_methodology}
                  onChange={(e) => updateMeta({ teaching_methodology: e.target.value })}
                  placeholder="e.g., Explicit Phonics (I Do, We Do, You Do)"
                  className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
                />
              </div>
              <EnterListEditor
                label="Assessment Criteria"
                placeholder="Add success check & press Enter..."
                values={meta.assessment_criteria}
                onChange={(next) => updateMeta({ assessment_criteria: next })}
              />
            </div>
          ) : pedagogyCount === 0 ? (
            editable ? (
              <button
                type="button"
                onClick={() => handleStartEdit("pedagogy")}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-primary/35 bg-primary/8 px-3 py-2.5 text-xs font-medium text-primary hover:bg-primary/16"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add objectives, outcomes &amp; methodology
              </button>
            ) : (
              <p className="text-xs text-muted-foreground">No learning design notes added.</p>
            )
          ) : (
            <div className="space-y-3 text-xs">
              {meta.teaching_methodology.trim() && (
                <div className="flex items-center gap-1.5">
                  <Layers className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                  <span className="rounded-full border border-primary/30 bg-primary/12 px-2 py-0.5 text-[11px] font-medium text-foreground/90">
                    {meta.teaching_methodology}
                  </span>
                </div>
              )}

              {meta.learning_objectives.length > 0 && (
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">
                    Learning Objectives
                  </p>
                  <ul className="mt-1 space-y-1 text-foreground/90">
                    {meta.learning_objectives.map((item, i) => (
                      <li key={i} className="flex gap-1.5 leading-snug">
                        <span className="text-primary">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {meta.expected_outcomes.length > 0 && (
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Expected Outcomes
                  </p>
                  <ul className="mt-1 space-y-1 text-muted-foreground">
                    {meta.expected_outcomes.map((item, i) => (
                      <li key={i} className="flex gap-1.5 leading-snug">
                        <span className="text-muted-foreground">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {meta.prerequisites.length > 0 && (
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Prerequisites
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {meta.prerequisites.map((item, i) => (
                      <span
                        key={i}
                        className="rounded-lg border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {meta.assessment_criteria.length > 0 && (
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Assessment Criteria
                  </p>
                  <ul className="mt-1 space-y-1 text-muted-foreground">
                    {meta.assessment_criteria.map((item, i) => (
                      <li key={i} className="flex gap-1.5 leading-snug">
                        <span className="text-ochre">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </AccordionCard>

        {/* 3. Curriculum Standards */}
        <AccordionCard
          title="Curriculum Standards"
          icon={<BookMarked className="h-3.5 w-3.5" aria-hidden="true" />}
          expanded={expandedCards.standards}
          editing={editingCard === "standards"}
          editable={editable}
          filled={standardsCount > 0}
          badge={standardsCount > 0 ? String(standardsCount) : undefined}
          onToggleExpand={() => handleToggleCard("standards")}
          onStartEdit={() => handleStartEdit("standards")}
          onDoneEdit={handleDoneEdit}
        >
          {editingCard === "standards" ? (
            <div className="space-y-2.5">
              {meta.curriculum_mappings.map((cm, idx) => (
                <div
                  key={idx}
                  className="space-y-1.5 rounded-lg border border-border bg-card p-2"
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      list="tg-framework-list"
                      value={cm.framework}
                      onChange={(e) => updateCurriculum(idx, { framework: e.target.value })}
                      placeholder="Framework"
                      className="w-1/2 rounded-md border border-border bg-background px-2 py-1 text-[11px] text-foreground focus-visible:border-primary focus-visible:outline-none"
                    />
                    <input
                      type="text"
                      value={cm.code}
                      onChange={(e) => updateCurriculum(idx, { code: e.target.value })}
                      placeholder="Code"
                      className="w-1/2 rounded-md border border-border bg-background px-2 py-1 font-mono text-[11px] text-foreground focus-visible:border-primary focus-visible:outline-none"
                    />
                    <button
                      type="button"
                      aria-label="Remove curriculum standard"
                      onClick={() =>
                        updateMeta({
                          curriculum_mappings: meta.curriculum_mappings.filter((_, i) => i !== idx),
                        })
                      }
                      className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-destructive hover:bg-destructive/16"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={cm.label}
                    onChange={(e) => updateCurriculum(idx, { label: e.target.value })}
                    placeholder="Standard description"
                    className="w-full rounded-md border border-border bg-background px-2 py-1 text-[11px] text-foreground focus-visible:border-primary focus-visible:outline-none"
                  />
                </div>
              ))}

              {/* Quick-add new standard */}
              <div className="space-y-1.5 rounded-lg border border-dashed border-primary/35 bg-background p-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">
                  Add Standard
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    list="tg-framework-list"
                    value={newStdFramework}
                    onChange={(e) => setNewStdFramework(e.target.value)}
                    placeholder="CCSS, IB, NERDC..."
                    className="rounded-md border border-border bg-card px-2 py-1 text-[11px] text-foreground focus-visible:border-primary focus-visible:outline-none"
                  />
                  <input
                    type="text"
                    value={newStdCode}
                    onChange={(e) => setNewStdCode(e.target.value)}
                    placeholder="RF.1.2.B"
                    className="rounded-md border border-border bg-card px-2 py-1 font-mono text-[11px] text-foreground focus-visible:border-primary focus-visible:outline-none"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newStdLabel}
                    onChange={(e) => setNewStdLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddStandard();
                      }
                    }}
                    placeholder="Standard description..."
                    className="flex-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] text-foreground focus-visible:border-primary focus-visible:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddStandard}
                    disabled={!newStdFramework.trim() && !newStdCode.trim() && !newStdLabel.trim()}
                    className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md bg-primary/20 px-2 text-[11px] font-semibold text-primary hover:bg-primary/30 disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    Add
                  </button>
                </div>
              </div>
            </div>
          ) : standardsCount === 0 ? (
            editable ? (
              <button
                type="button"
                onClick={() => handleStartEdit("standards")}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-primary/35 bg-primary/8 px-3 py-2.5 text-xs font-medium text-primary hover:bg-primary/16"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Map curriculum standards
              </button>
            ) : (
              <p className="text-xs text-muted-foreground">No curriculum standards mapped.</p>
            )
          ) : (
            <div className="space-y-2">
              {meta.curriculum_mappings.map((cm, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-border bg-card p-2.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {cm.framework && (
                      <span className="rounded bg-primary/18 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        {cm.framework}
                      </span>
                    )}
                    {cm.code && (
                      <span className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-ochre">
                        {cm.code}
                      </span>
                    )}
                  </div>
                  {cm.label && (
                    <p className="mt-1 text-[11px] leading-snug text-foreground/90">{cm.label}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </AccordionCard>

        {/* 4. Teacher Prep Notes */}
        <AccordionCard
          title="Teacher Prep Notes"
          icon={<EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
          accent="sand"
          expanded={expandedCards.prep}
          editing={editingCard === "prep"}
          editable={editable}
          filled={prepFilled}
          badge="Private"
          onToggleExpand={() => handleToggleCard("prep")}
          onStartEdit={() => handleStartEdit("prep")}
          onDoneEdit={handleDoneEdit}
        >
          {editingCard === "prep" ? (
            <div className="space-y-1.5">
              <textarea
                rows={4}
                value={meta.teacher_prep_notes}
                onChange={(e) => updateMeta({ teacher_prep_notes: e.target.value })}
                placeholder="Materials to print, pacing tips, differentiation cues..."
                className="w-full rounded-xl border border-ochre/30 bg-background px-2.5 py-2 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:border-ochre focus-visible:outline-none"
              />
              <p className="text-[10px] text-ochre">
                Visible only to teachers &amp; admins (hidden from learners in preview and live)
                classrooms.
              </p>
            </div>
          ) : prepFilled ? (
            <div className="rounded-lg border border-ochre/22 bg-ochre/6 p-2.5">
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground/90">
                {meta.teacher_prep_notes}
              </p>
            </div>
          ) : editable ? (
            <button
              type="button"
              onClick={() => handleStartEdit("prep")}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-ochre/35 bg-ochre/8 px-3 py-2.5 text-xs font-medium text-ochre hover:bg-ochre/15"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add private prep notes
            </button>
          ) : (
            <p className="text-xs text-muted-foreground">No teacher prep notes.</p>
          )}
        </AccordionCard>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Docked Right Column (xl+) */}
      <aside
        aria-label="Lesson metadata inspector"
        className="hidden xl:block xl:h-full xl:min-h-0"
      >
        {inspectorBody}
      </aside>

      {/* Tablet / Mobile Slide-Over Sheet (<xl): portaled to document.body */}
      <OverlayPortal>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Lesson metadata inspector"
          className="fixed inset-0 z-50 flex justify-end bg-background p-3 backdrop-blur-xs xl:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              if (editingCard) onFlushSave();
              onClose();
            }
          }}
        >
          <div className="h-full w-full max-w-sm">{inspectorBody}</div>
        </div>
      </OverlayPortal>
    </>
  );
}
