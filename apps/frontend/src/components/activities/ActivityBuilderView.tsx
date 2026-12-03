import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Clock,
  Eye,
  History,
  Image as ImageIcon,
  MapPin,
  MoreHorizontal,
  Play,
  Plus,
  RotateCcw,
  Save,
  Send,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { MeResponse } from "@/lib/auth";
import {
  ACTIVITY_TYPE_META,
  getActivity,
  listActivityVersions,
  publishActivity,
  restoreActivityVersion,
  saveActivityDraft,
  type ActivityConfig,
  type ActivityDetail,
  type ActivityVersionSummary,
  type DiagramLabelConfig,
  type DiagramLabelPin,
  type DiagramPresetId,
  type FillBlankConfig,
  type FillBlankSlot,
  type MemoryMatchConfig,
  type QuickQuizConfig,
  type SortMatchConfig,
} from "@/lib/activities";
import type { DensityMode } from "@/lib/lessons";
import { getResourceDownloadURL, type ResourceItem } from "@/lib/resources";
import { ActivityRuntimeHost } from "@/activity-runtime/ActivityRuntimeHost";
import { DiagramPresetBackdrop } from "@/activity-runtime/DiagramLabelPlayer";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { ResourcePickerModal } from "@/components/studio/ResourcePickerModal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LaunchActivityRunModal } from "./LaunchActivityRunModal";

interface ActivityBuilderViewProps {
  me: MeResponse;
}

const DIAGRAM_PRESETS: Array<{ id: DiagramPresetId; label: string }> = [
  { id: "plant_cell", label: "Plant Cell (Biology)" },
  { id: "water_cycle", label: "Water Cycle (Earth Science)" },
  { id: "human_heart", label: "Human Heart (Anatomy)" },
  { id: "coordinate_quadrants", label: "Coordinate Plane (Math)" },
  { id: "solar_system", label: "Solar System (Astronomy)" },
  { id: "custom_image", label: "Custom Image (Backblaze B2)" },
];

const SORT_COLORS = ["#8FAF94", "#D6C29F", "#7AAED6", "#D47A6A", "#B59AD6"];

export function ActivityBuilderView({ me }: ActivityBuilderViewProps) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const activeMembership =
    me.memberships.find((m) => m.tenant_id === me.active_tenant_id) ?? null;
  const isTeacher =
    activeMembership?.role === "teacher" ||
    activeMembership?.role === "org_admin" ||
    activeMembership?.role === "platform_admin";

  const [detail, setDetail] = useState<ActivityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Editable draft state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState("");
  const [gradeBand, setGradeBand] = useState("");
  const [densityMode, setDensityMode] = useState<DensityMode>("middle");
  const [config, setConfig] = useState<ActivityConfig | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // View state & modals
  const [studioTab, setStudioTab] = useState<"edit" | "preview">("edit");
  const [publishOpen, setPublishOpen] = useState(false);
  const [changeSummary, setChangeSummary] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<ActivityVersionSummary[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [restoringVersion, setRestoringVersion] = useState<number | null>(null);
  const [resourcePickerOpen, setResourcePickerOpen] = useState(false);
  const [diagramBgUrl, setDiagramBgUrl] = useState<string | null>(null);
  const [activePinId, setActivePinId] = useState<string | null>(null);

  const autosaveTimerRef = useRef<number | null>(null);

  const hydrateFromDetail = useCallback((d: ActivityDetail) => {
    setDetail(d);
    setTitle(d.activity.title);
    setDescription(d.activity.description);
    setSubject(d.activity.subject);
    setGradeBand(d.activity.grade_band);
    setDensityMode(d.activity.density_mode);
    setConfig(d.activity.config);
    setDirty(false);
  }, []);

  const loadActivity = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const d = await getActivity(id);
      hydrateFromDetail(d);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load activity.",
      );
    } finally {
      setLoading(false);
    }
  }, [id, hydrateFromDetail]);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  // Resolve B2 custom diagram image preview when diagram_label uses custom_image
  const diagramBgResourceId =
    detail?.activity.activity_type === "diagram_label" && config
      ? (config as DiagramLabelConfig).background_resource_id
      : undefined;

  useEffect(() => {
    let cancelled = false;
    if (!diagramBgResourceId) {
      setDiagramBgUrl(null);
      return;
    }
    void (async () => {
      try {
        const res = await getResourceDownloadURL(diagramBgResourceId);
        if (!cancelled) setDiagramBgUrl(res.download_url);
      } catch {
        if (!cancelled) setDiagramBgUrl(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [diagramBgResourceId]);

  const handleSave = useCallback(
    async (silent = false) => {
      if (!detail || !config || !isTeacher) return false;
      setSaving(true);
      try {
        const updated = await saveActivityDraft(detail.activity.id, {
          expected_draft_revision: detail.activity.draft_revision,
          title: title.trim() || "Untitled Activity",
          description: description.trim(),
          subject: subject.trim(),
          grade_band: gradeBand.trim(),
          density_mode: densityMode,
          config,
        });
        setDetail(updated);
        setDirty(false);
        setLastSavedAt(
          new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
        if (!silent) toast.success("Draft saved");
        return true;
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Unable to save draft.",
        );
        return false;
      } finally {
        setSaving(false);
      }
    },
    [detail, config, isTeacher, title, description, subject, gradeBand, densityMode],
  );

  // Debounced autosave (2s after last edit)
  useEffect(() => {
    if (!dirty || !detail || !config || !isTeacher) return;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      void handleSave(true);
    }, 2000);
    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, [dirty, detail, config, isTeacher, handleSave]);

  const mutateConfig = (updater: (prev: ActivityConfig) => ActivityConfig) => {
    setConfig((prev) => {
      if (!prev) return prev;
      setDirty(true);
      return updater(prev);
    });
  };

  const handlePublish = async () => {
    if (!detail) return;
    if (dirty) {
      const saved = await handleSave(true);
      if (!saved) return;
    }
    setPublishing(true);
    try {
      const fresh = await getActivity(detail.activity.id);
      const res = await publishActivity(fresh.activity.id, {
        expected_draft_revision: fresh.activity.draft_revision,
        change_summary: changeSummary.trim() || undefined,
      });
      const reloaded = await getActivity(fresh.activity.id);
      hydrateFromDetail(reloaded);
      setPublishOpen(false);
      setChangeSummary("");
      toast.success(`Published Version ${res.version.version_number}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to publish.");
    } finally {
      setPublishing(false);
    }
  };

  const openVersionHistory = async () => {
    if (!detail) return;
    setVersionsOpen(true);
    setLoadingVersions(true);
    try {
      const res = await listActivityVersions(detail.activity.id);
      setVersions(res.versions ?? []);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load version history.",
      );
    } finally {
      setLoadingVersions(false);
    }
  };

  const handleRestoreVersion = async (versionNumber: number) => {
    if (!detail) return;
    setRestoringVersion(versionNumber);
    try {
      const restored = await restoreActivityVersion(
        detail.activity.id,
        versionNumber,
        detail.activity.draft_revision,
      );
      hydrateFromDetail(restored);
      setVersionsOpen(false);
      toast.success(`Restored draft from Version ${versionNumber}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to restore version.",
      );
    } finally {
      setRestoringVersion(null);
    }
  };

  const handleOpenLaunch = async () => {
    if (dirty) {
      const saved = await handleSave(true);
      if (!saved) return;
    }
    setLaunchOpen(true);
  };

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="flex items-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/85 px-5 py-4 text-sm text-[#A6B0A8] backdrop-blur-md">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
          Loading Activity Studio...
        </div>
      </div>
    );
  }

  if (loadError || !detail || !config) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/90 p-6 text-center backdrop-blur-md">
          <h1 className="font-display text-lg font-semibold text-[#F3F0E8]">
            Unable to Open Activity
          </h1>
          <p className="mt-2 text-xs text-[#F4C2C2]">
            {loadError ?? "Activity not found."}
          </p>
          <button
            type="button"
            onClick={() => navigate("/activities")}
            className="mt-4 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Activities
          </button>
        </div>
      </div>
    );
  }

  const activityType = detail.activity.activity_type;
  const typeMeta = ACTIVITY_TYPE_META[activityType];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Pinned Transparent Top Slot with Frosted Micro-Bar */}
      <header className="shrink-0 bg-transparent px-3 pt-2.5 pb-2 sm:px-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/88 px-3 py-2 backdrop-blur-md">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate("/activities")}
              aria-label="Back to activities"
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/70 text-[#A6B0A8] hover:text-[#F3F0E8]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <input
              type="text"
              value={title}
              disabled={!isTeacher}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              aria-label="Activity title"
              className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 font-display text-base font-semibold text-[#F3F0E8] hover:border-[#F3F0E8]/12 focus:border-[#8FAF94]/50 focus:bg-[#101411]/70 focus:outline-none"
            />
            <span className="hidden rounded-full border border-[#D6C29F]/35 bg-[#D6C29F]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#D6C29F] sm:inline-flex">
              {typeMeta.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Edit / Preview Toggle */}
            <div className="flex items-center rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 p-0.5">
              <button
                type="button"
                onClick={() => setStudioTab("edit")}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                  studioTab === "edit"
                    ? "bg-[#8FAF94]/22 text-[#F3F0E8]"
                    : "text-[#A6B0A8] hover:text-[#F3F0E8]"
                }`}
              >
                <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setStudioTab("preview")}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                  studioTab === "preview"
                    ? "bg-[#8FAF94]/22 text-[#F3F0E8]"
                    : "text-[#A6B0A8] hover:text-[#F3F0E8]"
                }`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Preview &amp; Test
              </button>
            </div>

            {isTeacher && (
              <>
                <span className="hidden items-center gap-1 px-2 text-[11px] text-[#A6B0A8] md:inline-flex">
                  {saving ? (
                    <>
                      <Clock className="h-3 w-3 animate-spin" aria-hidden="true" />
                      Saving...
                    </>
                  ) : dirty ? (
                    "Unsaved"
                  ) : (
                    <>
                      <Check className="h-3 w-3 text-[#8FAF94]" aria-hidden="true" />
                      {lastSavedAt ? `Saved ${lastSavedAt}` : `Rev ${detail.activity.draft_revision}`}
                    </>
                  )}
                </span>

                <button
                  type="button"
                  disabled={saving || !dirty}
                  onClick={() => void handleSave(false)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/70 px-2.5 text-xs font-medium text-[#F3F0E8] hover:border-[#8FAF94]/50 disabled:opacity-45"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Save</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPublishOpen(true)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl border border-[#D6C29F]/40 bg-[#D6C29F]/14 px-2.5 text-xs font-semibold text-[#D6C29F] hover:bg-[#D6C29F]/22"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  Publish
                </button>

                <button
                  type="button"
                  onClick={() => void handleOpenLaunch()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-[#8FAF94] px-3 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8]"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Host Live
                </button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="More studio actions"
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/70 text-[#A6B0A8] hover:text-[#F3F0E8]"
                    >
                      <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="w-48 rounded-xl border border-[#F3F0E8]/14 bg-[#181F1A] text-[#F3F0E8]"
                  >
                    <DropdownMenuItem
                      onClick={() => void openVersionHistory()}
                      className="cursor-pointer gap-2 text-xs"
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      Version History ({detail.activity.latest_published_version_number})
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Studio Body */}
      {studioTab === "preview" ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8">
          <div className="mx-auto max-w-4xl py-2">
            <div className="mb-3 flex items-center justify-between rounded-xl border border-[#D6C29F]/30 bg-[#181F1A]/85 px-4 py-2.5 text-xs text-[#D6C29F] backdrop-blur-md">
              <span>
                Interactive Learner Preview — test your declarative config safely before hosting live.
              </span>
              <button
                type="button"
                onClick={() => setStudioTab("edit")}
                className="cursor-pointer font-semibold underline"
              >
                Return to Editor
              </button>
            </div>
            <div className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/88 p-5 backdrop-blur-md">
              <ActivityRuntimeHost
                activityType={activityType}
                title={title}
                densityMode={densityMode}
                config={config}
                state="active"
                mode="preview"
                canSubmit
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="mx-auto grid min-h-0 w-full max-w-7xl flex-1 grid-cols-1 gap-4 overflow-y-auto px-3 pb-6 sm:px-4 lg:grid-cols-[280px_minmax(0,1fr)] lg:overflow-hidden">
          {/* Left Metadata Rail */}
          <aside className="space-y-4 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-4 backdrop-blur-md lg:min-h-0 lg:overflow-y-auto">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F3F0E8]">
                Activity Details
              </h2>
              <p className="mt-0.5 text-[11px] text-[#A6B0A8]">
                Metadata &amp; age-adaptive presentation settings.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#A6B0A8]">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Learning goal or teacher notes..."
                  className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 px-3 py-2 text-xs text-[#F3F0E8] focus:border-[#8FAF94]/55 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#A6B0A8]">
                  Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Mathematics, Science..."
                  className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 px-3 py-1.5 text-xs text-[#F3F0E8] focus:border-[#8FAF94]/55 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#A6B0A8]">
                  Grade Band
                </label>
                <input
                  type="text"
                  value={gradeBand}
                  onChange={(e) => {
                    setGradeBand(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Grades 6–8"
                  className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 px-3 py-1.5 text-xs text-[#F3F0E8] focus:border-[#8FAF94]/55 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#A6B0A8]">
                  Age Density Profile
                </label>
                <select
                  value={densityMode}
                  onChange={(e) => {
                    setDensityMode(e.target.value as DensityMode);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/90 px-3 py-1.5 text-xs text-[#F3F0E8] focus:border-[#8FAF94]/55 focus:outline-none"
                >
                  <option value="early_learners">Early Learners (Pre-K – 2)</option>
                  <option value="primary">Primary (Grades 3 – 5)</option>
                  <option value="middle">Middle School (Grades 6 – 8)</option>
                  <option value="high_school">High School (Grades 9 – 12)</option>
                </select>
              </div>
            </div>

            <div className="rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/60 p-3 text-[11px] text-[#A6B0A8]">
              <p className="font-semibold text-[#F3F0E8]">Publication Status</p>
              <p className="mt-1">
                Status:{" "}
                <span className="font-semibold text-[#8FAF94] uppercase">
                  {detail.activity.status}
                </span>
              </p>
              <p className="mt-0.5">
                Published versions: {detail.activity.latest_published_version_number}
              </p>
              <p className="mt-0.5">
                Draft revision: #{detail.activity.draft_revision}
              </p>
            </div>
          </aside>

          {/* Main Declarative Config Editor */}
          <section className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/86 p-4 backdrop-blur-md sm:p-5 lg:min-h-0 lg:overflow-y-auto">
            {activityType === "quick_quiz" && (
              <QuickQuizEditor
                cfg={config as QuickQuizConfig}
                onChange={(next) => mutateConfig(() => next)}
              />
            )}
            {activityType === "sort_match" && (
              <SortMatchEditor
                cfg={config as SortMatchConfig}
                onChange={(next) => mutateConfig(() => next)}
              />
            )}
            {activityType === "fill_blank" && (
              <FillBlankEditor
                cfg={config as FillBlankConfig}
                onChange={(next) => mutateConfig(() => next)}
              />
            )}
            {activityType === "memory_match" && (
              <MemoryMatchEditor
                cfg={config as MemoryMatchConfig}
                onChange={(next) => mutateConfig(() => next)}
              />
            )}
            {activityType === "diagram_label" && (
              <DiagramLabelEditor
                cfg={config as DiagramLabelConfig}
                bgUrl={diagramBgUrl}
                activePinId={activePinId}
                onSelectPin={setActivePinId}
                onOpenResourcePicker={() => setResourcePickerOpen(true)}
                onChange={(next) => mutateConfig(() => next)}
              />
            )}
          </section>
        </div>
      )}

      {/* Resource Picker for Custom Diagram Image (Backblaze B2) */}
      <ResourcePickerModal
        open={resourcePickerOpen}
        onClose={() => setResourcePickerOpen(false)}
        onSelect={(resource: ResourceItem) => {
          if (!resource.content_type.startsWith("image/")) {
            toast.error("Please select a PNG, JPEG, or WebP image for diagrams.");
            return;
          }
          mutateConfig((prev) => ({
            ...(prev as DiagramLabelConfig),
            diagram_preset: "custom_image",
            background_resource_id: resource.id,
          }));
          toast.success(`Diagram image set to ${resource.filename}`);
        }}
      />

      {/* Publish Modal */}
      {publishOpen && (
        <OverlayPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="publish-activity-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#101411]/75 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-md rounded-2xl border border-[#F3F0E8]/16 bg-[#181F1A]/95 p-5 text-[#F3F0E8]">
              <h2
                id="publish-activity-title"
                className="font-display text-lg font-semibold text-[#F3F0E8]"
              >
                Publish Immutable Snapshot
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A6B0A8]">
                Publishing locks a new immutable version for live runs, lessons, and whiteboards. Live gameplay never overwrites your source draft.
              </p>
              <div className="mt-4">
                <label className="mb-1 block text-xs font-medium text-[#A6B0A8]">
                  Version Notes (optional)
                </label>
                <input
                  type="text"
                  value={changeSummary}
                  onChange={(e) => setChangeSummary(e.target.value)}
                  placeholder="e.g. Added question 4 and updated hints"
                  className="w-full rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/80 px-3 py-2 text-xs text-[#F3F0E8] focus:border-[#8FAF94]/60 focus:outline-none"
                />
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  className="inline-flex min-h-9 cursor-pointer items-center rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/70 px-3.5 py-1.5 text-xs font-medium text-[#A6B0A8] hover:text-[#F3F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => void handlePublish()}
                  className="inline-flex min-h-9 cursor-pointer items-center rounded-xl bg-[#8FAF94] px-4 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8] disabled:opacity-60"
                >
                  {publishing ? "Publishing..." : "Publish Version"}
                </button>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}

      {/* Version History Drawer */}
      {versionsOpen && (
        <OverlayPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="activity-versions-title"
            className="fixed inset-0 z-50 flex justify-end bg-[#101411]/70 backdrop-blur-sm"
          >
            <div className="flex h-full w-full max-w-md flex-col border-l border-[#F3F0E8]/14 bg-[#181F1A]/96 p-5 text-[#F3F0E8]">
              <div className="flex items-center justify-between border-b border-[#F3F0E8]/10 pb-3">
                <h2
                  id="activity-versions-title"
                  className="font-display text-lg font-semibold text-[#F3F0E8]"
                >
                  Published Versions
                </h2>
                <button
                  type="button"
                  onClick={() => setVersionsOpen(false)}
                  aria-label="Close version history"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/12 bg-[#101411]/70 text-[#A6B0A8] hover:text-[#F3F0E8]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto">
                {loadingVersions ? (
                  <p className="text-xs text-[#A6B0A8]">Loading versions...</p>
                ) : versions.length === 0 ? (
                  <p className="text-xs text-[#A6B0A8]">
                    No published versions yet. Click Publish to create Version 1.
                  </p>
                ) : (
                  versions.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/65 p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#F3F0E8]">
                          Version {v.version_number}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#A6B0A8]">
                          {v.change_summary || "No summary provided"}
                        </p>
                        <p className="mt-1 text-[10px] text-[#7E8A80]">
                          {new Date(v.created_at).toLocaleString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={restoringVersion !== null}
                        onClick={() =>
                          void handleRestoreVersion(v.version_number)
                        }
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#8FAF94]/40 bg-[#8FAF94]/14 px-2.5 py-1 text-[11px] font-semibold text-[#8FAF94] hover:bg-[#8FAF94]/25 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        {restoringVersion === v.version_number
                          ? "Restoring..."
                          : "Restore"}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}

      {/* Launch Live Arena Modal */}
      <LaunchActivityRunModal
        open={launchOpen}
        activity={detail}
        onClose={() => setLaunchOpen(false)}
        onLaunched={(runDetail) =>
          navigate(`/activities/runs/${runDetail.run.id}`)
        }
      />
    </div>
  );
}

// --- 1. Quick Quiz Editor ---
function QuickQuizEditor({
  cfg,
  onChange,
}: {
  cfg: QuickQuizConfig;
  onChange: (next: QuickQuizConfig) => void;
}) {
  const questions = cfg.questions ?? [];

  const addQuestion = () => {
    const idx = questions.length + 1;
    onChange({
      ...cfg,
      questions: [
        ...questions,
        {
          id: `q${Date.now().toString(36)}`,
          prompt: `Question ${idx}: `,
          options: [
            { id: "a", label: "Option A" },
            { id: "b", label: "Option B" },
            { id: "c", label: "Option C" },
            { id: "d", label: "Option D" },
          ],
          correct_option_id: "a",
          explanation: "",
          points: 10,
        },
      ],
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F3F0E8]">
            Quick Quiz Questions
          </h2>
          <p className="text-xs text-[#A6B0A8]">
            Wrap math expressions in <code className="text-[#D6C29F]">$...$</code> for KaTeX rendering (e.g. <code className="text-[#D6C29F]">$y = 2x + 1$</code>).
          </p>
        </div>
        <button
          type="button"
          onClick={addQuestion}
          className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#8FAF94] px-3 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add Question
        </button>
      </div>

      <div>
        <label className="mb-1 block text-[11px] font-medium text-[#A6B0A8]">
          Learner Instructions
        </label>
        <input
          type="text"
          value={cfg.instructions ?? ""}
          onChange={(e) => onChange({ ...cfg, instructions: e.target.value })}
          className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 px-3 py-2 text-xs text-[#F3F0E8]"
        />
      </div>

      <div className="space-y-3">
        {questions.map((q, qIdx) => (
          <div
            key={q.id}
            className="space-y-3 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/60 p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#D6C29F]">
                Question {qIdx + 1}
              </span>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-[#A6B0A8]">
                  Pts
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={q.points}
                    onChange={(e) => {
                      const next = [...questions];
                      next[qIdx] = { ...q, points: Number(e.target.value) || 10 };
                      onChange({ ...cfg, questions: next });
                    }}
                    className="w-14 rounded-lg border border-[#F3F0E8]/12 bg-[#181F1A] px-2 py-0.5 text-xs text-[#F3F0E8]"
                  />
                </label>
                {questions.length > 1 && (
                  <button
                    type="button"
                    aria-label="Delete question"
                    onClick={() =>
                      onChange({
                        ...cfg,
                        questions: questions.filter((_, i) => i !== qIdx),
                      })
                    }
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/10 text-[#A6B0A8] hover:text-[#F4C2C2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <textarea
              rows={2}
              value={q.prompt}
              onChange={(e) => {
                const next = [...questions];
                next[qIdx] = { ...q, prompt: e.target.value };
                onChange({ ...cfg, questions: next });
              }}
              placeholder="Enter question prompt..."
              className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#181F1A]/85 px-3 py-2 text-xs text-[#F3F0E8]"
            />

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {q.options.map((opt, optIdx) => (
                <div
                  key={opt.id}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 ${
                    q.correct_option_id === opt.id
                      ? "border-[#8FAF94]/60 bg-[#8FAF94]/12"
                      : "border-[#F3F0E8]/10 bg-[#181F1A]/60"
                  }`}
                >
                  <input
                    type="radio"
                    name={`correct-${q.id}`}
                    checked={q.correct_option_id === opt.id}
                    onChange={() => {
                      const next = [...questions];
                      next[qIdx] = { ...q, correct_option_id: opt.id };
                      onChange({ ...cfg, questions: next });
                    }}
                    aria-label={`Mark option ${opt.id} as correct`}
                    className="accent-[#8FAF94]"
                  />
                  <input
                    type="text"
                    value={opt.label}
                    onChange={(e) => {
                      const nextOpts = [...q.options];
                      nextOpts[optIdx] = { ...opt, label: e.target.value };
                      const next = [...questions];
                      next[qIdx] = { ...q, options: nextOpts };
                      onChange({ ...cfg, questions: next });
                    }}
                    className="min-w-0 flex-1 bg-transparent text-xs text-[#F3F0E8] focus:outline-none"
                  />
                </div>
              ))}
            </div>

            <input
              type="text"
              value={q.explanation ?? ""}
              onChange={(e) => {
                const next = [...questions];
                next[qIdx] = { ...q, explanation: e.target.value };
                onChange({ ...cfg, questions: next });
              }}
              placeholder="Optional explanation shown after answering..."
              className="w-full rounded-xl border border-[#F3F0E8]/10 bg-[#181F1A]/60 px-3 py-1.5 text-[11px] text-[#A6B0A8] focus:text-[#F3F0E8] focus:outline-none"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

// --- 2. Sort & Match Editor ---
function SortMatchEditor({
  cfg,
  onChange,
}: {
  cfg: SortMatchConfig;
  onChange: (next: SortMatchConfig) => void;
}) {
  const categories = cfg.categories ?? [];
  const items = cfg.items ?? [];

  const addCategory = () => {
    const id = `cat_${Date.now().toString(36)}`;
    const color = SORT_COLORS[categories.length % SORT_COLORS.length];
    onChange({
      ...cfg,
      categories: [
        ...categories,
        { id, label: `Category ${categories.length + 1}`, color },
      ],
    });
  };

  const addItem = () => {
    const fallbackCat = categories[0]?.id ?? "";
    onChange({
      ...cfg,
      items: [
        ...items,
        {
          id: `item_${Date.now().toString(36)}`,
          label: `Card ${items.length + 1}`,
          target_category_id: fallbackCat,
        },
      ],
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-base font-semibold text-[#F3F0E8]">
          Sort &amp; Match (PixiJS Drag &amp; Drop)
        </h2>
        <p className="text-xs text-[#A6B0A8]">
          Define drop-zone buckets and the cards learners sort into them.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-[#A6B0A8]">
            Instructions
          </label>
          <input
            type="text"
            value={cfg.instructions ?? ""}
            onChange={(e) => onChange({ ...cfg, instructions: e.target.value })}
            className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 px-3 py-1.5 text-xs text-[#F3F0E8]"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#A6B0A8]">
            Points per Card
          </label>
          <input
            type="number"
            min={1}
            max={100}
            value={cfg.points_per_item}
            onChange={(e) =>
              onChange({ ...cfg, points_per_item: Number(e.target.value) || 10 })
            }
            className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 px-3 py-1.5 text-xs text-[#F3F0E8]"
          />
        </div>
      </div>

      {/* Categories */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#D6C29F]">
            Categories ({categories.length})
          </h3>
          <button
            type="button"
            disabled={categories.length >= 6}
            onClick={addCategory}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#8FAF94]/40 bg-[#8FAF94]/14 px-2.5 py-1 text-[11px] font-semibold text-[#8FAF94] disabled:opacity-40"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Add Category
          </button>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {categories.map((cat, idx) => (
            <div
              key={cat.id}
              className="flex items-center gap-2 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/65 p-2.5"
            >
              <input
                type="color"
                value={cat.color}
                onChange={(e) => {
                  const next = [...categories];
                  next[idx] = { ...cat, color: e.target.value };
                  onChange({ ...cfg, categories: next });
                }}
                aria-label={`Color for ${cat.label}`}
                className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent"
              />
              <input
                type="text"
                value={cat.label}
                onChange={(e) => {
                  const next = [...categories];
                  next[idx] = { ...cat, label: e.target.value };
                  onChange({ ...cfg, categories: next });
                }}
                className="min-w-0 flex-1 bg-transparent text-xs text-[#F3F0E8] focus:outline-none"
              />
              {categories.length > 2 && (
                <button
                  type="button"
                  aria-label="Remove category"
                  onClick={() => {
                    const remaining = categories.filter((_, i) => i !== idx);
                    const fallback = remaining[0]?.id ?? "";
                    onChange({
                      ...cfg,
                      categories: remaining,
                      items: items.map((it) =>
                        it.target_category_id === cat.id
                          ? { ...it, target_category_id: fallback }
                          : it,
                      ),
                    });
                  }}
                  className="text-[#A6B0A8] hover:text-[#F4C2C2]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Items */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#D6C29F]">
            Sortable Cards ({items.length})
          </h3>
          <button
            type="button"
            onClick={addItem}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#8FAF94] px-2.5 py-1 text-[11px] font-semibold text-[#101411]"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Add Card
          </button>
        </div>
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/60 p-2.5"
            >
              <input
                type="text"
                value={item.label}
                onChange={(e) => {
                  const next = [...items];
                  next[idx] = { ...item, label: e.target.value };
                  onChange({ ...cfg, items: next });
                }}
                className="min-w-[160px] flex-1 rounded-lg border border-[#F3F0E8]/10 bg-[#181F1A] px-2.5 py-1.5 text-xs text-[#F3F0E8]"
              />
              <select
                value={item.target_category_id ?? ""}
                onChange={(e) => {
                  const next = [...items];
                  next[idx] = { ...item, target_category_id: e.target.value };
                  onChange({ ...cfg, items: next });
                }}
                className="rounded-lg border border-[#F3F0E8]/12 bg-[#181F1A] px-2.5 py-1.5 text-xs text-[#F3F0E8]"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    → {cat.label}
                  </option>
                ))}
              </select>
              {items.length > 2 && (
                <button
                  type="button"
                  aria-label="Remove item"
                  onClick={() =>
                    onChange({
                      ...cfg,
                      items: items.filter((_, i) => i !== idx),
                    })
                  }
                  className="text-[#A6B0A8] hover:text-[#F4C2C2]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// --- 3. Fill-in-the-Blank Editor ---
function FillBlankEditor({
  cfg,
  onChange,
}: {
  cfg: FillBlankConfig;
  onChange: (next: FillBlankConfig) => void;
}) {
  const blanks = cfg.blanks ?? [];

  const insertNewBlank = () => {
    const nextNum = blanks.length + 1;
    const id = `b${nextNum}`;
    const uniqueId = blanks.some((b) => b.id === id)
      ? `b${Date.now().toString(36)}`
      : id;
    const newBlank: FillBlankSlot = {
      id: uniqueId,
      accepted_answers: ["answer"],
      case_sensitive: false,
      hint: "",
      explanation: "",
    };
    onChange({
      ...cfg,
      passage: `${cfg.passage.trim()} {{${uniqueId}}}`,
      blanks: [...blanks, newBlank],
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F3F0E8]">
            Fill-in-the-Blank Cloze Passage
          </h2>
          <p className="text-xs text-[#A6B0A8]">
            Reference each blank inside the passage using{" "}
            <code className="text-[#D6C29F]">{"{{b1}}"}</code> syntax.
          </p>
        </div>
        <button
          type="button"
          onClick={insertNewBlank}
          className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#8FAF94] px-3 py-1.5 text-xs font-semibold text-[#101411]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Insert Blank
        </button>
      </div>

      <div>
        <label className="mb-1 block text-[11px] font-medium text-[#A6B0A8]">
          Passage Text
        </label>
        <textarea
          rows={4}
          value={cfg.passage}
          onChange={(e) => onChange({ ...cfg, passage: e.target.value })}
          className="w-full rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/75 px-3 py-2.5 font-mono text-xs leading-relaxed text-[#F3F0E8]"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/55 px-3 py-2 text-xs text-[#F3F0E8]">
          <span>Show Word Bank Chips</span>
          <input
            type="checkbox"
            checked={cfg.use_word_bank}
            onChange={(e) =>
              onChange({ ...cfg, use_word_bank: e.target.checked })
            }
            className="h-4 w-4 accent-[#8FAF94]"
          />
        </label>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#A6B0A8]">
            Word Bank Distractors (comma-separated)
          </label>
          <input
            type="text"
            value={(cfg.word_bank_distractors ?? []).join(", ")}
            onChange={(e) =>
              onChange({
                ...cfg,
                word_bank_distractors: e.target.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
            placeholder="mitochondria, nitrogen"
            className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 px-3 py-1.5 text-xs text-[#F3F0E8]"
          />
        </div>
      </div>

      <div className="space-y-2.5">
        {blanks.map((blank, idx) => (
          <div
            key={blank.id}
            className="space-y-2 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/60 p-3"
          >
            <div className="flex items-center justify-between">
              <span className="rounded-md bg-[#D6C29F]/15 px-2 py-0.5 font-mono text-xs font-semibold text-[#D6C29F]">
                {`{{${blank.id}}}`}
              </span>
              {blanks.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove blank ${blank.id}`}
                  onClick={() =>
                    onChange({
                      ...cfg,
                      blanks: blanks.filter((_, i) => i !== idx),
                    })
                  }
                  className="text-[#A6B0A8] hover:text-[#F4C2C2]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-0.5 block text-[10px] text-[#A6B0A8]">
                  Accepted Answers (comma-separated)
                </label>
                <input
                  type="text"
                  value={(blank.accepted_answers ?? []).join(", ")}
                  onChange={(e) => {
                    const next = [...blanks];
                    next[idx] = {
                      ...blank,
                      accepted_answers: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    };
                    onChange({ ...cfg, blanks: next });
                  }}
                  className="w-full rounded-lg border border-[#F3F0E8]/12 bg-[#181F1A] px-2.5 py-1.5 text-xs text-[#F3F0E8]"
                />
              </div>
              <div>
                <label className="mb-0.5 block text-[10px] text-[#A6B0A8]">
                  Hint (optional)
                </label>
                <input
                  type="text"
                  value={blank.hint ?? ""}
                  onChange={(e) => {
                    const next = [...blanks];
                    next[idx] = { ...blank, hint: e.target.value };
                    onChange({ ...cfg, blanks: next });
                  }}
                  className="w-full rounded-lg border border-[#F3F0E8]/12 bg-[#181F1A] px-2.5 py-1.5 text-xs text-[#F3F0E8]"
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// --- 4. Memory Match Editor ---
function MemoryMatchEditor({
  cfg,
  onChange,
}: {
  cfg: MemoryMatchConfig;
  onChange: (next: MemoryMatchConfig) => void;
}) {
  const pairs = cfg.pairs ?? [];

  const addPair = () => {
    onChange({
      ...cfg,
      pairs: [
        ...pairs,
        {
          id: `p_${Date.now().toString(36)}`,
          card_a: `Term ${pairs.length + 1}`,
          card_b: `Match ${pairs.length + 1}`,
          hint: "",
        },
      ],
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F3F0E8]">
            Memory Match Pairs (PixiJS Card Flip)
          </h2>
          <p className="text-xs text-[#A6B0A8]">
            Build 2–12 matching pairs. Cards are automatically shuffled with opaque IDs for learners.
          </p>
        </div>
        <button
          type="button"
          disabled={pairs.length >= 12}
          onClick={addPair}
          className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#8FAF94] px-3 py-1.5 text-xs font-semibold text-[#101411] disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add Pair
        </button>
      </div>

      <div className="space-y-2.5">
        {pairs.map((pair, idx) => (
          <div
            key={pair.id}
            className="grid grid-cols-1 gap-2 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/60 p-3 sm:grid-cols-[1fr_1fr_auto]"
          >
            <input
              type="text"
              value={pair.card_a}
              onChange={(e) => {
                const next = [...pairs];
                next[idx] = { ...pair, card_a: e.target.value };
                onChange({ ...cfg, pairs: next });
              }}
              placeholder="Card A (e.g. Formula / Word)"
              className="rounded-lg border border-[#F3F0E8]/12 bg-[#181F1A] px-2.5 py-1.5 text-xs text-[#F3F0E8]"
            />
            <input
              type="text"
              value={pair.card_b}
              onChange={(e) => {
                const next = [...pairs];
                next[idx] = { ...pair, card_b: e.target.value };
                onChange({ ...cfg, pairs: next });
              }}
              placeholder="Card B (Matching Definition / Value)"
              className="rounded-lg border border-[#F3F0E8]/12 bg-[#181F1A] px-2.5 py-1.5 text-xs text-[#F3F0E8]"
            />
            <button
              type="button"
              disabled={pairs.length <= 2}
              aria-label="Remove pair"
              onClick={() =>
                onChange({
                  ...cfg,
                  pairs: pairs.filter((_, i) => i !== idx),
                })
              }
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/10 text-[#A6B0A8] hover:text-[#F4C2C2] disabled:opacity-35"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// --- 5. Diagram Labeling Editor (Interactive Click-to-Place Hotspot Pins) ---
function DiagramLabelEditor({
  cfg,
  bgUrl,
  activePinId,
  onSelectPin,
  onOpenResourcePicker,
  onChange,
}: {
  cfg: DiagramLabelConfig;
  bgUrl: string | null;
  activePinId: string | null;
  onSelectPin: (pinId: string | null) => void;
  onOpenResourcePicker: () => void;
  onChange: (next: DiagramLabelConfig) => void;
}) {
  const pins = cfg.pins ?? [];

  const handleDiagramClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    const clampedX = Math.max(4, Math.min(96, x));
    const clampedY = Math.max(6, Math.min(94, y));

    if (activePinId) {
      onChange({
        ...cfg,
        pins: pins.map((p) =>
          p.id === activePinId
            ? { ...p, x_percent: clampedX, y_percent: clampedY }
            : p,
        ),
      });
      onSelectPin(null);
      return;
    }

    if (pins.length >= 16) {
      toast.error("Maximum 16 hotspot pins per diagram.");
      return;
    }

    const newPin: DiagramLabelPin = {
      id: `pin_${Date.now().toString(36)}`,
      x_percent: clampedX,
      y_percent: clampedY,
      correct_label: `Label ${pins.length + 1}`,
      hint: "",
    };
    onChange({ ...cfg, pins: [...pins, newPin] });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F3F0E8]">
            Diagram Labeling Hotspot Editor
          </h2>
          <p className="text-xs text-[#A6B0A8]">
            {activePinId
              ? "Click anywhere on the diagram to move the selected pin."
              : "Click anywhere on the diagram to drop a new numbered hotspot pin."}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenResourcePicker}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#8FAF94]/45 bg-[#8FAF94]/14 px-3 py-1.5 text-xs font-semibold text-[#8FAF94] hover:bg-[#8FAF94]/22"
        >
          <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Pick Custom Image (B2)
        </button>
      </div>

      {/* Preset Selector */}
      <div className="flex flex-wrap gap-1.5">
        {DIAGRAM_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              if (preset.id === "custom_image") {
                onOpenResourcePicker();
                return;
              }
              onChange({
                ...cfg,
                diagram_preset: preset.id,
                background_resource_id: undefined,
              });
            }}
            className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              cfg.diagram_preset === preset.id
                ? "border-[#8FAF94]/60 bg-[#8FAF94]/18 text-[#F3F0E8]"
                : "border-[#F3F0E8]/12 bg-[#101411]/65 text-[#A6B0A8] hover:text-[#F3F0E8]"
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Interactive Click-to-Place Canvas */}
      <div
        onClick={handleDiagramClick}
        className="relative aspect-[16/9] w-full cursor-crosshair overflow-hidden rounded-2xl border border-[#F3F0E8]/16 bg-[#101411]"
      >
        {cfg.diagram_preset === "custom_image" && bgUrl ? (
          <img
            src={bgUrl}
            alt="Custom activity diagram"
            className="h-full w-full object-contain"
          />
        ) : (
          <DiagramPresetBackdrop preset={cfg.diagram_preset} />
        )}

        {pins.map((pin, idx) => {
          const isSelected = activePinId === pin.id;
          return (
            <button
              key={pin.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectPin(isSelected ? null : pin.id);
              }}
              style={{
                left: `${pin.x_percent}%`,
                top: `${pin.y_percent}%`,
              }}
              title={`${idx + 1}. ${pin.correct_label ?? ""} (click to reposition)`}
              className={`absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-2 text-xs font-bold transition-transform ${
                isSelected
                  ? "scale-115 border-[#D6C29F] bg-[#D6C29F] text-[#101411]"
                  : "border-[#101411] bg-[#8FAF94] text-[#101411]"
              }`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>

      {/* Pins Table */}
      <div className="space-y-2">
        {pins.map((pin, idx) => (
          <div
            key={pin.id}
            className={`flex flex-wrap items-center gap-2 rounded-xl border p-2.5 ${
              activePinId === pin.id
                ? "border-[#D6C29F]/60 bg-[#D6C29F]/10"
                : "border-[#F3F0E8]/10 bg-[#101411]/60"
            }`}
          >
            <button
              type="button"
              onClick={() =>
                onSelectPin(activePinId === pin.id ? null : pin.id)
              }
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#F3F0E8]/12 bg-[#181F1A] px-2 text-[11px] font-semibold text-[#D6C29F]"
            >
              <MapPin className="h-3 w-3" aria-hidden="true" />#{idx + 1} (
              {Math.round(pin.x_percent)}%, {Math.round(pin.y_percent)}%)
            </button>
            <input
              type="text"
              value={pin.correct_label ?? ""}
              onChange={(e) => {
                const next = [...pins];
                next[idx] = { ...pin, correct_label: e.target.value };
                onChange({ ...cfg, pins: next });
              }}
              placeholder="Correct Label"
              className="min-w-[140px] flex-1 rounded-lg border border-[#F3F0E8]/12 bg-[#181F1A] px-2.5 py-1.5 text-xs text-[#F3F0E8]"
            />
            <input
              type="text"
              value={pin.hint ?? ""}
              onChange={(e) => {
                const next = [...pins];
                next[idx] = { ...pin, hint: e.target.value };
                onChange({ ...cfg, pins: next });
              }}
              placeholder="Optional hint..."
              className="min-w-[140px] flex-1 rounded-lg border border-[#F3F0E8]/10 bg-[#181F1A] px-2.5 py-1.5 text-xs text-[#A6B0A8]"
            />
            {pins.length > 2 && (
              <button
                type="button"
                aria-label="Remove pin"
                onClick={() =>
                  onChange({
                    ...cfg,
                    pins: pins.filter((_, i) => i !== idx),
                  })
                }
                className="text-[#A6B0A8] hover:text-[#F4C2C2]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>

      <div>
        <label className="mb-1 block text-[11px] font-medium text-[#A6B0A8]">
          Distractor Labels (comma-separated)
        </label>
        <input
          type="text"
          value={(cfg.distractor_labels ?? []).join(", ")}
          onChange={(e) =>
            onChange({
              ...cfg,
              distractor_labels: e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
          placeholder="Flagellum, Ribosome"
          className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 px-3 py-1.5 text-xs text-[#F3F0E8]"
        />
      </div>
    </div>
  );
}
