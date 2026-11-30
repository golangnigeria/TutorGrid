import { useState } from "react";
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
  Copy,
  Group as GroupIcon,
  Layers,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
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
  gridForTemplate,
  WHITEBOARD_COLOR_SWATCHES,
  WHITEBOARD_PAGE_TEMPLATES,
  WHITEBOARD_SURFACE_THEMES,
  type LineArrowKind,
  type LineArrowPayload,
  type ShapeKind,
  type ShapePayload,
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
import type { KonvaToolSettings } from "@/whiteboard/konva/KonvaBoardCanvas";

interface WhiteboardInspectorProps {
  page: WhiteboardPage;
  readOnly: boolean;
  selectedIds: string[];
  toolSettings: KonvaToolSettings;
  onChangeToolSettings: (patch: Partial<KonvaToolSettings>) => void;
  onSelectIds: (ids: string[]) => void;
  onCommitCommand: (cmd: WhiteboardCommand) => void;
  onDuplicateSelected: () => void;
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
      return sp.label ? `Shape: ${sp.label.slice(0, 18)}` : `${sp.shape_kind.replace("_", " ")} #${idx + 1}`;
    }
    case "line_arrow":
      return `${(obj.payload as LineArrowPayload).kind.replace("_", " ")} #${idx + 1}`;
    case "text": {
      const txt = (obj.payload as TextPayload).text?.trim();
      return txt ? `Text: ${txt.slice(0, 20)}` : `Text Box #${idx + 1}`;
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
}: WhiteboardInspectorProps) {
  const [tab, setTab] = useState<"style" | "page">("style");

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

  const applyColorToSelectionOrTool = (
    target: "stroke" | "fill",
    hex: string,
  ) => {
    if (target === "stroke") {
      onChangeToolSettings({ strokeColor: hex });
    } else {
      onChangeToolSettings({ fillColor: hex });
    }
    if (readOnly || selectedObjects.length === 0) return;

    const updated: WhiteboardObject[] = [];
    for (const obj of selectedObjects) {
      if (obj.locked) continue;
      if (obj.type === "stroke" && target === "stroke") {
        updated.push({
          ...obj,
          payload: { ...(obj.payload as StrokePayload), color: hex },
        });
      } else if (obj.type === "shape") {
        updated.push({
          ...obj,
          payload: {
            ...(obj.payload as ShapePayload),
            ...(target === "stroke" ? { stroke: hex } : { fill: hex }),
          },
        });
      } else if (obj.type === "line_arrow" && target === "stroke") {
        updated.push({
          ...obj,
          payload: { ...(obj.payload as LineArrowPayload), stroke: hex },
        });
      } else if (obj.type === "text") {
        updated.push({
          ...obj,
          payload: {
            ...(obj.payload as TextPayload),
            ...(target === "stroke" ? { color: hex } : { background_color: hex }),
          },
        });
      }
    }
    if (updated.length > 0) {
      onCommitCommand({
        type: "object.upsert_many",
        page_id: page.id,
        objects: updated,
      });
    }
  };

  const applyStyleMode = (mode: WhiteboardStyleMode) => {
    onChangeToolSettings({ styleMode: mode });
    if (readOnly || selectedIds.length === 0) return;
    onCommitCommand({
      type: "object.patch",
      page_id: page.id,
      object_ids: selectedObjects.filter((o) => !o.locked).map((o) => o.id),
      patch: { style_mode: mode },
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

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-l border-white/10 bg-[#181F1A]/90 backdrop-blur-md">
      {/* Tab Header */}
      <div className="flex items-center gap-1 border-b border-white/10 p-2">
        <button
          type="button"
          onClick={() => setTab("style")}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
            tab === "style"
              ? "bg-[#8FAF94]/20 text-[#F3F0E8] border border-[#8FAF94]/35"
              : "text-[#A6B0A8] hover:text-[#F3F0E8] border border-transparent"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Style & Object
        </button>
        <button
          type="button"
          onClick={() => setTab("page")}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
            tab === "page"
              ? "bg-[#8FAF94]/20 text-[#F3F0E8] border border-[#8FAF94]/35"
              : "text-[#A6B0A8] hover:text-[#F3F0E8] border border-transparent"
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Page & Layers
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {tab === "style" ? (
          <>
            {/* Style Mode: Clean vs RoughJS Sketch */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
                <span>Visual Style</span>
                <span className="text-[10px] text-[#D6C29F]">RoughJS</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(["clean", "sketch"] as const).map((mode) => {
                  const active = primary
                    ? primary.style_mode === mode
                    : toolSettings.styleMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      disabled={readOnly}
                      onClick={() => applyStyleMode(mode)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium capitalize transition-colors ${
                        active
                          ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                          : "border-white/10 bg-[#101411]/60 text-[#A6B0A8] hover:text-[#F3F0E8]"
                      }`}
                    >
                      {mode === "clean" ? "Clean Crisp" : "Hand Sketch"}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Stroke / Ink Color Swatches */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
                Ink / Stroke Color
              </span>
              <div className="grid grid-cols-8 gap-1.5">
                {WHITEBOARD_COLOR_SWATCHES.map((sw) => {
                  const active = toolSettings.strokeColor === sw.hex;
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      title={sw.name}
                      disabled={readOnly}
                      onClick={() => applyColorToSelectionOrTool("stroke", sw.hex)}
                      style={{ backgroundColor: sw.hex }}
                      className={`h-6 w-6 rounded-full border transition-transform ${
                        active
                          ? "scale-110 border-[#D6C29F] ring-2 ring-[#8FAF94]/50"
                          : "border-white/25 hover:scale-105"
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Fill Color Swatches */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
                Shape Fill / Text Bg
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  title="Transparent"
                  disabled={readOnly}
                  onClick={() =>
                    applyColorToSelectionOrTool("fill", "transparent")
                  }
                  className={`h-6 rounded-md border px-2 text-[10px] font-medium ${
                    toolSettings.fillColor === "transparent"
                      ? "border-[#8FAF94] bg-[#8FAF94]/20 text-[#F3F0E8]"
                      : "border-white/15 bg-[#101411]/60 text-[#A6B0A8]"
                  }`}
                >
                  None
                </button>
                {WHITEBOARD_COLOR_SWATCHES.slice(0, 6).map((sw) => (
                  <button
                    key={`fill-${sw.hex}`}
                    type="button"
                    title={sw.name}
                    disabled={readOnly}
                    onClick={() => applyColorToSelectionOrTool("fill", sw.hex)}
                    style={{ backgroundColor: sw.hex }}
                    className={`h-6 w-6 rounded-full border transition-transform ${
                      toolSettings.fillColor === sw.hex
                        ? "scale-110 border-[#D6C29F] ring-2 ring-[#8FAF94]/50"
                        : "border-white/25 hover:scale-105"
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Stroke Width / Pen Thickness */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#A6B0A8]">
                <span className="font-medium uppercase tracking-wider">
                  Stroke Weight
                </span>
                <span className="tabular-nums text-[#F3F0E8]">
                  {toolSettings.strokeWidth}px
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={16}
                step={1}
                disabled={readOnly}
                value={toolSettings.strokeWidth}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onChangeToolSettings({ strokeWidth: val, penSize: Math.max(2, val * 1.4) });
                  if (primary && !primary.locked) {
                    if (primary.type === "shape" || primary.type === "line_arrow") {
                      updatePrimaryPayload({ stroke_width: val });
                    } else if (primary.type === "stroke") {
                      updatePrimaryPayload({ size: Math.max(2, val * 1.4) });
                    }
                  }
                }}
                className="w-full accent-[#8FAF94]"
              />
            </div>

            {/* Shape Kind Picker (when shape selected or default shape tool) */}
            {(!primary || primary.type === "shape") && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
                  Shape Geometry
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {SHAPE_OPTIONS.map((opt) => {
                    const active = primary?.type === "shape"
                      ? (primary.payload as ShapePayload).shape_kind === opt.id
                      : toolSettings.shapeKind === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={readOnly}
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
                            ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                            : "border-white/10 bg-[#101411]/50 text-[#A6B0A8] hover:text-[#F3F0E8]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Line / Arrow Style */}
            {primary?.type === "line_arrow" && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
                  Connector Endpoints
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {LINE_OPTIONS.map((opt) => {
                    const active =
                      (primary.payload as LineArrowPayload).kind === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={readOnly}
                        onClick={() => {
                          onChangeToolSettings({ lineKind: opt.id });
                          updatePrimaryPayload({ kind: opt.id });
                        }}
                        className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                          active
                            ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                            : "border-white/10 bg-[#101411]/50 text-[#A6B0A8] hover:text-[#F3F0E8]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Text Typography */}
            {primary?.type === "text" && (() => {
              const tp = primary.payload as TextPayload;
              return (
                <div className="space-y-2.5 border-t border-white/10 pt-3">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
                    Typography
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {(["Inter", "Fredoka", "JetBrains Mono"] as TextFontFamily[]).map(
                      (ff) => (
                        <button
                          key={ff}
                          type="button"
                          disabled={readOnly || primary.locked}
                          onClick={() => {
                            onChangeToolSettings({ fontFamily: ff });
                            updatePrimaryPayload({ font_family: ff });
                          }}
                          className={`truncate rounded-md border px-1.5 py-1 text-[11px] ${
                            tp.font_family === ff
                              ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                              : "border-white/10 bg-[#101411]/50 text-[#A6B0A8]"
                          }`}
                        >
                          {ff === "JetBrains Mono" ? "Mono" : ff}
                        </button>
                      ),
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#A6B0A8]">Size</span>
                    <input
                      type="range"
                      min={12}
                      max={72}
                      disabled={readOnly || primary.locked}
                      value={tp.font_size || 22}
                      onChange={(e) => {
                        const sz = Number(e.target.value);
                        onChangeToolSettings({ fontSize: sz });
                        updatePrimaryPayload({ font_size: sz });
                      }}
                      className="flex-1 accent-[#8FAF94]"
                    />
                    <span className="w-8 text-right text-xs tabular-nums text-[#F3F0E8]">
                      {tp.font_size}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(["left", "center", "right"] as TextAlign[]).map((al) => (
                      <button
                        key={al}
                        type="button"
                        disabled={readOnly || primary.locked}
                        onClick={() => updatePrimaryPayload({ text_align: al })}
                        className={`rounded-md border py-1 text-[11px] capitalize ${
                          tp.text_align === al
                            ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                            : "border-white/10 bg-[#101411]/50 text-[#A6B0A8]"
                        }`}
                      >
                        {al}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Selected Object Actions: Opacity, Arrange, Align, Group, Lock, Delete */}
            {selectedObjects.length > 0 && (
              <div className="space-y-3 border-t border-white/10 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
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
                      className="rounded-md border border-white/10 bg-[#101411]/60 p-1.5 text-[#A6B0A8] hover:text-[#F3F0E8]"
                    >
                      {anyLocked ? (
                        <Unlock className="h-3.5 w-3.5 text-[#D6C29F]" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      title="Duplicate (Ctrl+D)"
                      disabled={readOnly}
                      onClick={onDuplicateSelected}
                      className="rounded-md border border-white/10 bg-[#101411]/60 p-1.5 text-[#A6B0A8] hover:text-[#F3F0E8]"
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
                      className="rounded-md border border-white/10 bg-[#101411]/60 p-1.5 text-[#D47A6A] hover:bg-[#D47A6A]/15 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Opacity */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#A6B0A8]">Opacity</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    disabled={readOnly || anyLocked}
                    value={primary?.opacity ?? 1}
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
                    className="flex-1 accent-[#8FAF94]"
                  />
                  <span className="w-9 text-right text-xs tabular-nums text-[#F3F0E8]">
                    {Math.round((primary?.opacity ?? 1) * 100)}%
                  </span>
                </div>

                {/* Z-Order */}
                <div className="space-y-1">
                  <span className="text-[11px] text-[#A6B0A8]">Layer Order</span>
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
                        className="flex items-center justify-center rounded-md border border-white/10 bg-[#101411]/60 py-1.5 text-[#A6B0A8] hover:text-[#F3F0E8]"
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
                      <span className="text-[11px] text-[#A6B0A8]">Align Selection</span>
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
                            className="flex items-center justify-center rounded-md border border-white/10 bg-[#101411]/60 py-1.5 text-[#A6B0A8] hover:text-[#F3F0E8]"
                          >
                            <al.icon className="h-3.5 w-3.5" />
                          </button>
                        ))}
                      </div>
                    </div>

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
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#101411]/70 px-2.5 py-1.5 text-xs text-[#F3F0E8] hover:border-[#8FAF94]/50"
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
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#101411]/70 px-2.5 py-1.5 text-xs text-[#F3F0E8] hover:border-[#8FAF94]/50"
                        >
                          <GroupIcon className="h-3.5 w-3.5" />
                          Group ({selectedObjects.length})
                        </button>
                      )}
                    </div>
                  </>
                )}

                {/* Classroom Object Permissions (canonical schema ready for Slice 5d) */}
                <div className="space-y-1.5 border-t border-white/10 pt-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#8FAF94]" />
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
                        className="flex cursor-pointer items-center justify-between rounded-md px-1.5 py-1 text-xs text-[#F3F0E8] hover:bg-white/5"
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
                          className="h-3.5 w-3.5 accent-[#8FAF94]"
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
            {/* Isolated Page Surface Theme */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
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
                        onClick={() =>
                          onCommitCommand({
                            type: "page.set_background",
                            page_id: page.id,
                            background: { theme: themeKey },
                          })
                        }
                        className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-[11px] transition-colors ${
                          active
                            ? "border-[#8FAF94] bg-[#8FAF94]/15 text-[#F3F0E8]"
                            : "border-white/10 bg-[#101411]/60 text-[#A6B0A8] hover:text-[#F3F0E8]"
                        }`}
                      >
                        <span
                          style={{ backgroundColor: t.canvasFill }}
                          className="h-5 w-full rounded border border-white/20"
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
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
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
                        ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                        : "border-white/10 bg-[#101411]/50 text-[#A6B0A8]"
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
              {page.background.grid !== "none" && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-xs text-[#A6B0A8]">Spacing</span>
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
                    className="flex-1 accent-[#8FAF94]"
                  />
                  <span className="w-8 text-right text-xs tabular-nums text-[#F3F0E8]">
                    {page.background.grid_size}
                  </span>
                </div>
              )}
            </div>

            {/* Starter Page Template */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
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
                          ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                          : "border-white/10 bg-[#101411]/50 text-[#A6B0A8] hover:text-[#F3F0E8]"
                      }`}
                    >
                      {tpl.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Layers List */}
            <div className="space-y-1.5 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[#A6B0A8]">
                <span>Layers</span>
                <span className="tabular-nums">{page.objects.length}</span>
              </div>
              {layersReversed.length === 0 ? (
                <p className="rounded-lg border border-white/5 bg-[#101411]/50 px-3 py-4 text-center text-xs text-[#A6B0A8]">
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
                            ? "border-[#8FAF94]/50 bg-[#8FAF94]/15 text-[#F3F0E8]"
                            : "border-white/5 bg-[#101411]/45 text-[#A6B0A8] hover:border-white/15 hover:text-[#F3F0E8]"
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
                          className="rounded p-1 hover:bg-white/10"
                        >
                          {obj.locked ? (
                            <Lock className="h-3 w-3 text-[#D6C29F]" />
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
