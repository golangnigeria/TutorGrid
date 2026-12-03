import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import katex from "katex";
import {
  Activity as ActivityIcon,
  AlertTriangle,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Play,
  Presentation,
  SlidersHorizontal,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { ActivityRuntimeHost } from "@/activity-runtime/ActivityRuntimeHost";
import type { ActivityRuntimeSubmission } from "@/activity-runtime/contracts";
import {
  ACTIVITY_TYPE_META,
  getActivity,
  getActivityRun,
  listHostActivityRuns,
  submitActivityResponse,
  type ActivityConfig,
  type ActivityRunDetail,
} from "@/lib/activities";
import type { ResourceRefInfo } from "@/lib/lessons";
import { getResourceDownloadURL } from "@/lib/resources";
import {
  createUuid,
  isLightCanvasTheme,
  WHITEBOARD_SURFACE_THEMES,
  type ActivityObjectPayload,
  type EnglishTilesPayload,
  type ResourceObjectPayload,
  type WhiteboardMathEquationPayload,
  type WhiteboardObject,
  type WhiteboardTheme,
} from "@/whiteboard/core/schema";
import { resolveFontFamilyCss } from "@/whiteboard/konva/geometryUtils";
import { POS_BADGE_STYLES, speakEducationalText } from "./englishAnalyzer";

interface DomOverlayEducationalNodesProps {
  boardId?: string;
  canvasTheme?: WhiteboardTheme;
  objects: readonly WhiteboardObject[];
  editingObjectId: string | null;
  readOnly: boolean;
  resourceAvailability?: Record<string, ResourceRefInfo>;
  onUpdateObjectPayload: (
    obj: WhiteboardObject,
    nextPayload: Record<string, unknown>,
  ) => void;
  onOpenActivityMonitor?: (obj: WhiteboardObject) => void;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "Attachment";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const MathEquationOverlayCard = memo(function MathEquationOverlayCard({
  obj,
  canvasTheme = "dark_slate",
}: {
  obj: WhiteboardObject<WhiteboardMathEquationPayload>;
  canvasTheme?: WhiteboardTheme;
}) {
  const p = obj.payload;
  const isLightCanvas = isLightCanvasTheme(canvasTheme);
  const surfacePalette = WHITEBOARD_SURFACE_THEMES[canvasTheme];
  const html = useMemo(() => {
    try {
      return katex.renderToString(p.latex || "y = mx + b", {
        displayMode: p.display_mode !== "inline",
        throwOnError: false,
        strict: "ignore",
        trust: false, // Mandatory ADR 0008 / OD-06 XSS hardening
      });
    } catch {
      return "";
    }
  }, [p.latex, p.display_mode]);

  return (
    <div
      style={{
        left: obj.x,
        top: obj.y,
        width: obj.width,
        height: obj.height,
        transform: obj.rotation ? `rotate(${obj.rotation}deg)` : undefined,
        transformOrigin: "0 0",
        opacity: obj.opacity,
        color: p.color || surfacePalette.defaultInk,
        backgroundColor:
          p.background_color && p.background_color !== "transparent"
            ? p.background_color
            : undefined,
        fontSize: `${Math.max(14, Math.min(48, (p.font_size || 28) * 0.78))}px`,
        fontWeight:
          p.font_weight === "bold"
            ? 700
            : p.font_weight === "semibold"
              ? 600
              : 400,
        fontStyle: p.font_style === "italic" ? "italic" : "normal",
      }}
      className="pointer-events-none absolute flex flex-col items-center justify-center overflow-hidden rounded-[14px] px-4 py-2"
    >
      <div
        className="max-w-full overflow-hidden text-center"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {p.caption && (
        <span
          style={{ color: isLightCanvas ? "#48574D" : "#98A79D" }}
          className="mt-1 truncate text-[11px] font-medium"
        >
          {p.caption}
        </span>
      )}
    </div>
  );
});

const EnglishTilesOverlayCard = memo(function EnglishTilesOverlayCard({
  obj,
  canvasTheme = "dark_slate",
  readOnly,
  onUpdatePayload,
}: {
  obj: WhiteboardObject<EnglishTilesPayload>;
  canvasTheme?: WhiteboardTheme;
  readOnly: boolean;
  onUpdatePayload: (next: Record<string, unknown>) => void;
}) {
  const p = obj.payload;
  const isLightCanvas = isLightCanvasTheme(canvasTheme);
  const inkColor = WHITEBOARD_SURFACE_THEMES[canvasTheme].defaultInk;
  const mutedInk = isLightCanvas ? "#48574D" : "#98A79D";
  const showGrammar = p.mode === "grammar" || p.mode === "both";
  const showSyllables = p.mode === "syllables" || p.mode === "both";
  const fontFamily = resolveFontFamilyCss(p.font_family);
  const fontWeight =
    p.font_weight === "bold"
      ? 700
      : p.font_weight === "normal"
        ? 400
        : 600;
  const fontStyle = p.font_style === "italic" ? "italic" : "normal";

  return (
    <div
      style={{
        left: obj.x,
        top: obj.y,
        width: obj.width,
        height: obj.height,
        transform: obj.rotation ? `rotate(${obj.rotation}deg)` : undefined,
        transformOrigin: "0 0",
        opacity: obj.opacity,
        fontFamily,
      }}
      className="pointer-events-none absolute flex flex-col justify-between overflow-hidden rounded-[14px] p-3"
    >
      {/* Top Bar: Mode label + Web Speech Read-Aloud */}
      <div className="flex items-center justify-between gap-2">
        <span
          style={{ color: mutedInk }}
          className="text-[10px] font-semibold uppercase tracking-wider"
        >
          {p.mode === "grammar"
            ? "Parts of Speech"
            : p.mode === "syllables"
              ? "Syllable Breakdown"
              : "Grammar & Syllables"}
        </span>
        <button
          type="button"
          title="Read sentence aloud (Web Speech)"
          onClick={(e) => {
            e.stopPropagation();
            speakEducationalText(p.sentence, p.speech_rate || 0.95);
          }}
          style={{
            color: inkColor,
            backgroundColor: isLightCanvas
              ? "rgba(23, 96, 62, 0.12)"
              : "rgba(47, 163, 107, 0.22)",
            borderColor: isLightCanvas
              ? "rgba(23, 96, 62, 0.35)"
              : "rgba(47, 163, 107, 0.45)",
          }}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-85"
        >
          <Volume2 className="h-3 w-3" />
          Listen
        </button>
      </div>

      {/* Manipulative Word Tiles */}
      <div className="mt-1.5 flex flex-1 flex-wrap content-start gap-1.5 overflow-hidden">
        {(p.tiles ?? []).map((tile) => {
          const style = POS_BADGE_STYLES[tile.pos] ?? POS_BADGE_STYLES.Other;
          return (
            <button
              key={tile.id}
              type="button"
              title={`${tile.pos} · Click to hear word${!readOnly ? " & toggle highlight" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                speakEducationalText(tile.text, p.speech_rate || 0.95);
                if (readOnly || obj.locked) return;
                onUpdatePayload({
                  ...p,
                  tiles: p.tiles.map((t) =>
                    t.id === tile.id ? { ...t, highlighted: !t.highlighted } : t,
                  ),
                });
              }}
              style={{
                backgroundColor: p.show_pos_colors
                  ? style.bg
                  : isLightCanvas
                    ? "rgba(255, 255, 255, 0.88)"
                    : "rgba(243, 240, 232, 0.08)",
                borderColor: tile.highlighted
                  ? "#9A6318"
                  : p.show_pos_colors
                    ? style.border
                    : isLightCanvas
                      ? "rgba(16, 25, 19, 0.16)"
                      : "rgba(243, 240, 232, 0.18)",
              }}
              className={`pointer-events-auto flex cursor-pointer flex-col items-center rounded-xl border px-2.5 py-1 text-left transition-transform hover:scale-[1.03] ${
                tile.highlighted ? "ring-2 ring-ochre" : ""
              }`}
            >
              <span
                style={{ fontWeight, fontStyle, color: inkColor }}
                className="text-sm"
              >
                {showSyllables && tile.syllables.length > 1
                  ? tile.syllables.join(" · ")
                  : tile.text}
              </span>
              {showGrammar && (
                <span
                  style={{ color: p.show_pos_colors ? style.text : mutedInk }}
                  className="text-[9px] font-bold uppercase tracking-wider"
                >
                  {style.short}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
});

/**
 * Read-only reference attachment card honoring Rule 6 (uploaded PDF/PPTX remain attached reference materials)
 * and ADR 0003 (Unscanned · Downloads Only + graceful unavailable handling when deleted).
 */
const ResourceObjectOverlayCard = memo(function ResourceObjectOverlayCard({
  obj,
  availability,
}: {
  obj: WhiteboardObject<ResourceObjectPayload>;
  availability?: ResourceRefInfo;
}) {
  const p = obj.payload;
  const [downloading, setDownloading] = useState(false);

  const isUnavailable = availability ? !availability.available : false;
  const resolvedFilename = availability?.filename || p.filename || "Reference File";
  const resolvedContentType = availability?.content_type || p.content_type || "";
  const resolvedSize = availability?.size_bytes || p.size_bytes;
  const scanLabel =
    availability?.malware_scan_status === "clean"
      ? "Verified"
      : "Unscanned · Downloads Only";

  const isPdf = resolvedContentType.toLowerCase().includes("pdf");
  const isSlide =
    resolvedContentType.toLowerCase().includes("presentation") ||
    resolvedContentType.toLowerCase().includes("powerpoint");
  const isImage = resolvedContentType.toLowerCase().startsWith("image/");

  const Icon = isUnavailable
    ? AlertTriangle
    : isPdf
      ? FileText
      : isSlide
        ? Presentation
        : isImage
          ? ImageIcon
          : Paperclip;

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isUnavailable || !p.resource_id || downloading) return;
    setDownloading(true);
    try {
      const res = await getResourceDownloadURL(p.resource_id);
      window.open(res.download_url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Unable to open reference attachment.",
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      style={{
        left: obj.x,
        top: obj.y,
        width: obj.width,
        height: obj.height,
        transform: obj.rotation ? `rotate(${obj.rotation}deg)` : undefined,
        transformOrigin: "0 0",
        opacity: obj.opacity,
      }}
      className="pointer-events-none absolute flex items-center justify-between gap-3 overflow-hidden rounded-[14px] pl-4 pr-3 py-2.5"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div
          style={
            isUnavailable
              ? undefined
              : {
                  borderColor: `${p.accent_color || "#D6C29F"}55`,
                  backgroundColor: `${p.accent_color || "#D6C29F"}1F`,
                }
          }
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
            isUnavailable
              ? "border-destructive/45 bg-destructive/15 text-destructive"
              : "text-ochre"
          }`}
        >
          <Icon className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-semibold text-foreground">
              {resolvedFilename}
            </span>
            {isUnavailable && (
              <span className="shrink-0 rounded-full border border-destructive/45 bg-destructive/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-destructive">
                Resource Unavailable
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
            {formatFileSize(resolvedSize)} · {scanLabel}
            {p.presentation_cue ? ` · ${p.presentation_cue}` : ""}
          </p>
          {p.caption && (
            <p className="mt-0.5 truncate text-[11px] text-foreground/80">
              {p.caption}
            </p>
          )}
        </div>
      </div>

      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => void handleDownload(e)}
        disabled={downloading || isUnavailable}
        title={
          isUnavailable
            ? "This reference resource is no longer available"
            : "Download reference attachment (ADR 0003)"
        }
        className="pointer-events-auto inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-ochre/40 bg-ochre/15 px-3 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-ochre/28 disabled:cursor-not-allowed disabled:border-border disabled:bg-muted/60 disabled:text-muted-foreground disabled:opacity-60"
      >
        {downloading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-ochre" />
        ) : (
          <Download className="h-3.5 w-3.5 text-ochre" />
        )}
        {isUnavailable ? "Unavailable" : "Open"}
      </button>
    </div>
  );
});

/**
 * Embedded Activity Object overlay card rendering sandboxed declarative `ActivityRuntimeHost`
 * (React/KaTeX Quick Quiz or PixiJS v8 Sort & Match) while keeping the top strip draggable on Konva.
 */
const ActivityObjectOverlayCard = memo(function ActivityObjectOverlayCard({
  boardId,
  obj,
  readOnly,
  onOpenMonitor,
}: {
  boardId?: string;
  obj: WhiteboardObject<ActivityObjectPayload>;
  readOnly: boolean;
  onOpenMonitor?: (obj: WhiteboardObject) => void;
}) {
  const p = obj.payload;
  const [runDetail, setRunDetail] = useState<ActivityRunDetail | null>(null);
  const [fallbackConfig, setFallbackConfig] = useState<ActivityConfig | null>(
    (p.config_snapshot as ActivityConfig | undefined) ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [syncNonce, setSyncNonce] = useState(0);

  const loadRunOrPreview = useCallback(async () => {
    setLoading(true);
    try {
      let targetRunId = p.active_run_id ?? null;
      if (!targetRunId && boardId) {
        const listed = await listHostActivityRuns({
          host_type: "whiteboard",
          host_id: boardId,
          host_object_id: obj.id,
        });
        const latest = (listed.runs ?? []).find((r) => r.state !== "ended") ?? listed.runs?.[0];
        if (latest) targetRunId = latest.id;
      }

      if (targetRunId) {
        const detail = await getActivityRun(targetRunId);
        setRunDetail(detail);
        setFallbackConfig(detail.run.config_snapshot);
        return;
      }

      setRunDetail(null);
      if (p.activity_id) {
        const detail = await getActivity(p.activity_id);
        setFallbackConfig(detail.activity.config);
      }
    } catch {
      // Keep fallback config snapshot if present
    } finally {
      setLoading(false);
    }
  }, [boardId, obj.id, p.active_run_id, p.activity_id]);

  useEffect(() => {
    void loadRunOrPreview();
  }, [loadRunOrPreview, syncNonce]);

  useEffect(() => {
    const runState = runDetail?.run.state;
    if (!p.active_run_id || (runState !== "active" && runState !== "paused")) {
      return;
    }
    const timer = window.setInterval(() => {
      setSyncNonce((n) => n + 1);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [p.active_run_id, runDetail?.run.state]);

  const handleSubmit = async (submission: ActivityRuntimeSubmission) => {
    if (!runDetail || submitting) return;
    setSubmitting(true);
    try {
      const result = await submitActivityResponse(runDetail.run.id, {
        idempotency_key: createUuid(),
        duration_ms: submission.durationMs,
        response: {
          answers: submission.answers,
          placements: submission.placements,
          matched_pairs: submission.matchedPairs,
          moves: submission.moves,
          labels: submission.labels,
        },
      });
      setRunDetail((prev) =>
        prev
          ? {
              ...prev,
              my_responses: [result.response, ...(prev.my_responses ?? [])],
              response_count: prev.response_count + (result.deduplicated ? 0 : 1),
            }
          : prev,
      );
      toast.success(
        `Submitted! Score: ${result.response.score}/${result.response.max_score}`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to submit activity response.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const w = Math.max(300, obj.width);
  const h = Math.max(220, obj.height);
  const resolvedConfig = runDetail?.run.config_snapshot ?? fallbackConfig;

  return (
    <div
      style={{
        left: obj.x,
        top: obj.y,
        width: w,
        height: h,
        transform: obj.rotation ? `rotate(${obj.rotation}deg)` : undefined,
        transformOrigin: "0 0",
        opacity: obj.opacity,
      }}
      className="pointer-events-none absolute flex flex-col overflow-hidden rounded-[16px]"
    >
      {/* Top Bar: stays pointer-events-none so dragging header grabs Konva node; action button opts in */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 px-3">
        <div className="flex min-w-0 items-center gap-2 pl-1">
          <ActivityIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate font-display text-xs font-semibold text-foreground">
            {p.title || "Embedded Activity"}
          </span>
          <span className="shrink-0 rounded-full border border-border bg-muted/60 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-muted-foreground">
            {ACTIVITY_TYPE_META[p.activity_type]?.shortLabel ?? p.activity_type}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {runDetail && (
            <Link
              to={`/activities/runs/${runDetail.run.id}`}
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              title="Open Full-Screen Live Game Arena"
              className="pointer-events-auto inline-flex shrink-0 items-center gap-1 rounded-full border border-ochre/45 bg-ochre/16 px-2 py-1 text-[10px] font-semibold text-ochre transition-colors hover:bg-ochre/28"
            >
              <ExternalLink className="h-3 w-3" />
              Arena
            </Link>
          )}

          {onOpenMonitor && !readOnly && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onOpenMonitor(obj);
              }}
              className="pointer-events-auto inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-primary/40 bg-primary/18 px-2.5 py-1 text-[10px] font-medium text-foreground transition-colors hover:bg-primary/30"
            >
              {runDetail ? (
                <SlidersHorizontal className="h-3 w-3 text-primary" />
              ) : (
                <Play className="h-3 w-3 text-primary" />
              )}
              {runDetail ? "Monitor Run" : "Launch Run"}
            </button>
          )}
        </div>
      </div>

      {/* Interactive Runtime Body */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        className="pointer-events-auto min-h-0 flex-1 p-2 pt-1"
      >
        {resolvedConfig ? (
          <ActivityRuntimeHost
            activityType={runDetail?.run.activity_type ?? p.activity_type}
            title={runDetail?.run.title ?? p.title}
            densityMode={runDetail?.run.density_mode ?? "middle"}
            config={resolvedConfig}
            state={runDetail?.run.state ?? "ready"}
            mode={runDetail ? "live" : "preview"}
            canSubmit={Boolean(runDetail?.can_submit)}
            submitting={submitting}
            latestResponse={runDetail?.my_responses?.[0] ?? null}
            onSubmit={(sub) => void handleSubmit(sub)}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-border bg-background p-4 text-center text-xs text-muted-foreground">
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>Loading activity…</span>
              </>
            ) : (
              <span>Select and click Launch Run to configure or start this activity.</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

export const DomOverlayEducationalNodes = memo(
  function DomOverlayEducationalNodes({
    boardId,
    canvasTheme = "dark_slate",
    objects,
    editingObjectId,
    readOnly,
    resourceAvailability,
    onUpdateObjectPayload,
    onOpenActivityMonitor,
  }: DomOverlayEducationalNodesProps) {
    return (
      <>
        {objects.map((obj) => {
          if (obj.id === editingObjectId) return null;
          if (obj.type === "math_equation") {
            return (
              <MathEquationOverlayCard
                key={`dom-${obj.id}`}
                obj={obj as WhiteboardObject<WhiteboardMathEquationPayload>}
                canvasTheme={canvasTheme}
              />
            );
          }
          if (obj.type === "english_tiles") {
            return (
              <EnglishTilesOverlayCard
                key={`dom-${obj.id}`}
                obj={obj as WhiteboardObject<EnglishTilesPayload>}
                canvasTheme={canvasTheme}
                readOnly={readOnly}
                onUpdatePayload={(next) => onUpdateObjectPayload(obj, next)}
              />
            );
          }
          if (obj.type === "resource_object") {
            const rp = obj.payload as ResourceObjectPayload;
            return (
              <ResourceObjectOverlayCard
                key={`dom-${obj.id}`}
                obj={obj as WhiteboardObject<ResourceObjectPayload>}
                availability={resourceAvailability?.[rp.resource_id]}
              />
            );
          }
          if (obj.type === "activity_object") {
            return (
              <ActivityObjectOverlayCard
                key={`dom-${obj.id}`}
                boardId={boardId}
                obj={obj as WhiteboardObject<ActivityObjectPayload>}
                readOnly={readOnly}
                onOpenMonitor={onOpenActivityMonitor}
              />
            );
          }
          return null;
        })}
      </>
    );
  },
);
