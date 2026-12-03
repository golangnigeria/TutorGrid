import {
  createUuid,
  defaultObjectPermissions,
  getNextObjectOrderKey,
  isLightCanvasTheme,
  WHITEBOARD_SURFACE_THEMES,
  type ChartKind,
  type ChartPayload,
  type CoordinatePlanePayload,
  type DiagramNodeKind,
  type DiagramNodePayload,
  type EducationalStickerId,
  type EnglishTilesPayload,
  type GeometryToolKind,
  type GeometryToolPayload,
  type LineArrowPayload,
  type NumberLinePayload,
  type ResourceObjectPayload,
  type StickerPayload,
  type ActivityObjectPayload,
  type WhiteboardMathEquationPayload,
  type WhiteboardObject,
  type WhiteboardPage,
} from "@/whiteboard/core/schema";
import { analyzeEnglishSentence } from "./englishAnalyzer";

export interface StickerCatalogItem {
  id: EducationalStickerId;
  label: string;
  emoji: string;
  category: "science" | "math" | "reading" | "praise";
  accent: string;
}

/**
 * Curated MIT Fluent-inspired educational sticker catalog (Pre-K–12).
 * Uses crisp vector badges + accessible Fluent/Unicode symbols (zero Sparkle/magic-wand icons).
 */
export const EDUCATIONAL_STICKER_CATALOG: readonly StickerCatalogItem[] = [
  { id: "owl_mentor", label: "Wise Owl", emoji: "🦉", category: "reading", accent: "#D6C29F" },
  { id: "book_stack", label: "Reading Time", emoji: "📚", category: "reading", accent: "#8FAF94" },
  { id: "pencil_hero", label: "Write It Out", emoji: "✏️", category: "reading", accent: "#E2B55A" },
  { id: "microscope", label: "Lab Check", emoji: "🔬", category: "science", accent: "#7AAED6" },
  { id: "atom", label: "Physics & Chem", emoji: "⚛️", category: "science", accent: "#8FAF94" },
  { id: "dna_helix", label: "Biology", emoji: "🧬", category: "science", accent: "#B28EC7" },
  { id: "rocket", label: "Launch Idea", emoji: "🚀", category: "science", accent: "#D47A6A" },
  { id: "globe", label: "World Geography", emoji: "🌍", category: "science", accent: "#7AAED6" },
  { id: "leaf_sprout", label: "Growth", emoji: "🌱", category: "science", accent: "#8FAF94" },
  { id: "sun_beam", label: "Solar Energy", emoji: "☀️", category: "science", accent: "#E2B55A" },
  { id: "compass", label: "Geometry", emoji: "🧭", category: "math", accent: "#D6C29F" },
  { id: "lightbulb", label: "Key Insight", emoji: "💡", category: "praise", accent: "#E2B55A" },
  { id: "trophy", label: "Great Work", emoji: "🏆", category: "praise", accent: "#D6C29F" },
  { id: "check_badge", label: "Verified", emoji: "✅", category: "praise", accent: "#8FAF94" },
  { id: "apple_fresh", label: "Warm-Up", emoji: "🍎", category: "praise", accent: "#D47A6A" },
  { id: "music_note", label: "Rhythm", emoji: "🎵", category: "reading", accent: "#B28EC7" },
];

export function createMathEquationObject(
  page: WhiteboardPage,
  x: number,
  y: number,
  latex = "y = mx + b",
): WhiteboardObject<WhiteboardMathEquationPayload> {
  const isLight = isLightCanvasTheme(page.background.theme);
  return {
    id: createUuid(),
    type: "math_equation",
    order_key: getNextObjectOrderKey(page),
    x,
    y,
    width: 300,
    height: 100,
    rotation: 0,
    opacity: 1,
    locked: false,
    style_mode: "clean",
    permissions: defaultObjectPermissions(),
    payload: {
      latex,
      display_mode: "block",
      font_size: 28,
      color: WHITEBOARD_SURFACE_THEMES[page.background.theme].defaultInk,
      background_color: isLight
        ? "rgba(255, 255, 255, 0.94)"
        : "rgba(24, 31, 26, 0.88)",
      caption: "",
    },
  };
}

export function createNumberLineObject(
  page: WhiteboardPage,
  x: number,
  y: number,
  mode: "integers" | "fractions" | "decimals" = "integers",
): WhiteboardObject<NumberLinePayload> {
  const isFrac = mode === "fractions";
  return {
    id: createUuid(),
    type: "number_line",
    order_key: getNextObjectOrderKey(page),
    x,
    y,
    width: 560,
    height: 140,
    rotation: 0,
    opacity: 1,
    locked: false,
    style_mode: "clean",
    permissions: defaultObjectPermissions(),
    payload: {
      min: isFrac ? 0 : -5,
      max: isFrac ? 2 : 5,
      step: isFrac ? 0.25 : 1,
      mode,
      denominator: 4,
      color: "#F3F0E8",
      accent_color: "#8FAF94",
      show_labels: true,
      markers: [
        {
          id: createUuid(),
          value: isFrac ? 0.75 : 2,
          label: isFrac ? "3/4" : "A",
          color: "#D6C29F",
        },
      ],
      jumps: [
        {
          id: createUuid(),
          from: isFrac ? 0 : -1,
          to: isFrac ? 0.75 : 2,
          label: isFrac ? "+3/4" : "+3",
          color: "#8FAF94",
        },
      ],
    },
  };
}

export function createCoordinatePlaneObject(
  page: WhiteboardPage,
  x: number,
  y: number,
): WhiteboardObject<CoordinatePlanePayload> {
  return {
    id: createUuid(),
    type: "coordinate_plane",
    order_key: getNextObjectOrderKey(page),
    x,
    y,
    width: 400,
    height: 400,
    rotation: 0,
    opacity: 1,
    locked: false,
    style_mode: "clean",
    permissions: defaultObjectPermissions(),
    payload: {
      x_min: -6,
      x_max: 6,
      y_min: -6,
      y_max: 6,
      grid_step: 1,
      show_grid: true,
      show_labels: true,
      axis_color: "#D6C29F",
      grid_color: "rgba(166, 176, 168, 0.22)",
      points: [
        { id: createUuid(), x: 2, y: 3, label: "(2, 3)", color: "#D6C29F" },
      ],
      functions: [
        {
          id: createUuid(),
          expression: "0.5*x + 1",
          label: "y = 0.5x + 1",
          color: "#8FAF94",
          visible: true,
        },
      ],
    },
  };
}

export function createGeometryToolObject(
  page: WhiteboardPage,
  x: number,
  y: number,
  toolKind: GeometryToolKind,
): WhiteboardObject<GeometryToolPayload> {
  const dims: Record<GeometryToolKind, { w: number; h: number }> = {
    ruler: { w: 460, h: 76 },
    protractor: { w: 300, h: 170 },
    polygon: { w: 300, h: 240 },
    fraction_bar: { w: 360, h: 96 },
  };
  const { w, h } = dims[toolKind];
  return {
    id: createUuid(),
    type: "geometry_tool",
    order_key: getNextObjectOrderKey(page),
    x,
    y,
    width: w,
    height: h,
    rotation: 0,
    opacity: 1,
    locked: false,
    style_mode: "clean",
    permissions: defaultObjectPermissions(),
    payload: {
      tool_kind: toolKind,
      units: "cm",
      length_units: 15,
      angle_deg: 55,
      vertices:
        toolKind === "polygon"
          ? [
              [0.5, 0.12],
              [0.88, 0.86],
              [0.12, 0.86],
            ]
          : undefined,
      show_measurements: true,
      numerator: 3,
      denominator: 5,
      accent_color: "#8FAF94",
      stroke_color: "#F3F0E8",
      label:
        toolKind === "fraction_bar"
          ? "3/5"
          : toolKind === "polygon"
            ? "Triangle"
            : "",
    },
  };
}

export function createDiagramNodeObject(
  page: WhiteboardPage,
  x: number,
  y: number,
  nodeKind: DiagramNodeKind = "process",
): WhiteboardObject<DiagramNodePayload> {
  const defaults: Record<DiagramNodeKind, { title: string; stroke: string; w: number; h: number }> = {
    start_end: { title: "Start / Goal", stroke: "#8FAF94", w: 200, h: 74 },
    process: { title: "Process Step", stroke: "#D6C29F", w: 210, h: 86 },
    decision: { title: "Decision?", stroke: "#E2B55A", w: 210, h: 120 },
    mind_root: { title: "Central Idea", stroke: "#8FAF94", w: 220, h: 86 },
    mind_branch: { title: "Supporting Branch", stroke: "#7AAED6", w: 200, h: 74 },
    callout: { title: "Key Observation", stroke: "#B28EC7", w: 220, h: 90 },
  };
  const cfg = defaults[nodeKind];
  return {
    id: createUuid(),
    type: "diagram_node",
    order_key: getNextObjectOrderKey(page),
    x,
    y,
    width: cfg.w,
    height: cfg.h,
    rotation: 0,
    opacity: 1,
    locked: false,
    style_mode: "clean",
    permissions: defaultObjectPermissions(),
    payload: {
      node_kind: nodeKind,
      title: cfg.title,
      subtitle: "",
      fill: "rgba(24, 31, 26, 0.92)",
      stroke: cfg.stroke,
      text_color: "#F3F0E8",
    },
  };
}

export function createSnapBoundConnector(
  page: WhiteboardPage,
  fromObj: WhiteboardObject,
  toObj: WhiteboardObject,
  stroke = "#8FAF94",
): WhiteboardObject<LineArrowPayload> {
  const ax = fromObj.x + fromObj.width / 2;
  const ay = fromObj.y + fromObj.height / 2;
  const bx = toObj.x + toObj.width / 2;
  const by = toObj.y + toObj.height / 2;
  const pad = 12;
  const minX = Math.min(ax, bx) - pad;
  const minY = Math.min(ay, by) - pad;
  return {
    id: createUuid(),
    type: "line_arrow",
    order_key: getNextObjectOrderKey(page),
    x: minX,
    y: minY,
    width: Math.max(24, Math.abs(bx - ax) + pad * 2),
    height: Math.max(24, Math.abs(by - ay) + pad * 2),
    rotation: 0,
    opacity: 1,
    locked: false,
    style_mode: "clean",
    permissions: defaultObjectPermissions(),
    payload: {
      kind: "arrow",
      points: [ax - minX, ay - minY, bx - minX, by - minY],
      stroke,
      stroke_width: 3,
      from_object_id: fromObj.id,
      to_object_id: toObj.id,
    },
  };
}

export function createChartObject(
  page: WhiteboardPage,
  x: number,
  y: number,
  chartKind: ChartKind = "bar",
): WhiteboardObject<ChartPayload> {
  return {
    id: createUuid(),
    type: "chart",
    order_key: getNextObjectOrderKey(page),
    x,
    y,
    width: 380,
    height: 260,
    rotation: 0,
    opacity: 1,
    locked: false,
    style_mode: "clean",
    permissions: defaultObjectPermissions(),
    payload: {
      chart_kind: chartKind,
      title:
        chartKind === "pie"
          ? "Class Survey Share"
          : chartKind === "line"
            ? "Temperature Trend"
            : "Weekly Reading Pages",
      x_label: "Category",
      y_label: "Value",
      show_values: true,
      show_legend: chartKind === "pie",
      data: [
        { label: "Mon", value: 18, color: "#8FAF94" },
        { label: "Tue", value: 26, color: "#D6C29F" },
        { label: "Wed", value: 22, color: "#7AAED6" },
        { label: "Thu", value: 34, color: "#E2B55A" },
      ],
    },
  };
}

export function createEnglishTilesObject(
  page: WhiteboardPage,
  x: number,
  y: number,
  sentence = "The curious owl reads quickly.",
): WhiteboardObject<EnglishTilesPayload> {
  return {
    id: createUuid(),
    type: "english_tiles",
    order_key: getNextObjectOrderKey(page),
    x,
    y,
    width: 540,
    height: 148,
    rotation: 0,
    opacity: 1,
    locked: false,
    style_mode: "clean",
    permissions: defaultObjectPermissions(),
    payload: {
      sentence,
      mode: "both",
      show_pos_colors: true,
      speech_rate: 0.95,
      tiles: analyzeEnglishSentence(sentence),
    },
  };
}

export function createStickerObject(
  page: WhiteboardPage,
  x: number,
  y: number,
  stickerId: EducationalStickerId = "owl_mentor",
): WhiteboardObject<StickerPayload> {
  const item =
    EDUCATIONAL_STICKER_CATALOG.find((s) => s.id === stickerId) ??
    EDUCATIONAL_STICKER_CATALOG[0];
  return {
    id: createUuid(),
    type: "sticker",
    order_key: getNextObjectOrderKey(page),
    x,
    y,
    width: 132,
    height: 132,
    rotation: 0,
    opacity: 1,
    locked: false,
    style_mode: "clean",
    permissions: defaultObjectPermissions(),
    payload: {
      sticker_id: item.id,
      label: item.label,
      accent_color: item.accent,
      show_label: true,
    },
  };
}

export function createResourceObject(
  page: WhiteboardPage,
  x: number,
  y: number,
  resource: {
    id: string;
    filename: string;
    content_type: string;
    size_bytes: number;
  },
  caption = "",
): WhiteboardObject<ResourceObjectPayload> {
  return {
    id: createUuid(),
    type: "resource_object",
    order_key: getNextObjectOrderKey(page),
    x,
    y,
    width: 340,
    height: 124,
    rotation: 0,
    opacity: 1,
    locked: false,
    style_mode: "clean",
    permissions: defaultObjectPermissions(),
    payload: {
      resource_id: resource.id,
      filename: resource.filename,
      content_type: resource.content_type,
      size_bytes: resource.size_bytes,
      caption,
      presentation_cue: "",
      accent_color: "#D6C29F",
    },
  };
}

export function createActivityObject(
  page: WhiteboardPage,
  x: number,
  y: number,
  input: {
    activity_id: string;
    activity_version_id?: string | null;
    activity_type:
      | "quick_quiz"
      | "sort_match"
      | "fill_blank"
      | "memory_match"
      | "diagram_label";
    title: string;
    instructions?: string;
    active_run_id?: string | null;
    config_snapshot?: Record<string, unknown>;
  },
): WhiteboardObject<ActivityObjectPayload> {
  const isWideCanvas =
    input.activity_type === "sort_match" ||
    input.activity_type === "memory_match" ||
    input.activity_type === "diagram_label";
  return {
    id: createUuid(),
    type: "activity_object",
    order_key: getNextObjectOrderKey(page),
    x,
    y,
    width: isWideCanvas ? 640 : 480,
    height: isWideCanvas ? 440 : 380,
    rotation: 0,
    opacity: 1,
    locked: false,
    style_mode: "clean",
    permissions: defaultObjectPermissions(),
    payload: {
      activity_id: input.activity_id,
      activity_version_id: input.activity_version_id ?? null,
      activity_type: input.activity_type,
      title: input.title,
      instructions: input.instructions ?? "",
      accent_color: isWideCanvas ? "#D6C29F" : "#8FAF94",
      active_run_id: input.active_run_id ?? null,
      config_snapshot: input.config_snapshot,
    },
  };
}
