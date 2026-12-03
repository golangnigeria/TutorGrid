import type {
  ChartPayload,
  CoordinatePlanePayload,
  DiagramNodePayload,
  EnglishTilesPayload,
  GeometryToolPayload,
  LineArrowKind,
  LineArrowPayload,
  LineRouting,
  NumberLinePayload,
  ResourceObjectPayload,
  ShapePayload,
  StickerPayload,
  StrokePayload,
  TextAlign,
  TextDecoration,
  TextFontFamily,
  TextFontStyle,
  TextFontWeight,
  TextPayload,
  WhiteboardMathEquationPayload,
  WhiteboardObject,
  WhiteboardStyleMode,
} from "./schema";
import {
  presetFromStrokeDash,
  strokeDashFromPreset,
} from "@/whiteboard/konva/geometryUtils";
import type {
  KonvaToolSettings,
  StrokeDashPreset,
} from "@/whiteboard/konva/KonvaBoardCanvas";

export interface DerivedSelectionStyle {
  strokeColor: string;
  fillColor: string;
  textColor: string;
  strokeWidth: number;
  strokeDash: StrokeDashPreset;
  lineKind: LineArrowKind;
  lineRouting: LineRouting;
  styleMode: WhiteboardStyleMode;
  fontFamily: TextFontFamily;
  fontSize: number;
  fontWeight: TextFontWeight;
  fontStyle: TextFontStyle;
  textDecoration: TextDecoration;
  textAlign: TextAlign;
  supportsTypography: boolean;
  supportsUnderlineAndAlign: boolean;
  supportsFontSize: boolean;
  supportsFill: boolean;
  supportsStrokeWidth: boolean;
  supportsDash: boolean;
  supportsConnector: boolean;
  supportsSketchMode: boolean;
}

const TYPOGRAPHY_TYPES = new Set([
  "text",
  "shape",
  "diagram_node",
  "chart",
  "math_equation",
  "number_line",
  "geometry_tool",
  "english_tiles",
  "sticker",
]);

const UNDERLINE_ALIGN_TYPES = new Set(["text", "shape", "diagram_node"]);
const FONT_SIZE_TYPES = new Set([
  "text",
  "shape",
  "diagram_node",
  "math_equation",
]);
const FILL_TYPES = new Set([
  "shape",
  "text",
  "diagram_node",
  "math_equation",
  "number_line",
  "geometry_tool",
]);

/**
 * Single source of truth: derives the active display state for both
 * the Floating Context Ribbon and Right Inspector directly from canonical
 * `selectedObjects`, falling back to `toolSettings` only when nothing is selected.
 */
export function deriveSelectionStyle(
  selectedObjects: readonly WhiteboardObject[],
  toolSettings: KonvaToolSettings,
): DerivedSelectionStyle {
  const primary = selectedObjects[0] ?? null;

  if (!primary) {
    return {
      strokeColor: toolSettings.strokeColor,
      fillColor: toolSettings.fillColor,
      textColor: toolSettings.strokeColor,
      strokeWidth: toolSettings.strokeWidth,
      strokeDash: toolSettings.strokeDash,
      lineKind: toolSettings.lineKind,
      lineRouting: toolSettings.lineRouting,
      styleMode: toolSettings.styleMode,
      fontFamily: toolSettings.fontFamily,
      fontSize: toolSettings.fontSize,
      fontWeight: toolSettings.fontWeight,
      fontStyle: toolSettings.fontStyle,
      textDecoration: toolSettings.textDecoration,
      textAlign: toolSettings.textAlign,
      supportsTypography: true,
      supportsUnderlineAndAlign: true,
      supportsFontSize: true,
      supportsFill: true,
      supportsStrokeWidth: true,
      supportsDash: true,
      supportsConnector: false,
      supportsSketchMode: true,
    };
  }

  let strokeColor = toolSettings.strokeColor;
  let fillColor = toolSettings.fillColor;
  let textColor = toolSettings.strokeColor;
  let strokeWidth = toolSettings.strokeWidth;
  let strokeDash = toolSettings.strokeDash;
  let lineKind = toolSettings.lineKind;
  let lineRouting = toolSettings.lineRouting;
  let fontFamily: TextFontFamily = toolSettings.fontFamily;
  let fontSize = toolSettings.fontSize;
  let fontWeight: TextFontWeight = "normal";
  let fontStyle: TextFontStyle = "normal";
  let textDecoration: TextDecoration = "none";
  let textAlign: TextAlign = "left";

  switch (primary.type) {
    case "stroke": {
      const p = primary.payload as StrokePayload;
      strokeColor = p.color || strokeColor;
      strokeWidth = Math.max(1, Math.round((p.size || 4) / 1.4));
      break;
    }
    case "shape": {
      const p = primary.payload as ShapePayload;
      strokeColor = p.stroke || strokeColor;
      fillColor = p.fill || "transparent";
      textColor = p.label_color || "#F3F0E8";
      strokeWidth = p.stroke_width || 2;
      strokeDash = presetFromStrokeDash(p.dash);
      fontFamily = p.font_family ?? "Inter";
      fontSize = p.label_font_size || 18;
      fontWeight = p.font_weight ?? "normal";
      fontStyle = p.font_style ?? "normal";
      textDecoration = p.text_decoration ?? "none";
      textAlign = p.text_align ?? "center";
      break;
    }
    case "line_arrow": {
      const p = primary.payload as LineArrowPayload;
      strokeColor = p.stroke || strokeColor;
      strokeWidth = p.stroke_width || 3;
      strokeDash = presetFromStrokeDash(p.dash);
      lineKind = p.kind || "arrow";
      lineRouting = p.routing || "straight";
      break;
    }
    case "text": {
      const p = primary.payload as TextPayload;
      strokeColor = p.color || "#F3F0E8";
      textColor = p.color || "#F3F0E8";
      fillColor = p.background_color || "transparent";
      fontFamily = p.font_family || "Inter";
      fontSize = p.font_size || 22;
      fontWeight = p.font_weight || "normal";
      fontStyle = p.font_style || "normal";
      textDecoration = p.text_decoration ?? "none";
      textAlign = p.text_align || "left";
      break;
    }
    case "math_equation": {
      const p = primary.payload as WhiteboardMathEquationPayload;
      strokeColor = p.color || "#F3F0E8";
      textColor = p.color || "#F3F0E8";
      fillColor = p.background_color || "transparent";
      fontSize = p.font_size || 28;
      fontWeight = p.font_weight ?? "normal";
      fontStyle = p.font_style ?? "normal";
      break;
    }
    case "number_line": {
      const p = primary.payload as NumberLinePayload;
      strokeColor = p.color || "#F3F0E8";
      fillColor = p.accent_color || "#8FAF94";
      textColor = p.color || "#F3F0E8";
      fontFamily = p.font_family ?? "Inter";
      fontWeight = p.font_weight ?? "normal";
      fontStyle = p.font_style ?? "normal";
      break;
    }
    case "coordinate_plane": {
      const p = primary.payload as CoordinatePlanePayload;
      strokeColor = p.axis_color || "#D6C29F";
      break;
    }
    case "geometry_tool": {
      const p = primary.payload as GeometryToolPayload;
      strokeColor = p.stroke_color || "#D6C29F";
      fillColor = p.accent_color || "#8FAF94";
      fontFamily = p.font_family ?? "Inter";
      fontWeight = p.font_weight ?? "semibold";
      fontStyle = p.font_style ?? "normal";
      break;
    }
    case "diagram_node": {
      const p = primary.payload as DiagramNodePayload;
      strokeColor = p.stroke || "#8FAF94";
      fillColor = p.fill || "rgba(24, 31, 26, 0.92)";
      textColor = p.text_color || "#F3F0E8";
      fontFamily =
        p.font_family ?? (p.node_kind === "mind_root" ? "Fredoka" : "Inter");
      fontSize = p.font_size || (p.node_kind === "mind_root" ? 17 : 15);
      fontWeight = p.font_weight ?? "bold";
      fontStyle = p.font_style ?? "normal";
      textDecoration = p.text_decoration ?? "none";
      textAlign = p.text_align ?? "center";
      break;
    }
    case "chart": {
      const p = primary.payload as ChartPayload;
      strokeColor = p.text_color || "#F3F0E8";
      textColor = p.text_color || "#F3F0E8";
      fontFamily = p.font_family ?? "Fredoka";
      fontWeight = p.font_weight ?? "semibold";
      fontStyle = p.font_style ?? "normal";
      break;
    }
    case "english_tiles": {
      const p = primary.payload as EnglishTilesPayload;
      fontFamily = p.font_family ?? "Inter";
      fontWeight = p.font_weight ?? "semibold";
      fontStyle = p.font_style ?? "normal";
      break;
    }
    case "sticker": {
      const p = primary.payload as StickerPayload;
      strokeColor = p.accent_color || "#8FAF94";
      textColor = p.text_color || "#F3F0E8";
      fontFamily = p.font_family ?? "Fredoka";
      fontWeight = p.font_weight ?? "bold";
      fontStyle = p.font_style ?? "normal";
      break;
    }
    case "resource_object": {
      const p = primary.payload as ResourceObjectPayload;
      strokeColor = p.accent_color || "#D6C29F";
      break;
    }
  }

  return {
    strokeColor,
    fillColor,
    textColor,
    strokeWidth,
    strokeDash,
    lineKind,
    lineRouting,
    styleMode: primary.style_mode,
    fontFamily,
    fontSize,
    fontWeight,
    fontStyle,
    textDecoration,
    textAlign,
    supportsTypography: selectedObjects.some((o) => TYPOGRAPHY_TYPES.has(o.type)),
    supportsUnderlineAndAlign: selectedObjects.some((o) =>
      UNDERLINE_ALIGN_TYPES.has(o.type),
    ),
    supportsFontSize: selectedObjects.some((o) => FONT_SIZE_TYPES.has(o.type)),
    supportsFill: selectedObjects.some((o) => FILL_TYPES.has(o.type)),
    supportsStrokeWidth: selectedObjects.some(
      (o) =>
        o.type === "shape" || o.type === "line_arrow" || o.type === "stroke",
    ),
    supportsDash: selectedObjects.some(
      (o) => o.type === "shape" || o.type === "line_arrow",
    ),
    supportsConnector: selectedObjects.some((o) => o.type === "line_arrow"),
    supportsSketchMode: selectedObjects.some(
      (o) => o.type === "shape" || o.type === "line_arrow",
    ),
  };
}

export interface UniformStylePatch {
  strokeColor?: string;
  fillColor?: string;
  textColor?: string;
  strokeWidth?: number;
  strokeDash?: StrokeDashPreset;
  lineKind?: LineArrowKind;
  lineRouting?: LineRouting;
  styleMode?: WhiteboardStyleMode;
  fontFamily?: TextFontFamily;
  fontSize?: number;
  fontWeight?: TextFontWeight;
  fontStyle?: TextFontStyle;
  textDecoration?: TextDecoration;
  textAlign?: TextAlign;
}

/**
 * Applies a uniform visual/typography style update across any heterogeneous
 * selection of core and educational whiteboard objects cleanly and immutably.
 */
export function applyUniformStyleToObjects(
  selectedObjects: readonly WhiteboardObject[],
  patch: UniformStylePatch,
): WhiteboardObject[] {
  const updated: WhiteboardObject[] = [];

  for (const obj of selectedObjects) {
    if (obj.locked) continue;
    let nextObj: WhiteboardObject = obj;
    const basePayload = { ...(obj.payload as Record<string, unknown>) };
    let changed = false;

    if (patch.styleMode !== undefined && (obj.type === "shape" || obj.type === "line_arrow")) {
      nextObj = { ...nextObj, style_mode: patch.styleMode };
      changed = true;
    }

    if (patch.strokeColor !== undefined) {
      const hex = patch.strokeColor;
      switch (obj.type) {
        case "stroke":
          basePayload.color = hex;
          changed = true;
          break;
        case "shape":
        case "line_arrow":
        case "diagram_node":
          basePayload.stroke = hex;
          changed = true;
          break;
        case "text":
        case "math_equation":
        case "number_line":
          basePayload.color = hex;
          changed = true;
          break;
        case "coordinate_plane":
          basePayload.axis_color = hex;
          changed = true;
          break;
        case "geometry_tool":
          basePayload.stroke_color = hex;
          changed = true;
          break;
        case "chart":
          basePayload.text_color = hex;
          changed = true;
          break;
        case "sticker":
        case "resource_object":
          basePayload.accent_color = hex;
          changed = true;
          break;
      }
    }

    if (patch.fillColor !== undefined) {
      const hex = patch.fillColor;
      switch (obj.type) {
        case "shape":
        case "diagram_node":
          basePayload.fill = hex;
          changed = true;
          break;
        case "text":
        case "math_equation":
          basePayload.background_color = hex;
          changed = true;
          break;
        case "number_line":
        case "geometry_tool":
          if (hex !== "transparent") {
            basePayload.accent_color = hex;
            changed = true;
          }
          break;
      }
    }

    if (patch.textColor !== undefined) {
      const hex = patch.textColor;
      switch (obj.type) {
        case "text":
        case "math_equation":
        case "number_line":
          basePayload.color = hex;
          changed = true;
          break;
        case "shape":
          basePayload.label_color = hex;
          changed = true;
          break;
        case "diagram_node":
        case "chart":
        case "sticker":
          basePayload.text_color = hex;
          changed = true;
          break;
      }
    }

    if (patch.strokeWidth !== undefined) {
      if (obj.type === "shape" || obj.type === "line_arrow") {
        basePayload.stroke_width = patch.strokeWidth;
        changed = true;
      } else if (obj.type === "stroke") {
        basePayload.size = Math.max(2, patch.strokeWidth * 1.4);
        changed = true;
      }
    }

    if (patch.strokeDash !== undefined) {
      if (obj.type === "shape" || obj.type === "line_arrow") {
        basePayload.dash = strokeDashFromPreset(patch.strokeDash);
        changed = true;
      }
    }

    if (patch.lineRouting !== undefined && obj.type === "line_arrow") {
      basePayload.routing = patch.lineRouting;
      changed = true;
    }

    if (patch.lineKind !== undefined && obj.type === "line_arrow") {
      basePayload.kind = patch.lineKind;
      changed = true;
    }

    if (patch.fontFamily !== undefined && TYPOGRAPHY_TYPES.has(obj.type) && obj.type !== "math_equation") {
      basePayload.font_family = patch.fontFamily;
      changed = true;
    }

    if (patch.fontWeight !== undefined && TYPOGRAPHY_TYPES.has(obj.type)) {
      basePayload.font_weight = patch.fontWeight;
      changed = true;
    }

    if (patch.fontStyle !== undefined && TYPOGRAPHY_TYPES.has(obj.type)) {
      basePayload.font_style = patch.fontStyle;
      changed = true;
    }

    if (patch.textDecoration !== undefined && UNDERLINE_ALIGN_TYPES.has(obj.type)) {
      basePayload.text_decoration = patch.textDecoration;
      changed = true;
    }

    if (patch.textAlign !== undefined && UNDERLINE_ALIGN_TYPES.has(obj.type)) {
      basePayload.text_align = patch.textAlign;
      changed = true;
    }

    if (patch.fontSize !== undefined) {
      if (obj.type === "text" || obj.type === "math_equation" || obj.type === "diagram_node") {
        basePayload.font_size = patch.fontSize;
        changed = true;
      } else if (obj.type === "shape") {
        basePayload.label_font_size = patch.fontSize;
        changed = true;
      }
    }

    if (changed) {
      updated.push({ ...nextObj, payload: basePayload });
    }
  }

  return updated;
}
