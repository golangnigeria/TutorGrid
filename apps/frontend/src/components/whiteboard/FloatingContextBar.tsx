import { useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Copy,
  Italic,
  Lock,
  Minus,
  Plus,
  SlidersHorizontal,
  Trash2,
  Underline,
  Unlock,
} from "lucide-react";
import type { WhiteboardCommand } from "@/whiteboard/core/commands";
import {
  WHITEBOARD_COLOR_SWATCHES,
  type LineRouting,
  type TextAlign,
  type TextFontFamily,
  type WhiteboardObject,
  type WhiteboardPage,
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

interface FloatingContextBarProps {
  page: WhiteboardPage;
  selectedObjects: readonly WhiteboardObject[];
  readOnly: boolean;
  toolSettings: KonvaToolSettings;
  showInspector: boolean;
  onChangeToolSettings: (patch: Partial<KonvaToolSettings>) => void;
  onCommitCommand: (cmd: WhiteboardCommand) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onToggleInspector: () => void;
}

export function FloatingContextBar({
  page,
  selectedObjects,
  readOnly,
  toolSettings,
  showInspector,
  onChangeToolSettings,
  onCommitCommand,
  onDuplicateSelected,
  onDeleteSelected,
  onToggleInspector,
}: FloatingContextBarProps) {
  const [openPopover, setOpenPopover] = useState<
    "stroke" | "fill" | "text" | null
  >(null);

  if (selectedObjects.length === 0) return null;

  const derived = deriveSelectionStyle(selectedObjects, toolSettings);
  const anyLocked = selectedObjects.some((o) => o.locked);
  const selectedIds = selectedObjects.map((o) => o.id);
  const primary = selectedObjects[0];
  const isTextPrimary =
    primary.type === "text" ||
    primary.type === "math_equation" ||
    primary.type === "chart";

  const applyPatch = (patch: UniformStylePatch) => {
    if (readOnly) return;
    // Sync matching defaults into toolSettings for subsequent draws
    const toolPatch: Partial<KonvaToolSettings> = {};
    if (patch.strokeColor !== undefined) toolPatch.strokeColor = patch.strokeColor;
    if (patch.fillColor !== undefined) toolPatch.fillColor = patch.fillColor;
    if (patch.strokeWidth !== undefined) {
      toolPatch.strokeWidth = patch.strokeWidth;
      toolPatch.penSize = Math.max(2, patch.strokeWidth * 1.4);
    }
    if (patch.strokeDash !== undefined) toolPatch.strokeDash = patch.strokeDash;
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

    const updated = applyUniformStyleToObjects(selectedObjects, patch);
    if (updated.length > 0) {
      onCommitCommand({
        type: "object.upsert_many",
        page_id: page.id,
        objects: updated,
      });
    }
  };

  const isBold =
    derived.fontWeight === "bold" || derived.fontWeight === "semibold";
  const isItalic = derived.fontStyle === "italic";
  const isUnderline = derived.textDecoration === "underline";

  return (
    <div className="pointer-events-auto absolute left-1/2 top-3 z-25 flex max-w-[92%] -translate-x-1/2 items-center gap-1 rounded-2xl border border-white/14 bg-[#181F1A]/94 px-2 py-1.5 shadow-xl backdrop-blur-md">
      {/* Typography Controls: Font, Size, B / I / U, Align */}
      {derived.supportsTypography && (
        <div className="flex items-center gap-1 border-r border-white/10 pr-1.5">
          {primary.type !== "math_equation" && (
            <select
              aria-label="Font family"
              disabled={readOnly || anyLocked}
              value={derived.fontFamily}
              onChange={(e) =>
                applyPatch({ fontFamily: e.target.value as TextFontFamily })
              }
              className="h-7 rounded-lg border border-white/10 bg-[#101411]/80 px-1.5 text-[11px] text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
            >
              <option value="Inter">Inter</option>
              <option value="Fredoka">Fredoka</option>
              <option value="JetBrains Mono">Mono</option>
            </select>
          )}

          {derived.supportsFontSize && (
            <div className="flex items-center rounded-lg border border-white/10 bg-[#101411]/80">
              <button
                type="button"
                title="Decrease font size"
                disabled={readOnly || anyLocked}
                onClick={() =>
                  applyPatch({ fontSize: Math.max(12, derived.fontSize - 2) })
                }
                className="flex h-7 w-6 items-center justify-center text-[#A6B0A8] hover:text-[#F3F0E8] disabled:opacity-35"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="min-w-[26px] text-center text-[11px] tabular-nums text-[#F3F0E8]">
                {derived.fontSize}
              </span>
              <button
                type="button"
                title="Increase font size"
                disabled={readOnly || anyLocked}
                onClick={() =>
                  applyPatch({ fontSize: Math.min(72, derived.fontSize + 2) })
                }
                className="flex h-7 w-6 items-center justify-center text-[#A6B0A8] hover:text-[#F3F0E8] disabled:opacity-35"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          )}

          <button
            type="button"
            title="Bold"
            disabled={readOnly || anyLocked}
            onClick={() =>
              applyPatch({ fontWeight: isBold ? "normal" : "bold" })
            }
            className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs transition-colors ${
              isBold
                ? "border-[#8FAF94]/50 bg-[#8FAF94]/22 text-[#F3F0E8]"
                : "border-transparent text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8]"
            }`}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="Italic"
            disabled={readOnly || anyLocked}
            onClick={() =>
              applyPatch({ fontStyle: isItalic ? "normal" : "italic" })
            }
            className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs transition-colors ${
              isItalic
                ? "border-[#8FAF94]/50 bg-[#8FAF94]/22 text-[#F3F0E8]"
                : "border-transparent text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8]"
            }`}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>

          {derived.supportsUnderlineAndAlign && (
            <>
              <button
                type="button"
                title="Underline"
                disabled={readOnly || anyLocked}
                onClick={() =>
                  applyPatch({
                    textDecoration: isUnderline ? "none" : "underline",
                  })
                }
                className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs transition-colors ${
                  isUnderline
                    ? "border-[#8FAF94]/50 bg-[#8FAF94]/22 text-[#F3F0E8]"
                    : "border-transparent text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8]"
                }`}
              >
                <Underline className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                title={`Align (${derived.textAlign})`}
                disabled={readOnly || anyLocked}
                onClick={() => {
                  const order: TextAlign[] = ["left", "center", "right"];
                  const next =
                    order[(order.indexOf(derived.textAlign) + 1) % order.length];
                  applyPatch({ textAlign: next });
                }}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8]"
              >
                {derived.textAlign === "center" ? (
                  <AlignCenter className="h-3.5 w-3.5" />
                ) : derived.textAlign === "right" ? (
                  <AlignRight className="h-3.5 w-3.5" />
                ) : (
                  <AlignLeft className="h-3.5 w-3.5" />
                )}
              </button>
            </>
          )}
        </div>
      )}

      {/* Color Swatch Popovers (Stroke/Ink, Fill/Bg, and Text Color for shapes/diagrams) */}
      <div className="relative flex items-center gap-1 border-r border-white/10 pr-1.5">
        <button
          type="button"
          title={isTextPrimary ? "Ink / Text color" : "Stroke / Accent color"}
          disabled={readOnly || anyLocked}
          onClick={() =>
            setOpenPopover((v) => (v === "stroke" ? null : "stroke"))
          }
          className="flex h-7 items-center gap-1.5 rounded-lg border border-white/10 bg-[#101411]/75 px-2 text-[11px] text-[#F3F0E8] hover:border-[#8FAF94]/45"
        >
          <span
            style={{ backgroundColor: derived.strokeColor }}
            className="h-3.5 w-3.5 rounded-full border border-white/30"
          />
          <span className="hidden sm:inline">
            {isTextPrimary ? "Ink" : "Stroke"}
          </span>
        </button>

        {derived.supportsFill && (
          <button
            type="button"
            title="Fill / Background color"
            disabled={readOnly || anyLocked}
            onClick={() =>
              setOpenPopover((v) => (v === "fill" ? null : "fill"))
            }
            className="flex h-7 items-center gap-1.5 rounded-lg border border-white/10 bg-[#101411]/75 px-2 text-[11px] text-[#F3F0E8] hover:border-[#8FAF94]/45"
          >
            <span
              style={{
                backgroundColor:
                  derived.fillColor === "transparent"
                    ? "transparent"
                    : derived.fillColor,
              }}
              className="h-3.5 w-3.5 rounded-full border border-dashed border-white/40"
            />
            <span className="hidden sm:inline">Fill</span>
          </button>
        )}

        {(primary.type === "shape" || primary.type === "diagram_node") && (
          <button
            type="button"
            title="Label / Text ink color"
            disabled={readOnly || anyLocked}
            onClick={() =>
              setOpenPopover((v) => (v === "text" ? null : "text"))
            }
            className="flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-[#101411]/75 px-2 text-[11px] text-[#F3F0E8] hover:border-[#8FAF94]/45"
          >
            <span
              style={{ color: derived.textColor }}
              className="font-bold leading-none"
            >
              A
            </span>
          </button>
        )}

        {openPopover && (
          <div className="absolute left-0 top-10 z-40 flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#181F1A]/98 p-2 shadow-xl backdrop-blur-md">
            {openPopover === "fill" && (
              <button
                type="button"
                onClick={() => {
                  applyPatch({ fillColor: "transparent" });
                  setOpenPopover(null);
                }}
                className={`h-6 rounded-md border px-2 text-[10px] font-medium ${
                  derived.fillColor === "transparent"
                    ? "border-[#8FAF94] bg-[#8FAF94]/20 text-[#F3F0E8]"
                    : "border-white/15 bg-[#101411] text-[#A6B0A8]"
                }`}
              >
                None
              </button>
            )}
            {WHITEBOARD_COLOR_SWATCHES.map((sw) => {
              const current =
                openPopover === "stroke"
                  ? derived.strokeColor
                  : openPopover === "fill"
                    ? derived.fillColor
                    : derived.textColor;
              const active = current === sw.hex;
              return (
                <button
                  key={`${openPopover}-${sw.hex}`}
                  type="button"
                  title={sw.name}
                  onClick={() => {
                    if (openPopover === "stroke") {
                      applyPatch({ strokeColor: sw.hex });
                    } else if (openPopover === "fill") {
                      applyPatch({ fillColor: sw.hex });
                    } else {
                      applyPatch({ textColor: sw.hex });
                    }
                    setOpenPopover(null);
                  }}
                  style={{ backgroundColor: sw.hex }}
                  className={`h-5 w-5 rounded-full border transition-transform ${
                    active
                      ? "scale-115 border-[#D6C29F] ring-2 ring-[#8FAF94]/60"
                      : "border-white/25 hover:scale-105"
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Stroke Weight, Dash & Connector Routing */}
      {(derived.supportsStrokeWidth ||
        derived.supportsDash ||
        derived.supportsConnector) && (
        <div className="flex items-center gap-1 border-r border-white/10 pr-1.5">
          {derived.supportsStrokeWidth && (
            <select
              aria-label="Stroke width"
              disabled={readOnly || anyLocked}
              value={derived.strokeWidth}
              onChange={(e) =>
                applyPatch({ strokeWidth: Number(e.target.value) })
              }
              className="h-7 rounded-lg border border-white/10 bg-[#101411]/80 px-1.5 text-[11px] tabular-nums text-[#F3F0E8] outline-none"
            >
              {[1, 2, 3, 4, 6, 8, 12].map((w) => (
                <option key={w} value={w}>
                  {w}px
                </option>
              ))}
            </select>
          )}

          {derived.supportsDash && (
            <select
              aria-label="Stroke dash"
              disabled={readOnly || anyLocked}
              value={derived.strokeDash}
              onChange={(e) =>
                applyPatch({ strokeDash: e.target.value as StrokeDashPreset })
              }
              className="h-7 rounded-lg border border-white/10 bg-[#101411]/80 px-1.5 text-[11px] text-[#F3F0E8] outline-none"
            >
              <option value="solid">Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>
          )}

          {derived.supportsConnector && (
            <select
              aria-label="Connector routing"
              disabled={readOnly || anyLocked}
              value={derived.lineRouting}
              onChange={(e) =>
                applyPatch({ lineRouting: e.target.value as LineRouting })
              }
              className="h-7 rounded-lg border border-white/10 bg-[#101411]/80 px-1.5 text-[11px] text-[#F3F0E8] outline-none"
            >
              <option value="straight">Straight</option>
              <option value="curved">Curved</option>
              <option value="elbow">Elbow</option>
            </select>
          )}
        </div>
      )}

      {/* Clean vs RoughJS Sketch Toggle */}
      {derived.supportsSketchMode && (
        <button
          type="button"
          title="Toggle Clean / Hand Sketch"
          disabled={readOnly || anyLocked}
          onClick={() =>
            applyPatch({
              styleMode: derived.styleMode === "clean" ? "sketch" : "clean",
            })
          }
          className={`h-7 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
            derived.styleMode === "sketch"
              ? "border-[#D6C29F]/50 bg-[#D6C29F]/20 text-[#D6C29F]"
              : "border-white/10 bg-[#101411]/75 text-[#A6B0A8] hover:text-[#F3F0E8]"
          }`}
        >
          {derived.styleMode === "sketch" ? "Sketch" : "Clean"}
        </button>
      )}

      {/* Quick Actions: Lock, Duplicate, Delete, Inspector */}
      <div className="flex items-center gap-0.5 pl-0.5">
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
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8]"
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
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8]"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          title="Delete selected"
          disabled={readOnly || anyLocked}
          onClick={onDeleteSelected}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#D47A6A] hover:bg-[#D47A6A]/15 disabled:opacity-35"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          title="Open Data & Properties Inspector"
          onClick={onToggleInspector}
          className={`ml-0.5 inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
            showInspector
              ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
              : "border-white/12 bg-[#101411]/75 text-[#A6B0A8] hover:text-[#F3F0E8]"
          }`}
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span className="hidden md:inline">Inspector</span>
        </button>
      </div>
    </div>
  );
}
