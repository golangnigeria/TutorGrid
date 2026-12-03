import { useEffect, useRef, useState } from "react";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Bold,
  Copy,
  GitBranch,
  Group as GroupIcon,
  Italic,
  Layers,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Underline,
  Ungroup,
  Unlock,
} from "lucide-react";
import type {
  AlignmentAxis,
  WhiteboardCommand,
  ZOrderDirection,
} from "@/whiteboard/core/commands";
import { sortByOrderKey } from "@/whiteboard/core/fractionalIndex";
import {
  adaptObjectsForCanvasTheme,
  gridForTemplate,
  WHITEBOARD_COLOR_SWATCHES,
  WHITEBOARD_PAGE_TEMPLATES,
  WHITEBOARD_SURFACE_THEMES,
  type CanvasMode,
  type LineArrowKind,
  type LineArrowPayload,
  type LineRouting,
  type ResourceObjectPayload,
  type ShapeKind,
  type ShapePayload,
  type ActivityObjectPayload,
  type StrokePayload,
  type TextAlign,
  type TextFontFamily,
  type TextPayload,
  type WhiteboardGrid,
  type WhiteboardObject,
  type WhiteboardPage,
  type WhiteboardStyleMode,
  type WhiteboardTemplate,
  type WhiteboardTheme,
} from "@/whiteboard/core/schema";
import {
  applyUniformStyleToObjects,
  deriveSelectionStyle,
  type UniformStylePatch,
} from "@/whiteboard/core/styleSync";
import type {
  KonvaToolSettings,
  StrokeDashPreset,
} from "@/whiteboard/konva/KonvaBoardCanvas";
import { createSnapBoundConnector } from "@/whiteboard/education/factories";
import { EducationalObjectInspector } from "./EducationalObjectInspector";

interface WhiteboardInspectorProps {
  page: WhiteboardPage;
  readOnly: boolean;
  selectedIds: string[];
  toolSettings: KonvaToolSettings;
  onChangeToolSettings: (patch: Partial<KonvaToolSettings>) => void;
  onSelectIds: (ids: string[]) => void;
  onCommitCommand: (cmd: WhiteboardCommand) => void;
  onDuplicateSelected: () => void;
  onConfigureActivity?: (obj: WhiteboardObject<ActivityObjectPayload>) => void;
  onMonitorActivityRun?: (obj: WhiteboardObject<ActivityObjectPayload>) => void;
}

const SHAPE_OPTIONS: { id: ShapeKind; label: string }[] = [
  { id: "rectangle", label: "Rect" },
  { id: "rounded_rect", label: "Card" },
  { id: "ellipse", label: "Oval" },
  { id: "triangle", label: "Triangle" },
  { id: "diamond", label: "Diamond" },
  { id: "star", label: "Star" },
  { id: "speech_bubble", label: "Bubble" },
];

const LINE_OPTIONS: { id: LineArrowKind; label: string }[] = [
  { id: "line", label: "Line" },
  { id: "arrow", label: "Arrow" },
  { id: "double_arrow", label: "Double" },
];

const ROUTING_OPTIONS: { id: LineRouting; label: string }[] = [
  { id: "straight", label: "Straight" },
  { id: "curved", label: "Curved" },
  { id: "elbow", label: "Elbow" },
];

const DASH_OPTIONS: { id: StrokeDashPreset; label: string }[] = [
  { id: "solid", label: "Solid" },
  { id: "dashed", label: "Dashed" },
  { id: "dotted", label: "Dotted" },
];

const GRID_OPTIONS: { id: WhiteboardGrid; label: string }[] = [
  { id: "none", label: "None" },
  { id: "dot", label: "Dots" },
  { id: "square", label: "Grid" },
  { id: "ruled", label: "Ruled" },
  { id: "coordinate", label: "Axes" },
];

function objectDisplayName(obj: WhiteboardObject, idx: number): string {
  switch (obj.type) {
    case "stroke":
      return (obj.payload as StrokePayload).tool === "highlighter"
        ? `Highlight #${idx + 1}`
        : `Ink Stroke #${idx + 1}`;
    case "shape": {
      const sp = obj.payload as ShapePayload;
      return sp.label
        ? `Shape: ${sp.label.slice(0, 18)}`
        : `${sp.shape_kind.replace("_", " ")} #${idx + 1}`;
    }
    case "line_arrow":
      return `${(obj.payload as LineArrowPayload).kind.replace("_", " ")} #${idx + 1}`;
    case "text": {
      const txt = (obj.payload as TextPayload).text?.trim();
      return txt ? `Text: ${txt.slice(0, 20)}` : `Text Box #${idx + 1}`;
    }
    case "math_equation":
      return `KaTeX Equation #${idx + 1}`;
    case "number_line":
      return `Number Line #${idx + 1}`;
    case "coordinate_plane":
      return `Coordinate Plane #${idx + 1}`;
    case "geometry_tool":
      return `Geometry Tool #${idx + 1}`;
    case "diagram_node":
      return `Diagram Node #${idx + 1}`;
    case "chart":
      return `Chart #${idx + 1}`;
    case "english_tiles":
      return `English Tiles #${idx + 1}`;
    case "sticker":
      return `Sticker #${idx + 1}`;
    case "resource_object": {
      const rp = obj.payload as ResourceObjectPayload;
      return rp.filename ? `File: ${rp.filename.slice(0, 18)}` : `Attachment #${idx + 1}`;
    }
    case "activity_object": {
      const ap = obj.payload as ActivityObjectPayload;
      return ap.title ? `Activity: ${ap.title.slice(0, 16)}` : `Activity #${idx + 1}`;
    }
    default:
      return `${obj.type.replace(/_/g, " ")} #${idx + 1}`;
  }
}

export function WhiteboardInspector({
  page,
  readOnly,
  selectedIds,
  toolSettings,
  onChangeToolSettings,
  onSelectIds,
  onCommitCommand,
  onDuplicateSelected,
  onConfigureActivity,
  onMonitorActivityRun,
}: WhiteboardInspectorProps) {
  const [tab, setTab] = useState<"style" | "page">("style");
  const prevSelCountRef = useRef(0);

  // Auto-switch to Style & Object tab when user selects an object from an empty selection
  useEffect(() => {
    if (prevSelCountRef.current === 0 && selectedIds.length > 0) {
      setTab("style");
    }
    prevSelCountRef.current = selectedIds.length;
  }, [selectedIds.length]);

  const selectedObjects = page.objects.filter((o) =>
    selectedIds.includes(o.id),
  );
  const primary = selectedObjects.length === 1 ? selectedObjects[0] : null;
  const anyLocked = selectedObjects.some((o) => o.locked);
  const activeGroupId =
    selectedObjects.length > 0 &&
    selectedObjects[0].group_id &&
    selectedObjects.every((o) => o.group_id === selectedObjects[0].group_id)
      ? selectedObjects[0].group_id
      : null;

  // Single source of truth: derived directly from canonical selectedObjects (falling back to toolSettings only when empty)
  const derived = deriveSelectionStyle(selectedObjects, toolSettings);
  const layersReversed = sortByOrderKey(page.objects).reverse();

  const updatePrimaryPayload = (patch: Record<string, unknown>) => {
    if (!primary || readOnly || primary.locked) return;
    onCommitCommand({
      type: "object.upsert",
      page_id: page.id,
      object: {
        ...primary,
        payload: { ...(primary.payload as Record<string, unknown>), ...patch },
      },
    });
  };

  const applyUnifiedPatch = (patch: UniformStylePatch) => {
    const toolPatch: Partial<KonvaToolSettings> = {};
    if (patch.strokeColor !== undefined) toolPatch.strokeColor = patch.strokeColor;
    if (patch.fillColor !== undefined) toolPatch.fillColor = patch.fillColor;
    if (patch.strokeWidth !== undefined) {
      toolPatch.strokeWidth = patch.strokeWidth;
      toolPatch.penSize = Math.max(2, patch.strokeWidth * 1.4);
    }
    if (patch.strokeDash !== undefined) toolPatch.strokeDash = patch.strokeDash;
    if (patch.lineKind !== undefined) toolPatch.lineKind = patch.lineKind;
    if (patch.lineRouting !== undefined) toolPatch.lineRouting = patch.lineRouting;
    if (patch.styleMode !== undefined) toolPatch.styleMode = patch.styleMode;
    if (patch.fontFamily !== undefined) toolPatch.fontFamily = patch.fontFamily;
    if (patch.fontSize !== undefined) toolPatch.fontSize = patch.fontSize;
    if (patch.fontWeight !== undefined) toolPatch.fontWeight = patch.fontWeight;
    if (patch.fontStyle !== undefined) toolPatch.fontStyle = patch.fontStyle;
    if (patch.textDecoration !== undefined) {
      toolPatch.textDecoration = patch.textDecoration;
    }
    if (patch.textAlign !== undefined) toolPatch.textAlign = patch.textAlign;

    if (Object.keys(toolPatch).length > 0) {
      onChangeToolSettings(toolPatch);
    }
    if (readOnly || selectedObjects.length === 0) return;

    const updated = applyUniformStyleToObjects(selectedObjects, patch);
    if (updated.length > 0) {
      onCommitCommand({
        type: "object.upsert_many",
        page_id: page.id,
        objects: updated,
      });
    }
  };

  const updatePrimaryGeometry = (
    field: "x" | "y" | "width" | "height" | "rotation",
    raw: string,
  ) => {
    if (!primary || readOnly || primary.locked) return;
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    const clamped =
      field === "width" || field === "height" ? Math.max(16, Math.round(val)) : val;
    onCommitCommand({
      type: "object.patch",
      page_id: page.id,
      object_ids: [primary.id],
      patch: { [field]: clamped },
    });
  };

  const handleAlign = (axis: AlignmentAxis) => {
    if (readOnly || selectedIds.length < 2) return;
    onCommitCommand({
      type: "object.align",
      page_id: page.id,
      object_ids: selectedIds,
      axis,
    });
  };

  const handleZOrder = (direction: ZOrderDirection) => {
    if (readOnly || selectedIds.length === 0) return;
    onCommitCommand({
      type: "object.reorder_z",
      page_id: page.id,
      object_ids: selectedIds,
      direction,
    });
  };

  const isBold =
    derived.fontWeight === "bold" || derived.fontWeight === "semibold";
  const isItalic = derived.fontStyle === "italic";
  const isUnderline = derived.textDecoration === "underline";

  return (
    <aside className="flex h-full w-76 shrink-0 flex-col border-l border-border bg-card/94 backdrop-blur-md">
      {/* Tab Header */}
      <div className="flex items-center gap-1 border-b border-border p-2">
        <button
          type="button"
          onClick={() => setTab("style")}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
            tab === "style"
              ? "bg-primary/20 text-foreground border border-primary/35"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Style &amp; Object
        </button>
        <button
          type="button"
          onClick={() => setTab("page")}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
            tab === "page"
              ? "bg-primary/20 text-foreground border border-primary/35"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Page &amp; Layers
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {tab === "style" ? (
          <>
            {/* Live Geometry Inspector (synced live with canvas drag/resize/rotate) */}
            {primary && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  <span>Transform</span>
                  <span className="text-[10px] capitalize text-primary">
                    {primary.type.replace(/_/g, " ")}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      { key: "x", label: "X", val: Math.round(primary.x) },
                      { key: "y", label: "Y", val: Math.round(primary.y) },
                      { key: "width", label: "W", val: Math.round(primary.width) },
                      { key: "height", label: "H", val: Math.round(primary.height) },
                      { key: "rotation", label: "°", val: Math.round(primary.rotation) },
                    ] as const
                  ).map((g) => (
                    <label key={g.key} className="space-y-0.5">
                      <span className="block text-center text-[9px] text-muted-foreground">
                        {g.label}
                      </span>
                      <input
                        type="number"
                        disabled={readOnly || primary.locked}
                        value={g.val}
                        onChange={(e) =>
                          updatePrimaryGeometry(g.key, e.target.value)
                        }
                        className="w-full rounded border border-border bg-background px-1 py-0.5 text-center text-[11px] tabular-nums text-foreground outline-none focus:border-primary"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Style Mode: Clean vs RoughJS Sketch */}
            {derived.supportsSketchMode && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  <span>Visual Style</span>
                  <span className="text-[10px] text-ochre">RoughJS</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(["clean", "sketch"] as WhiteboardStyleMode[]).map((mode) => {
                    const active = derived.styleMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        disabled={readOnly || anyLocked}
                        onClick={() => applyUnifiedPatch({ styleMode: mode })}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "border-primary/50 bg-primary/20 text-foreground"
                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {mode === "clean" ? "Clean Crisp" : "Hand Sketch"}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Stroke / Ink Color Swatches (live-synced to derived.strokeColor) */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {primary?.type === "text" || primary?.type === "math_equation"
                  ? "Text / Ink Color"
                  : "Stroke / Accent Color"}
              </span>
              <div className="grid grid-cols-8 gap-1.5">
                {WHITEBOARD_COLOR_SWATCHES.map((sw) => {
                  const active = derived.strokeColor === sw.hex;
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      title={sw.name}
                      disabled={readOnly || anyLocked}
                      onClick={() => applyUnifiedPatch({ strokeColor: sw.hex })}
                      style={{ backgroundColor: sw.hex }}
                      className={`h-6 w-6 rounded-full border transition-transform ${
                        active
                          ? "scale-110 border-ochre ring-2 ring-primary"
                          : "border-white/25 hover:scale-105"
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Fill Color Swatches (live-synced to derived.fillColor) */}
            {derived.supportsFill && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Fill / Background
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    title="Transparent"
                    disabled={readOnly || anyLocked}
                    onClick={() =>
                      applyUnifiedPatch({ fillColor: "transparent" })
                    }
                    className={`h-6 rounded-md border px-2 text-[10px] font-medium ${
                      derived.fillColor === "transparent"
                        ? "border-primary bg-primary/20 text-foreground"
                        : "border-border bg-background text-muted-foreground"
                    }`}
                  >
                    None
                  </button>
                  {WHITEBOARD_COLOR_SWATCHES.slice(0, 6).map((sw) => (
                    <button
                      key={`fill-${sw.hex}`}
                      type="button"
                      title={sw.name}
                      disabled={readOnly || anyLocked}
                      onClick={() => applyUnifiedPatch({ fillColor: sw.hex })}
                      style={{ backgroundColor: sw.hex }}
                      className={`h-6 w-6 rounded-full border transition-transform ${
                        derived.fillColor === sw.hex
                          ? "scale-110 border-ochre ring-2 ring-primary"
                          : "border-white/25 hover:scale-105"
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Stroke Width & Dash */}
            {derived.supportsStrokeWidth && (
              <div className="space-y-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="font-medium uppercase tracking-wider">
                      Stroke Weight
                    </span>
                    <span className="tabular-nums text-foreground">
                      {derived.strokeWidth}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={16}
                    step={1}
                    disabled={readOnly || anyLocked}
                    value={derived.strokeWidth}
                    onChange={(e) =>
                      applyUnifiedPatch({ strokeWidth: Number(e.target.value) })
                    }
                    className="w-full accent-primary"
                  />
                </div>

                {derived.supportsDash && (
                  <div className="grid grid-cols-3 gap-1">
                    {DASH_OPTIONS.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        disabled={readOnly || anyLocked}
                        onClick={() => applyUnifiedPatch({ strokeDash: d.id })}
                        className={`rounded-md border py-1 text-[11px] ${
                          derived.strokeDash === d.id
                            ? "border-primary/50 bg-primary/20 text-foreground"
                            : "border-border bg-background text-muted-foreground"
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Shape Kind Picker */}
            {(!primary || primary.type === "shape") && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Shape Geometry
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {SHAPE_OPTIONS.map((opt) => {
                    const active =
                      primary?.type === "shape"
                        ? (primary.payload as ShapePayload).shape_kind === opt.id
                        : toolSettings.shapeKind === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={readOnly || anyLocked}
                        onClick={() => {
                          onChangeToolSettings({ shapeKind: opt.id });
                          if (primary?.type === "shape") {
                            updatePrimaryPayload({
                              shape_kind: opt.id,
                              corner_radius: opt.id === "rounded_rect" ? 14 : 0,
                            });
                          }
                        }}
                        className={`rounded-md border px-1.5 py-1 text-[11px] transition-colors ${
                          active
                            ? "border-primary/50 bg-primary/20 text-foreground"
                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Connector Endpoints & Routing */}
            {derived.supportsConnector && (
              <div className="space-y-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Connector Style
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {LINE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={readOnly || anyLocked}
                      onClick={() => applyUnifiedPatch({ lineKind: opt.id })}
                      className={`rounded-md border px-2 py-1 text-[11px] ${
                        derived.lineKind === opt.id
                          ? "border-primary/50 bg-primary/20 text-foreground"
                          : "border-border bg-background text-muted-foreground"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {ROUTING_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={readOnly || anyLocked}
                      onClick={() => applyUnifiedPatch({ lineRouting: opt.id })}
                      className={`rounded-md border px-2 py-1 text-[11px] ${
                        derived.lineRouting === opt.id
                          ? "border-primary/50 bg-primary/20 text-foreground"
                          : "border-border bg-background text-muted-foreground"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Unified Typography (Text, Shapes, Diagram Nodes & Educational Primitives) */}
            {derived.supportsTypography && (
              <div className="space-y-2 border-t border-border pt-3">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Typography
                </span>

                {primary?.type !== "math_equation" && (
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      ["Inter", "Fredoka", "JetBrains Mono"] as TextFontFamily[]
                    ).map((ff) => (
                      <button
                        key={ff}
                        type="button"
                        disabled={readOnly || anyLocked}
                        onClick={() => applyUnifiedPatch({ fontFamily: ff })}
                        className={`truncate rounded-md border px-1.5 py-1 text-[11px] ${
                          derived.fontFamily === ff
                            ? "border-primary/50 bg-primary/20 text-foreground"
                            : "border-border bg-background text-muted-foreground"
                        }`}
                      >
                        {ff === "JetBrains Mono" ? "Mono" : ff}
                      </button>
                    ))}
                  </div>
                )}

                {/* Bold / Italic / Underline Toggles */}
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    disabled={readOnly || anyLocked}
                    onClick={() =>
                      applyUnifiedPatch({ fontWeight: isBold ? "normal" : "bold" })
                    }
                    className={`flex items-center justify-center gap-1 rounded-md border py-1 text-[11px] ${
                      isBold
                        ? "border-primary/50 bg-primary/20 text-foreground"
                        : "border-border bg-background text-muted-foreground"
                    }`}
                  >
                    <Bold className="h-3 w-3" /> Bold
                  </button>
                  <button
                    type="button"
                    disabled={readOnly || anyLocked}
                    onClick={() =>
                      applyUnifiedPatch({
                        fontStyle: isItalic ? "normal" : "italic",
                      })
                    }
                    className={`flex items-center justify-center gap-1 rounded-md border py-1 text-[11px] ${
                      isItalic
                        ? "border-primary/50 bg-primary/20 text-foreground"
                        : "border-border bg-background text-muted-foreground"
                    }`}
                  >
                    <Italic className="h-3 w-3" /> Italic
                  </button>
                  <button
                    type="button"
                    disabled={
                      readOnly || anyLocked || !derived.supportsUnderlineAndAlign
                    }
                    onClick={() =>
                      applyUnifiedPatch({
                        textDecoration: isUnderline ? "none" : "underline",
                      })
                    }
                    className={`flex items-center justify-center gap-1 rounded-md border py-1 text-[11px] disabled:opacity-35 ${
                      isUnderline
                        ? "border-primary/50 bg-primary/20 text-foreground"
                        : "border-border bg-background text-muted-foreground"
                    }`}
                  >
                    <Underline className="h-3 w-3" /> Under
                  </button>
                </div>

                {derived.supportsFontSize && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">Size</span>
                    <input
                      type="range"
                      min={12}
                      max={72}
                      disabled={readOnly || anyLocked}
                      value={derived.fontSize}
                      onChange={(e) =>
                        applyUnifiedPatch({ fontSize: Number(e.target.value) })
                      }
                      className="flex-1 accent-primary"
                    />
                    <span className="w-8 text-right text-xs tabular-nums text-foreground">
                      {derived.fontSize}
                    </span>
                  </div>
                )}

                {derived.supportsUnderlineAndAlign && (
                  <div className="grid grid-cols-3 gap-1">
                    {(["left", "center", "right"] as TextAlign[]).map((al) => (
                      <button
                        key={al}
                        type="button"
                        disabled={readOnly || anyLocked}
                        onClick={() => applyUnifiedPatch({ textAlign: al })}
                        className={`rounded-md border py-1 text-[11px] capitalize ${
                          derived.textAlign === al
                            ? "border-primary/50 bg-primary/20 text-foreground"
                            : "border-border bg-background text-muted-foreground"
                        }`}
                      >
                        {al}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Typed Slice 5b/5c Educational Primitive, Activity & Resource Editors */}
            {primary && (
              <EducationalObjectInspector
                obj={primary}
                readOnly={readOnly}
                onUpdatePayload={updatePrimaryPayload}
                onConfigureActivity={onConfigureActivity}
                onMonitorActivityRun={onMonitorActivityRun}
              />
            )}

            {/* Selected Object Actions: Opacity, Arrange, Align, Group, Lock, Delete */}
            {selectedObjects.length > 0 && (
              <div className="space-y-3 border-t border-border pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Selection ({selectedObjects.length})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title={anyLocked ? "Unlock" : "Lock"}
                      disabled={readOnly}
                      onClick={() =>
                        onCommitCommand({
                          type: "object.patch",
                          page_id: page.id,
                          object_ids: selectedIds,
                          patch: { locked: !anyLocked },
                        })
                      }
                      className="rounded-md border border-border bg-background p-1.5 text-muted-foreground hover:text-foreground"
                    >
                      {anyLocked ? (
                        <Unlock className="h-3.5 w-3.5 text-ochre" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      title="Duplicate (Ctrl+D)"
                      disabled={readOnly}
                      onClick={onDuplicateSelected}
                      className="rounded-md border border-border bg-background p-1.5 text-muted-foreground hover:text-foreground"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete selected"
                      disabled={readOnly || anyLocked}
                      onClick={() => {
                        onCommitCommand({
                          type: "object.delete",
                          page_id: page.id,
                          object_ids: selectedObjects
                            .filter((o) => !o.locked)
                            .map((o) => o.id),
                        });
                        onSelectIds([]);
                      }}
                      className="rounded-md border border-border bg-background p-1.5 text-destructive hover:bg-destructive/15 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Opacity */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Opacity</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    disabled={readOnly || anyLocked}
                    value={primary?.opacity ?? selectedObjects[0]?.opacity ?? 1}
                    onChange={(e) =>
                      onCommitCommand({
                        type: "object.patch",
                        page_id: page.id,
                        object_ids: selectedObjects
                          .filter((o) => !o.locked)
                          .map((o) => o.id),
                        patch: { opacity: Number(e.target.value) },
                      })
                    }
                    className="flex-1 accent-primary"
                  />
                  <span className="w-9 text-right text-xs tabular-nums text-foreground">
                    {Math.round(
                      (primary?.opacity ?? selectedObjects[0]?.opacity ?? 1) * 100,
                    )}
                    %
                  </span>
                </div>

                {/* Z-Order */}
                <div className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">Layer Order</span>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { dir: "front", icon: ArrowUpToLine, title: "Bring to front" },
                        { dir: "forward", icon: ArrowUp, title: "Bring forward" },
                        { dir: "backward", icon: ArrowDown, title: "Send backward" },
                        { dir: "back", icon: ArrowDownToLine, title: "Send to back" },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.dir}
                        type="button"
                        title={item.title}
                        disabled={readOnly}
                        onClick={() => handleZOrder(item.dir)}
                        className="flex items-center justify-center rounded-md border border-border bg-background py-1.5 text-muted-foreground hover:text-foreground"
                      >
                        <item.icon className="h-3.5 w-3.5" />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Alignment & Grouping when 2+ objects selected */}
                {selectedObjects.length >= 2 && (
                  <>
                    <div className="space-y-1">
                      <span className="text-[11px] text-muted-foreground">Align Selection</span>
                      <div className="grid grid-cols-6 gap-1">
                        {(
                          [
                            { axis: "left", icon: AlignStartVertical, title: "Align left" },
                            { axis: "center", icon: AlignCenterVertical, title: "Align center" },
                            { axis: "right", icon: AlignEndVertical, title: "Align right" },
                            { axis: "top", icon: AlignStartHorizontal, title: "Align top" },
                            { axis: "middle", icon: AlignCenterHorizontal, title: "Align middle" },
                            { axis: "bottom", icon: AlignEndHorizontal, title: "Align bottom" },
                          ] as const
                        ).map((al) => (
                          <button
                            key={al.axis}
                            type="button"
                            title={al.title}
                            disabled={readOnly}
                            onClick={() => handleAlign(al.axis)}
                            className="flex items-center justify-center rounded-md border border-border bg-background py-1.5 text-muted-foreground hover:text-foreground"
                          >
                            <al.icon className="h-3.5 w-3.5" />
                          </button>
                        ))}
                      </div>
                    </div>

                    {selectedObjects.length === 2 &&
                      selectedObjects.every(
                        (o) => o.type === "diagram_node" || o.type === "shape",
                      ) && (
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => {
                            const conn = createSnapBoundConnector(
                              page,
                              selectedObjects[0],
                              selectedObjects[1],
                              toolSettings.strokeColor || "#8FAF94",
                            );
                            onCommitCommand({
                              type: "object.upsert",
                              page_id: page.id,
                              object: conn,
                            });
                            onSelectIds([conn.id]);
                          }}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-primary/40 bg-primary/15 px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-primary/25"
                        >
                          <GitBranch className="h-3.5 w-3.5 text-primary" />
                          Connect with Snap Arrow
                        </button>
                      )}

                    <div className="flex gap-1.5">
                      {activeGroupId ? (
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() =>
                            onCommitCommand({
                              type: "group.ungroup",
                              page_id: page.id,
                              group_id: activeGroupId,
                            })
                          }
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground hover:border-primary/50"
                        >
                          <Ungroup className="h-3.5 w-3.5" />
                          Ungroup
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() =>
                            onCommitCommand({
                              type: "group.create",
                              page_id: page.id,
                              object_ids: selectedIds,
                            })
                          }
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground hover:border-primary/50"
                        >
                          <GroupIcon className="h-3.5 w-3.5" />
                          Group ({selectedObjects.length})
                        </button>
                      )}
                    </div>
                  </>
                )}

                {/* Classroom Object Permissions */}
                <div className="space-y-1.5 border-t border-border pt-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                    <span>Classroom Permissions</span>
                  </div>
                  {(
                    [
                      { key: "learner_can_move", label: "Learner can move" },
                      { key: "learner_can_edit", label: "Learner can edit" },
                      { key: "learner_can_delete", label: "Learner can delete" },
                      { key: "teacher_only", label: "Teacher-only visibility" },
                    ] as const
                  ).map((perm) => {
                    const checked = selectedObjects.every(
                      (o) => o.permissions[perm.key],
                    );
                    return (
                      <label
                        key={perm.key}
                        className="flex cursor-pointer items-center justify-between rounded-md px-1.5 py-1 text-xs text-foreground hover:bg-muted/60"
                      >
                        <span>{perm.label}</span>
                        <input
                          type="checkbox"
                          disabled={readOnly}
                          checked={checked}
                          onChange={(e) =>
                            onCommitCommand({
                              type: "permission.set_object",
                              page_id: page.id,
                              object_ids: selectedIds,
                              permissions: { [perm.key]: e.target.checked },
                            })
                          }
                          className="h-3.5 w-3.5 accent-primary"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Canvas Mode: Infinite vs Fixed Frame */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Canvas Bounds
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: "infinite", label: "Infinite Canvas" },
                    { id: "frame", label: "Slide Frame" },
                  ] as { id: CanvasMode; label: string }[]
                ).map((m) => {
                  const currentMode = page.background.canvas_mode ?? "infinite";
                  const active = currentMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={readOnly}
                      onClick={() =>
                        onCommitCommand({
                          type: "page.set_background",
                          page_id: page.id,
                          background: { canvas_mode: m.id },
                        })
                      }
                      className={`rounded-lg border px-2 py-1.5 text-xs font-medium ${
                        active
                          ? "border-primary/50 bg-primary/20 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Isolated Page Surface Theme */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Canvas Surface
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(Object.keys(WHITEBOARD_SURFACE_THEMES) as WhiteboardTheme[]).map(
                  (themeKey) => {
                    const t = WHITEBOARD_SURFACE_THEMES[themeKey];
                    const active = page.background.theme === themeKey;
                    return (
                      <button
                        key={themeKey}
                        type="button"
                        disabled={readOnly}
                        onClick={() => {
                          const prevTheme = page.background.theme;
                          onCommitCommand({
                            type: "page.set_background",
                            page_id: page.id,
                            background: { theme: themeKey },
                          });
                          const adapted = adaptObjectsForCanvasTheme(
                            page.objects,
                            prevTheme,
                            themeKey,
                          );
                          if (adapted.length > 0) {
                            onCommitCommand({
                              type: "object.upsert_many",
                              page_id: page.id,
                              objects: adapted,
                            });
                          }
                        }}
                        className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-[11px] transition-colors ${
                          active
                            ? "border-primary bg-primary/15 text-foreground"
                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <span
                          style={{ backgroundColor: t.canvasFill }}
                          className="h-5 w-full rounded border border-border"
                        />
                        <span>{t.label.split(" ")[0]}</span>
                      </button>
                    );
                  },
                )}
              </div>
            </div>

            {/* Grid Overlay */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Background Grid
              </span>
              <div className="grid grid-cols-5 gap-1">
                {GRID_OPTIONS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    disabled={readOnly}
                    onClick={() =>
                      onCommitCommand({
                        type: "page.set_background",
                        page_id: page.id,
                        background: { grid: g.id },
                      })
                    }
                    className={`rounded-md border py-1 text-[11px] ${
                      page.background.grid === g.id
                        ? "border-primary/50 bg-primary/20 text-foreground"
                        : "border-border bg-background text-muted-foreground"
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
              {page.background.grid !== "none" && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-xs text-muted-foreground">Spacing</span>
                  <input
                    type="range"
                    min={16}
                    max={80}
                    step={4}
                    disabled={readOnly}
                    value={page.background.grid_size || 32}
                    onChange={(e) =>
                      onCommitCommand({
                        type: "page.set_background",
                        page_id: page.id,
                        background: { grid_size: Number(e.target.value) },
                      })
                    }
                    className="flex-1 accent-primary"
                  />
                  <span className="w-8 text-right text-xs tabular-nums text-foreground">
                    {page.background.grid_size}
                  </span>
                </div>
              )}
            </div>

            {/* Starter Page Template */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Page Template
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {WHITEBOARD_PAGE_TEMPLATES.map((tpl) => {
                  const active = page.background.template === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={readOnly}
                      onClick={() =>
                        onCommitCommand({
                          type: "page.set_background",
                          page_id: page.id,
                          background: {
                            template: tpl.id as WhiteboardTemplate,
                            grid: gridForTemplate(tpl.id),
                          },
                        })
                      }
                      className={`rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors ${
                        active
                          ? "border-primary/50 bg-primary/20 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tpl.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Layers List */}
            <div className="space-y-1.5 border-t border-border pt-3">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                <span>Layers</span>
                <span className="tabular-nums">{page.objects.length}</span>
              </div>
              {layersReversed.length === 0 ? (
                <p className="rounded-lg border border-white/5 bg-background px-3 py-4 text-center text-xs text-muted-foreground">
                  No objects on this page yet.
                </p>
              ) : (
                <div className="space-y-1">
                  {layersReversed.map((obj, idx) => {
                    const selected = selectedIds.includes(obj.id);
                    return (
                      <div
                        key={obj.id}
                        className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                          selected
                            ? "border-primary/50 bg-primary/15 text-foreground"
                            : "border-white/5 bg-background text-muted-foreground hover:border-border hover:text-foreground"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectIds([obj.id])}
                          className="flex-1 truncate text-left"
                        >
                          {objectDisplayName(obj, layersReversed.length - 1 - idx)}
                        </button>
                        <button
                          type="button"
                          title={obj.locked ? "Unlock object" : "Lock object"}
                          disabled={readOnly}
                          onClick={() =>
                            onCommitCommand({
                              type: "object.patch",
                              page_id: page.id,
                              object_ids: [obj.id],
                              patch: { locked: !obj.locked },
                            })
                          }
                          className="rounded p-1 hover:bg-muted/60"
                        >
                          {obj.locked ? (
                            <Lock className="h-3 w-3 text-ochre" />
                          ) : (
                            <Unlock className="h-3 w-3 opacity-60" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
