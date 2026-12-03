import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity as ActivityIcon,
  CheckCircle2,
  ExternalLink,
  Eye,
  FolderOpen,
  Loader2,
  Plus,
  Rocket,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ActivityRuntimeHost } from "@/activity-runtime/ActivityRuntimeHost";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  ACTIVITY_TYPE_META,
  createActivity,
  createStarterConfigForType,
  createStarterQuickQuizConfig,
  createStarterSortMatchConfig,
  getActivity,
  listActivities,
  publishActivity,
  saveActivityDraft,
  type Activity,
  type ActivityConfig,
  type ActivityDetail,
  type ActivityType,
  type QuickQuizConfig,
  type SortMatchConfig,
} from "@/lib/activities";
import type { DensityMode } from "@/lib/lessons";

interface ActivityConfiguratorModalProps {
  open: boolean;
  activityId?: string | null;
  initialType?: ActivityType;
  initialTab?: "configure" | "preview" | "library";
  defaultSubject?: string;
  defaultGradeBand?: string;
  defaultDensityMode?: DensityMode;
  onClose: () => void;
  onConfirmInsertOrUpdate: (result: {
    activity: Activity;
    publishedVersionId?: string | null;
    isExistingUpdate: boolean;
  }) => void;
}

const SORT_COLOR_SWATCHES = [
  "#8FAF94",
  "#D6C29F",
  "#7AAED6",
  "#B28EC7",
  "#D47A6A",
];

const DEFAULT_TITLES: Record<ActivityType, string> = {
  quick_quiz: "Slope & Intercept Quick Check",
  sort_match: "Linear vs Quadratic Sort",
  fill_blank: "Photosynthesis Cloze Passage",
  memory_match: "Physics Formulas Memory Match",
  diagram_label: "Plant Cell Diagram Labeling",
};

const ALL_ACTIVITY_TYPES: ActivityType[] = [
  "quick_quiz",
  "sort_match",
  "fill_blank",
  "memory_match",
  "diagram_label",
];

function shortId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

export function ActivityConfiguratorModal({
  open,
  activityId,
  initialType = "quick_quiz",
  initialTab = "configure",
  defaultSubject = "Mathematics",
  defaultGradeBand = "Grades 6–8",
  defaultDensityMode = "middle",
  onClose,
  onConfirmInsertOrUpdate,
}: ActivityConfiguratorModalProps) {
  const [tab, setTab] = useState<"configure" | "preview" | "library">(
    initialTab,
  );
  const [librarySearch, setLibrarySearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [loadedActivity, setLoadedActivity] = useState<Activity | null>(null);
  const [libraryItems, setLibraryItems] = useState<ActivityDetail[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  const [activityType, setActivityType] = useState<ActivityType>(initialType);
  const [title, setTitle] = useState(DEFAULT_TITLES[initialType]);
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState(defaultSubject);
  const [gradeBand, setGradeBand] = useState(defaultGradeBand);
  const [densityMode, setDensityMode] = useState<DensityMode>(defaultDensityMode);

  const [quizConfig, setQuizConfig] = useState<QuickQuizConfig>(() =>
    createStarterQuickQuizConfig(),
  );
  const [sortConfig, setSortConfig] = useState<SortMatchConfig>(() =>
    createStarterSortMatchConfig(),
  );
  const [genericConfig, setGenericConfig] = useState<ActivityConfig>(() =>
    createStarterConfigForType(initialType),
  );

  useEffect(() => {
    if (!open) return;
    const resolvedTab = activityId ? "configure" : initialTab;
    setTab(resolvedTab);
    setLibrarySearch("");

    if (activityId) {
      setLoading(true);
      getActivity(activityId)
        .then((res) => {
          const act = res.activity;
          setLoadedActivity(act);
          setActivityType(act.activity_type);
          setTitle(act.title);
          setDescription(act.description);
          setSubject(act.subject || defaultSubject);
          setGradeBand(act.grade_band || defaultGradeBand);
          setDensityMode(act.density_mode || defaultDensityMode);
          if (act.activity_type === "quick_quiz") {
            setQuizConfig(act.config as QuickQuizConfig);
          } else if (act.activity_type === "sort_match") {
            setSortConfig(act.config as SortMatchConfig);
          } else {
            setGenericConfig(act.config);
          }
        })
        .catch((err) => {
          toast.error(
            err instanceof Error ? err.message : "Failed to load activity.",
          );
        })
        .finally(() => setLoading(false));
      return;
    }

    setLoadedActivity(null);
    setActivityType(initialType);
    setTitle(DEFAULT_TITLES[initialType]);
    setDescription("");
    setSubject(defaultSubject);
    setGradeBand(defaultGradeBand);
    setDensityMode(defaultDensityMode);
    setQuizConfig(createStarterQuickQuizConfig());
    setSortConfig(createStarterSortMatchConfig());
    setGenericConfig(createStarterConfigForType(initialType));
    if (resolvedTab === "library") {
      void loadLibrary();
    }
  }, [
    open,
    activityId,
    initialType,
    initialTab,
    defaultSubject,
    defaultGradeBand,
    defaultDensityMode,
  ]);

  const loadLibrary = async () => {
    setLoadingLibrary(true);
    try {
      const res = await listActivities();
      setLibraryItems(res.activities ?? []);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load activities library.",
      );
    } finally {
      setLoadingLibrary(false);
    }
  };

  if (!open) return null;

  const activeConfig: ActivityConfig =
    activityType === "quick_quiz"
      ? quizConfig
      : activityType === "sort_match"
        ? sortConfig
        : genericConfig;

  const validateBeforeSave = (): string | null => {
    if (!title.trim()) return "Activity title is required.";
    if (activityType === "quick_quiz") {
      if (quizConfig.questions.length === 0) {
        return "Add at least one question to Quick Quiz.";
      }
      for (let i = 0; i < quizConfig.questions.length; i++) {
        const q = quizConfig.questions[i];
        if (!q.prompt.trim()) return `Question ${i + 1} needs a prompt.`;
        if (q.options.length < 2) {
          return `Question ${i + 1} needs at least 2 answer options.`;
        }
        if (q.options.some((o) => !o.label.trim())) {
          return `All answer choices in Question ${i + 1} need labels.`;
        }
        if (!q.options.some((o) => o.id === q.correct_option_id)) {
          return `Select a correct option for Question ${i + 1}.`;
        }
      }
    } else if (activityType === "sort_match") {
      if (sortConfig.categories.length < 2) {
        return "Add at least 2 target categories for Sort & Match.";
      }
      if (sortConfig.categories.some((c) => !c.label.trim())) {
        return "All categories need labels.";
      }
      if (sortConfig.items.length < 1) {
        return "Add at least 1 card item to sort.";
      }
      if (sortConfig.items.some((it) => !it.label.trim())) {
        return "All sort cards need labels.";
      }
    }
    return null;
  };

  const handleSave = async (shouldPublish: boolean) => {
    const validationErr = validateBeforeSave();
    if (validationErr) {
      toast.error(validationErr);
      return;
    }

    setSaving(true);
    try {
      let savedActivity: Activity;
      if (loadedActivity) {
        const updated = await saveActivityDraft(loadedActivity.id, {
          expected_draft_revision: loadedActivity.draft_revision,
          title: title.trim(),
          description: description.trim(),
          subject: subject.trim(),
          grade_band: gradeBand.trim(),
          density_mode: densityMode,
          config: activeConfig,
        });
        savedActivity = updated.activity;
      } else {
        const created = await createActivity({
          title: title.trim(),
          description: description.trim(),
          activity_type: activityType,
          subject: subject.trim(),
          grade_band: gradeBand.trim(),
          density_mode: densityMode,
          config: activeConfig,
        });
        savedActivity = created.activity;
      }

      let publishedVersionId = savedActivity.latest_published_version_id ?? null;
      if (shouldPublish) {
        const pub = await publishActivity(savedActivity.id, {
          expected_draft_revision: savedActivity.draft_revision,
          change_summary: loadedActivity
            ? "Updated activity configuration from Whiteboard Studio"
            : "Initial published version from Whiteboard Studio",
        });
        savedActivity = pub.activity;
        publishedVersionId = pub.version.id;
        toast.success(`Published "${savedActivity.title}" v${pub.version.version_number}`);
      } else {
        toast.success(`Saved "${savedActivity.title}"`);
      }

      onConfirmInsertOrUpdate({
        activity: savedActivity,
        publishedVersionId,
        isExistingUpdate: Boolean(activityId),
      });
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save activity.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <OverlayPortal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <div
          className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/35 bg-primary/15 text-primary">
                <ActivityIcon className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-foreground">
                  {loadedActivity
                    ? "Configure Activity"
                    : "Create Educational Activity"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Sandboxed declarative runtime (`internal/activities`) · Zero executable scripts
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-full border border-border bg-background p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setTab("configure")}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${
                    tab === "configure"
                      ? "bg-primary/25 font-medium text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Configure
                </button>
                <button
                  type="button"
                  onClick={() => setTab("preview")}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${
                    tab === "preview"
                      ? "bg-ochre/25 font-medium text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Live Preview
                </button>
                {!activityId && (
                  <button
                    type="button"
                    onClick={() => {
                      setTab("library");
                      void loadLibrary();
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${
                      tab === "library"
                        ? "bg-primary/25 font-medium text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Reuse Existing
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-full border border-border p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                aria-label="Close activity configurator"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {loading ? (
              <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Loading activity configuration…
              </div>
            ) : tab === "library" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    Pick any saved game or activity from your workspace to drop onto this whiteboard:
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="search"
                      value={librarySearch}
                      onChange={(e) => setLibrarySearch(e.target.value)}
                      placeholder="Filter games..."
                      className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                    />
                    <Link
                      to="/activities"
                      onClick={onClose}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-ochre hover:border-ochre/45"
                    >
                      Manage Library
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
                {loadingLibrary ? (
                  <div className="flex h-40 items-center justify-center text-xs text-muted-foreground">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
                    Loading workspace activities…
                  </div>
                ) : libraryItems.length === 0 ? (
                  <div className="rounded-xl border border-border bg-background p-6 text-center text-xs text-muted-foreground">
                    No saved activities in this workspace yet. Switch to Configure to create one.
                  </div>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {libraryItems
                      .filter(({ activity }) => {
                        const q = librarySearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          activity.title.toLowerCase().includes(q) ||
                          activity.activity_type.toLowerCase().includes(q) ||
                          (activity.subject || "").toLowerCase().includes(q)
                        );
                      })
                      .map(({ activity }) => (
                      <button
                        key={activity.id}
                        type="button"
                        onClick={() => {
                          onConfirmInsertOrUpdate({
                            activity,
                            publishedVersionId:
                              activity.latest_published_version_id ?? null,
                            isExistingUpdate: false,
                          });
                          onClose();
                        }}
                        className="flex cursor-pointer flex-col justify-between rounded-xl border border-border bg-background p-3.5 text-left transition-colors hover:border-primary/50 hover:bg-primary/10"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-display text-sm font-semibold text-foreground">
                              {activity.title}
                            </span>
                            <span className="shrink-0 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[10px] uppercase text-ochre">
                              {ACTIVITY_TYPE_META[activity.activity_type]?.shortLabel ??
                                activity.activity_type}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                            {activity.description || `${activity.subject} · ${activity.grade_band}`}
                          </p>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-[11px] text-primary">
                          <span>
                            {activity.latest_published_version_number > 0
                              ? `Published v${activity.latest_published_version_number}`
                              : `Draft r${activity.draft_revision}`}
                          </span>
                          <span>Insert onto Board →</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : tab === "preview" ? (
              <div className="h-[460px]">
                <ActivityRuntimeHost
                  activityType={activityType}
                  title={title || "Activity Preview"}
                  densityMode={densityMode}
                  config={activeConfig}
                  state="active"
                  mode="preview"
                  canSubmit={true}
                />
              </div>
            ) : (
              <div className="space-y-5">
                {/* Activity Template & Metadata */}
                <div className="grid gap-3 sm:grid-cols-2">
                  {!loadedActivity && (
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        Runtime Type
                      </label>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {ALL_ACTIVITY_TYPES.map((t) => {
                          const meta = ACTIVITY_TYPE_META[t];
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() => {
                                setActivityType(t);
                                setTitle(DEFAULT_TITLES[t]);
                                setGenericConfig(createStarterConfigForType(t));
                              }}
                              className={`cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors ${
                                activityType === t
                                  ? "border-primary/60 bg-primary/15"
                                  : "border-border bg-background hover:border-foreground/25"
                              }`}
                            >
                              <div className="text-xs font-semibold text-foreground">
                                {meta.label}
                              </div>
                              <div className="mt-0.5 line-clamp-2 text-[10px] text-muted-foreground">
                                {meta.description}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                      Title
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                      placeholder="Activity title"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                        Subject
                      </label>
                      <input
                        type="text"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        className="w-full rounded-xl border border-border bg-background px-2.5 py-2 text-xs text-foreground outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                        Grade Band
                      </label>
                      <input
                        type="text"
                        value={gradeBand}
                        onChange={(e) => setGradeBand(e.target.value)}
                        className="w-full rounded-xl border border-border bg-background px-2.5 py-2 text-xs text-foreground outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                        Learner Mode
                      </label>
                      <select
                        value={densityMode}
                        onChange={(e) =>
                          setDensityMode(e.target.value as DensityMode)
                        }
                        className="w-full rounded-xl border border-border bg-background px-2 py-2 text-xs text-foreground outline-none focus:border-primary"
                      >
                        <option value="early_learners">Early Learners</option>
                        <option value="primary">Primary</option>
                        <option value="middle">Middle</option>
                        <option value="high_school">High School</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Type-specific Declarative Schema Editor */}
                {activityType !== "quick_quiz" && activityType !== "sort_match" ? (
                  <div className="space-y-3 rounded-xl border border-ochre/30 bg-background p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-foreground">
                          {ACTIVITY_TYPE_META[activityType].label} Starter Ready
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Pre-configured with curated starter items. Switch to Live Preview above to test, or open in the full Activity Studio to customize every slot, pair, or diagram hotspot pin.
                        </p>
                      </div>
                      {loadedActivity && (
                        <Link
                          to={`/activities/${loadedActivity.id}`}
                          onClick={onClose}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-primary/45 bg-primary/16 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/25"
                        >
                          Open Full Studio
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                ) : activityType === "quick_quiz" ? (
                  <div className="space-y-4">
                    <div className="grid gap-3 rounded-xl border border-border bg-background p-3.5 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] text-muted-foreground">
                          Learner Instructions
                        </label>
                        <input
                          type="text"
                          value={quizConfig.instructions}
                          onChange={(e) =>
                            setQuizConfig((prev) => ({
                              ...prev,
                              instructions: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                        />
                      </div>
                      <div className="flex flex-col justify-center gap-1.5 text-xs">
                        <label className="flex cursor-pointer items-center gap-2 text-foreground">
                          <input
                            type="checkbox"
                            checked={quizConfig.allow_retry}
                            onChange={(e) =>
                              setQuizConfig((prev) => ({
                                ...prev,
                                allow_retry: e.target.checked,
                              }))
                            }
                            className="accent-primary"
                          />
                          Allow retry
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 text-foreground">
                          <input
                            type="checkbox"
                            checked={quizConfig.show_immediate_feedback}
                            onChange={(e) =>
                              setQuizConfig((prev) => ({
                                ...prev,
                                show_immediate_feedback: e.target.checked,
                              }))
                            }
                            className="accent-primary"
                          />
                          Show immediate feedback
                        </label>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {quizConfig.questions.map((q, qIdx) => (
                        <div
                          key={q.id}
                          className="space-y-2.5 rounded-xl border border-border bg-background p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ochre">
                              Question {qIdx + 1}
                            </span>
                            <div className="flex items-center gap-2">
                              <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                Points
                                <input
                                  type="number"
                                  min={1}
                                  max={100}
                                  value={q.points}
                                  onChange={(e) => {
                                    const pts = Math.max(
                                      1,
                                      Number(e.target.value) || 10,
                                    );
                                    setQuizConfig((prev) => ({
                                      ...prev,
                                      questions: prev.questions.map((item) =>
                                        item.id === q.id
                                          ? { ...item, points: pts }
                                          : item,
                                      ),
                                    }));
                                  }}
                                  className="w-16 rounded-lg border border-border bg-card px-2 py-1 text-xs text-foreground"
                                />
                              </label>
                              {quizConfig.questions.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setQuizConfig((prev) => ({
                                      ...prev,
                                      questions: prev.questions.filter(
                                        (item) => item.id !== q.id,
                                      ),
                                    }))
                                  }
                                  className="cursor-pointer rounded-lg border border-border p-1 text-muted-foreground hover:border-destructive/50 hover:text-destructive"
                                  aria-label={`Remove question ${qIdx + 1}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <input
                            type="text"
                            value={q.prompt}
                            onChange={(e) =>
                              setQuizConfig((prev) => ({
                                ...prev,
                                questions: prev.questions.map((item) =>
                                  item.id === q.id
                                    ? { ...item, prompt: e.target.value }
                                    : item,
                                ),
                              }))
                            }
                            placeholder="Question prompt (supports math formulas inside $...$)"
                            className="w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                          />

                          <div className="grid gap-2 sm:grid-cols-2">
                            {q.options.map((opt, optIdx) => {
                              const isCorrect = q.correct_option_id === opt.id;
                              return (
                                <div
                                  key={opt.id}
                                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${
                                    isCorrect
                                      ? "border-primary/60 bg-primary/12"
                                      : "border-border bg-card"
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`correct-${q.id}`}
                                    checked={isCorrect}
                                    onChange={() =>
                                      setQuizConfig((prev) => ({
                                        ...prev,
                                        questions: prev.questions.map((item) =>
                                          item.id === q.id
                                            ? { ...item, correct_option_id: opt.id }
                                            : item,
                                        ),
                                      }))
                                    }
                                    title="Mark as correct answer"
                                    className="cursor-pointer accent-primary"
                                  />
                                  <input
                                    type="text"
                                    value={opt.label}
                                    onChange={(e) =>
                                      setQuizConfig((prev) => ({
                                        ...prev,
                                        questions: prev.questions.map((item) =>
                                          item.id === q.id
                                            ? {
                                                ...item,
                                                options: item.options.map((o) =>
                                                  o.id === opt.id
                                                    ? { ...o, label: e.target.value }
                                                    : o,
                                                ),
                                              }
                                            : item,
                                        ),
                                      }))
                                    }
                                    placeholder={`Choice ${String.fromCharCode(65 + optIdx)}`}
                                    className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none"
                                  />
                                  {q.options.length > 2 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setQuizConfig((prev) => ({
                                          ...prev,
                                          questions: prev.questions.map((item) => {
                                            if (item.id !== q.id) return item;
                                            const nextOpts = item.options.filter(
                                              (o) => o.id !== opt.id,
                                            );
                                            return {
                                              ...item,
                                              options: nextOpts,
                                              correct_option_id:
                                                item.correct_option_id === opt.id
                                                  ? nextOpts[0]?.id
                                                  : item.correct_option_id,
                                            };
                                          }),
                                        }))
                                      }
                                      className="cursor-pointer text-muted-foreground hover:text-destructive"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="text"
                              value={q.explanation ?? ""}
                              onChange={(e) =>
                                setQuizConfig((prev) => ({
                                  ...prev,
                                  questions: prev.questions.map((item) =>
                                    item.id === q.id
                                      ? { ...item, explanation: e.target.value }
                                      : item,
                                  ),
                                }))
                              }
                              placeholder="Optional explanation shown after submission"
                              className="min-w-0 flex-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] text-foreground outline-none focus:border-primary"
                            />
                            {q.options.length < 6 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setQuizConfig((prev) => ({
                                    ...prev,
                                    questions: prev.questions.map((item) =>
                                      item.id === q.id
                                        ? {
                                            ...item,
                                            options: [
                                              ...item.options,
                                              {
                                                id: shortId("opt"),
                                                label: `Choice ${item.options.length + 1}`,
                                              },
                                            ],
                                          }
                                        : item,
                                    ),
                                  }))
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-muted/60 px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground"
                              >
                                <Plus className="h-3 w-3" />
                                Option
                              </button>
                            )}
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() => {
                          const qId = shortId("q");
                          const o1 = shortId("opt");
                          const o2 = shortId("opt");
                          setQuizConfig((prev) => ({
                            ...prev,
                            questions: [
                              ...prev.questions,
                              {
                                id: qId,
                                prompt: "New question prompt",
                                options: [
                                  { id: o1, label: "Option A" },
                                  { id: o2, label: "Option B" },
                                ],
                                correct_option_id: o1,
                                explanation: "",
                                points: 10,
                              },
                            ],
                          }));
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-primary/45 bg-primary/8 px-3.5 py-2 text-xs font-medium text-primary hover:bg-primary/15"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Question
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid gap-3 rounded-xl border border-border bg-background p-3.5 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] text-muted-foreground">
                          Learner Instructions
                        </label>
                        <input
                          type="text"
                          value={sortConfig.instructions}
                          onChange={(e) =>
                            setSortConfig((prev) => ({
                              ...prev,
                              instructions: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] text-muted-foreground">
                          Pts / Card
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={sortConfig.points_per_item}
                            onChange={(e) =>
                              setSortConfig((prev) => ({
                                ...prev,
                                points_per_item: Math.max(
                                  1,
                                  Number(e.target.value) || 10,
                                ),
                              }))
                            }
                            className="mt-1 block w-20 rounded-lg border border-border bg-card px-2 py-1 text-xs text-foreground"
                          />
                        </label>
                        <label className="mt-4 flex cursor-pointer items-center gap-1.5 text-xs text-foreground">
                          <input
                            type="checkbox"
                            checked={sortConfig.allow_retry}
                            onChange={(e) =>
                              setSortConfig((prev) => ({
                                ...prev,
                                allow_retry: e.target.checked,
                              }))
                            }
                            className="accent-primary"
                          />
                          Allow retry
                        </label>
                      </div>
                    </div>

                    {/* Target Bins / Categories */}
                    <div className="space-y-2 rounded-xl border border-border bg-background p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-ochre">
                          Target Categories (Drop Bins)
                        </span>
                        {sortConfig.categories.length < 4 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextIdx = sortConfig.categories.length;
                              setSortConfig((prev) => ({
                                ...prev,
                                categories: [
                                  ...prev.categories,
                                  {
                                    id: shortId("cat"),
                                    label: `Category ${nextIdx + 1}`,
                                    color:
                                      SORT_COLOR_SWATCHES[
                                        nextIdx % SORT_COLOR_SWATCHES.length
                                      ],
                                  },
                                ],
                              }));
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-muted/60 px-2.5 py-1 text-[11px] text-foreground hover:border-primary/50"
                          >
                            <Plus className="h-3 w-3" />
                            Category
                          </button>
                        )}
                      </div>

                      <div className="grid gap-2 sm:grid-cols-2">
                        {sortConfig.categories.map((cat) => (
                          <div
                            key={cat.id}
                            className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5"
                          >
                            <div className="flex gap-1">
                              {SORT_COLOR_SWATCHES.map((swatch) => (
                                <button
                                  key={swatch}
                                  type="button"
                                  onClick={() =>
                                    setSortConfig((prev) => ({
                                      ...prev,
                                      categories: prev.categories.map((c) =>
                                        c.id === cat.id
                                          ? { ...c, color: swatch }
                                          : c,
                                      ),
                                    }))
                                  }
                                  style={{ backgroundColor: swatch }}
                                  className={`h-3.5 w-3.5 cursor-pointer rounded-full ${
                                    cat.color === swatch
                                      ? "ring-2 ring-white"
                                      : "opacity-55 hover:opacity-100"
                                  }`}
                                  aria-label={`Color ${swatch}`}
                                />
                              ))}
                            </div>
                            <input
                              type="text"
                              value={cat.label}
                              onChange={(e) =>
                                setSortConfig((prev) => ({
                                  ...prev,
                                  categories: prev.categories.map((c) =>
                                    c.id === cat.id
                                      ? { ...c, label: e.target.value }
                                      : c,
                                  ),
                                }))
                              }
                              className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none"
                            />
                            {sortConfig.categories.length > 2 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSortConfig((prev) => {
                                    const remaining = prev.categories.filter(
                                      (c) => c.id !== cat.id,
                                    );
                                    const fallbackId = remaining[0]?.id ?? "";
                                    return {
                                      ...prev,
                                      categories: remaining,
                                      items: prev.items.map((it) =>
                                        it.target_category_id === cat.id
                                          ? {
                                              ...it,
                                              target_category_id: fallbackId,
                                            }
                                          : it,
                                      ),
                                    };
                                  })
                                }
                                className="cursor-pointer text-muted-foreground hover:text-destructive"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Draggable Items */}
                    <div className="space-y-2 rounded-xl border border-border bg-background p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-primary">
                          Draggable Cards ({sortConfig.items.length})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSortConfig((prev) => ({
                              ...prev,
                              items: [
                                ...prev.items,
                                {
                                  id: shortId("item"),
                                  label: `Card ${prev.items.length + 1}`,
                                  target_category_id:
                                    prev.categories[0]?.id ?? "",
                                },
                              ],
                            }))
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-muted/60 px-2.5 py-1 text-[11px] text-foreground hover:border-primary/50"
                        >
                          <Plus className="h-3 w-3" />
                          Add Card
                        </button>
                      </div>

                      <div className="space-y-2">
                        {sortConfig.items.map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5"
                          >
                            <input
                              type="text"
                              value={item.label}
                              onChange={(e) =>
                                setSortConfig((prev) => ({
                                  ...prev,
                                  items: prev.items.map((it) =>
                                    it.id === item.id
                                      ? { ...it, label: e.target.value }
                                      : it,
                                  ),
                                }))
                              }
                              placeholder="Card text"
                              className="min-w-[160px] flex-1 bg-transparent text-xs text-foreground outline-none"
                            />
                            <select
                              value={item.target_category_id ?? ""}
                              onChange={(e) =>
                                setSortConfig((prev) => ({
                                  ...prev,
                                  items: prev.items.map((it) =>
                                    it.id === item.id
                                      ? {
                                          ...it,
                                          target_category_id: e.target.value,
                                        }
                                      : it,
                                  ),
                                }))
                              }
                              className="rounded-lg border border-border bg-background px-2 py-1 text-xs text-ochre outline-none"
                            >
                              {sortConfig.categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  → {c.label}
                                </option>
                              ))}
                            </select>
                            {sortConfig.items.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSortConfig((prev) => ({
                                    ...prev,
                                    items: prev.items.filter(
                                      (it) => it.id !== item.id,
                                    ),
                                  }))
                                }
                                className="cursor-pointer text-muted-foreground hover:text-destructive"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          {tab !== "library" && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background px-5 py-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                Server validates schema & redacts answer keys before learners load runs.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-full border border-border px-4 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving || loading}
                  onClick={() => void handleSave(false)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-muted/60 px-4 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5 text-ochre" />
                  )}
                  {loadedActivity ? "Save Draft" : "Save Draft & Insert"}
                </button>
                <button
                  type="button"
                  disabled={saving || loading}
                  onClick={() => void handleSave(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Rocket className="h-3.5 w-3.5" />
                  )}
                  {loadedActivity
                    ? "Publish Version"
                    : "Publish & Insert onto Board"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </OverlayPortal>
  );
}
