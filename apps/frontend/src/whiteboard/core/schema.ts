import { generateKeyBetween, sortByOrderKey } from "./fractionalIndex";

export type WhiteboardStatus = "draft" | "published" | "archived";
export type WhiteboardDensityMode =
  | "early_learners"
  | "primary"
  | "middle"
  | "high_school";

export type WhiteboardTheme = "dark_slate" | "light_paper" | "chalkboard";
export type WhiteboardGrid =
  | "none"
  | "dot"
  | "square"
  | "ruled"
  | "coordinate";
export type WhiteboardTemplate =
  | "blank"
  | "math_grid"
  | "dot_grid"
  | "ruled_lines"
  | "coordinate_plane"
  | "storyboard_4";

export type WhiteboardStyleMode = "clean" | "sketch";

export type WhiteboardObjectType =
  | "stroke"
  | "shape"
  | "line_arrow"
  | "text"
  | "math_equation"
  | "number_line"
  | "coordinate_plane"
  | "geometry_tool"
  | "diagram_node"
  | "chart"
  | "english_tiles"
  | "sticker"
  | "resource_object"
  | "activity_object"
  | "assessment_ref";

export type ShapeKind =
  | "rectangle"
  | "rounded_rect"
  | "ellipse"
  | "triangle"
  | "diamond"
  | "star"
  | "speech_bubble";

export type LineArrowKind = "line" | "arrow" | "double_arrow";
export type StrokeToolKind = "pen" | "highlighter";
export type TextFontFamily = "Inter" | "Fredoka" | "JetBrains Mono";
export type TextFontWeight = "normal" | "medium" | "semibold" | "bold";
export type TextFontStyle = "normal" | "italic";
export type TextDecoration = "none" | "underline";
export type TextAlign = "left" | "center" | "right";
export type LineRouting = "straight" | "curved" | "elbow";
export type ConnectorPort = "auto" | "n" | "e" | "s" | "w";
export type CanvasMode = "infinite" | "frame";

export interface WhiteboardPageBackground {
  theme: WhiteboardTheme;
  grid: WhiteboardGrid;
  grid_size: number;
  template: WhiteboardTemplate;
  canvas_mode?: CanvasMode;
}

export interface WhiteboardGroup {
  id: string;
  name: string;
  object_ids: string[];
  locked: boolean;
}

export interface WhiteboardObjectPermissions {
  learner_can_move: boolean;
  learner_can_edit: boolean;
  learner_can_delete: boolean;
  teacher_only: boolean;
}

export interface StrokePayload {
  tool: StrokeToolKind;
  color: string;
  size: number;
  opacity: number;
  smoothing: number;
  thinning: number;
  streamline: number;
  points: number[][];
}

export interface ShapePayload {
  shape_kind: ShapeKind;
  fill: string;
  stroke: string;
  stroke_width: number;
  corner_radius: number;
  dash?: number[];
  rough_seed?: number;
  label?: string;
  label_color?: string;
  label_font_size?: number;
  font_family?: TextFontFamily;
  font_weight?: TextFontWeight;
  font_style?: TextFontStyle;
  text_decoration?: TextDecoration;
  text_align?: TextAlign;
}

export interface LineArrowPayload {
  kind: LineArrowKind;
  points: number[];
  stroke: string;
  stroke_width: number;
  dash?: number[];
  rough_seed?: number;
  label?: string;
  routing?: LineRouting;
  from_object_id?: string;
  to_object_id?: string;
  from_port?: ConnectorPort;
  to_port?: ConnectorPort;
}

export interface TextPayload {
  text: string;
  font_family: TextFontFamily;
  font_size: number;
  font_weight: TextFontWeight;
  font_style: TextFontStyle;
  text_decoration?: TextDecoration;
  text_align: TextAlign;
  color: string;
  background_color?: string;
  padding: number;
}

export interface WhiteboardMathEquationPayload {
  latex: string;
  display_mode: "block" | "inline";
  font_size: number;
  font_weight?: TextFontWeight;
  font_style?: TextFontStyle;
  color: string;
  background_color?: string;
  caption?: string;
}

export interface NumberLineMarker {
  id: string;
  value: number;
  label: string;
  color: string;
}

export interface NumberLineJump {
  id: string;
  from: number;
  to: number;
  label: string;
  color: string;
}

export interface NumberLinePayload {
  min: number;
  max: number;
  step: number;
  mode: "integers" | "fractions" | "decimals";
  denominator: number;
  color: string;
  accent_color: string;
  font_family?: TextFontFamily;
  font_weight?: TextFontWeight;
  font_style?: TextFontStyle;
  show_labels: boolean;
  markers: NumberLineMarker[];
  jumps: NumberLineJump[];
}

export interface CoordinatePoint {
  id: string;
  x: number;
  y: number;
  label: string;
  color: string;
}

export interface CoordinateFunction {
  id: string;
  expression: string;
  label: string;
  color: string;
  visible: boolean;
}

export interface CoordinatePlanePayload {
  x_min: number;
  x_max: number;
  y_min: number;
  y_max: number;
  grid_step: number;
  show_grid: boolean;
  show_labels: boolean;
  axis_color: string;
  grid_color: string;
  points: CoordinatePoint[];
  functions: CoordinateFunction[];
}

export type GeometryToolKind =
  | "ruler"
  | "protractor"
  | "polygon"
  | "fraction_bar";

export interface GeometryToolPayload {
  tool_kind: GeometryToolKind;
  units: "cm" | "in";
  length_units: number;
  angle_deg: number;
  vertices?: number[][];
  show_measurements: boolean;
  numerator: number;
  denominator: number;
  accent_color: string;
  stroke_color: string;
  font_family?: TextFontFamily;
  font_weight?: TextFontWeight;
  font_style?: TextFontStyle;
  label?: string;
}

export type DiagramNodeKind =
  | "process"
  | "decision"
  | "start_end"
  | "mind_root"
  | "mind_branch"
  | "callout";

export interface DiagramNodePayload {
  node_kind: DiagramNodeKind;
  title: string;
  subtitle?: string;
  fill: string;
  stroke: string;
  text_color: string;
  font_family?: TextFontFamily;
  font_size?: number;
  font_weight?: TextFontWeight;
  font_style?: TextFontStyle;
  text_decoration?: TextDecoration;
  text_align?: TextAlign;
}

export type ChartKind = "bar" | "line" | "pie";

export interface ChartDataPoint {
  label: string;
  value: number;
  color: string;
}

export interface ChartPayload {
  chart_kind: ChartKind;
  title: string;
  x_label?: string;
  y_label?: string;
  font_family?: TextFontFamily;
  font_weight?: TextFontWeight;
  font_style?: TextFontStyle;
  text_color?: string;
  show_values: boolean;
  show_legend: boolean;
  data: ChartDataPoint[];
}

export interface EnglishWordTile {
  id: string;
  text: string;
  pos: string;
  syllables: string[];
  highlighted: boolean;
}

export interface EnglishTilesPayload {
  sentence: string;
  mode: "grammar" | "syllables" | "both";
  show_pos_colors: boolean;
  speech_rate: number;
  font_family?: TextFontFamily;
  font_weight?: TextFontWeight;
  font_style?: TextFontStyle;
  tiles: EnglishWordTile[];
}

export type EducationalStickerId =
  | "owl_mentor"
  | "microscope"
  | "rocket"
  | "atom"
  | "book_stack"
  | "globe"
  | "trophy"
  | "lightbulb"
  | "compass"
  | "leaf_sprout"
  | "music_note"
  | "sun_beam"
  | "apple_fresh"
  | "dna_helix"
  | "pencil_hero"
  | "check_badge";

export interface StickerPayload {
  sticker_id: EducationalStickerId;
  label?: string;
  accent_color: string;
  font_family?: TextFontFamily;
  font_weight?: TextFontWeight;
  font_style?: TextFontStyle;
  text_color?: string;
  show_label: boolean;
}

export interface ResourceObjectPayload {
  resource_id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  caption?: string;
  presentation_cue?: string;
  accent_color?: string;
}

export interface ActivityObjectPayload {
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
  accent_color?: string;
  active_run_id?: string | null;
  config_snapshot?: Record<string, unknown>;
}

export type WhiteboardObjectPayload =
  | StrokePayload
  | ShapePayload
  | LineArrowPayload
  | TextPayload
  | WhiteboardMathEquationPayload
  | NumberLinePayload
  | CoordinatePlanePayload
  | GeometryToolPayload
  | DiagramNodePayload
  | ChartPayload
  | EnglishTilesPayload
  | StickerPayload
  | ResourceObjectPayload
  | ActivityObjectPayload
  | Record<string, unknown>;

export interface WhiteboardObject<
  P extends WhiteboardObjectPayload = WhiteboardObjectPayload,
> {
  id: string;
  type: WhiteboardObjectType;
  order_key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  locked: boolean;
  group_id?: string | null;
  style_mode: WhiteboardStyleMode;
  created_by?: string;
  permissions: WhiteboardObjectPermissions;
  field_clocks?: Record<string, string>;
  payload: P;
}

export interface WhiteboardPage {
  id: string;
  name: string;
  order_key: string;
  width: number;
  height: number;
  background: WhiteboardPageBackground;
  groups: WhiteboardGroup[];
  objects: WhiteboardObject[];
}

export interface WhiteboardDocument {
  schema_version: number;
  pages: WhiteboardPage[];
}

export const DEFAULT_PAGE_WIDTH = 1600;
export const DEFAULT_PAGE_HEIGHT = 1000;

export interface WhiteboardSurfacePalette {
  id: WhiteboardTheme;
  label: string;
  canvasFill: string;
  borderColor: string;
  gridColor: string;
  axisColor: string;
  defaultInk: string;
  defaultShapeStroke: string;
  defaultShapeFill: string;
}

/**
 * Isolated per-page canvas surface themes rendered strictly inside TutorGrid's dark studio chrome.
 */
export const WHITEBOARD_SURFACE_THEMES: Record<
  WhiteboardTheme,
  WhiteboardSurfacePalette
> = {
  dark_slate: {
    id: "dark_slate",
    label: "Dark Slate",
    canvasFill: "#141A16",
    borderColor: "rgba(243, 240, 232, 0.14)",
    gridColor: "rgba(166, 176, 168, 0.18)",
    axisColor: "rgba(214, 194, 159, 0.55)",
    defaultInk: "#F3F0E8",
    defaultShapeStroke: "#8FAF94",
    defaultShapeFill: "rgba(143, 175, 148, 0.14)",
  },
  light_paper: {
    id: "light_paper",
    label: "Warm Paper",
    canvasFill: "#FAF8F3",
    borderColor: "rgba(16, 25, 19, 0.14)",
    gridColor: "rgba(23, 32, 27, 0.11)",
    axisColor: "rgba(23, 32, 27, 0.58)",
    defaultInk: "#17201B",
    defaultShapeStroke: "#17603E",
    defaultShapeFill: "rgba(23, 96, 62, 0.12)",
  },
  chalkboard: {
    id: "chalkboard",
    label: "Chalkboard",
    canvasFill: "#1B2D24",
    borderColor: "rgba(214, 194, 159, 0.22)",
    gridColor: "rgba(243, 240, 232, 0.14)",
    axisColor: "rgba(214, 194, 159, 0.62)",
    defaultInk: "#F7F4EA",
    defaultShapeStroke: "#D6C29F",
    defaultShapeFill: "rgba(214, 194, 159, 0.14)",
  },
};

export const WHITEBOARD_COLOR_SWATCHES: readonly {
  name: string;
  hex: string;
}[] = [
  { name: "Parchment", hex: "#F3F0E8" },
  { name: "Pine Ink", hex: "#17201B" },
  { name: "Sage", hex: "#8FAF94" },
  { name: "Warm Sand", hex: "#D6C29F" },
  { name: "Terracotta", hex: "#D47A6A" },
  { name: "Sky Chalk", hex: "#7AAED6" },
  { name: "Amber", hex: "#E2B55A" },
  { name: "Plum", hex: "#B28EC7" },
];

export const WHITEBOARD_PAGE_TEMPLATES: readonly {
  id: WhiteboardTemplate;
  label: string;
  grid: WhiteboardGrid;
  description: string;
}[] = [
  {
    id: "blank",
    label: "Blank Canvas",
    grid: "none",
    description: "Clean open canvas for freeform teaching",
  },
  {
    id: "math_grid",
    label: "Math Graph Grid",
    grid: "square",
    description: "Crisp square grid for arithmetic and geometry",
  },
  {
    id: "dot_grid",
    label: "Dot Grid",
    grid: "dot",
    description: "Subtle dot matrix for diagrams and sketching",
  },
  {
    id: "ruled_lines",
    label: "Ruled Writing Lines",
    grid: "ruled",
    description: "Horizontal writing lines for ELA and handwriting",
  },
  {
    id: "coordinate_plane",
    label: "Coordinate Plane",
    grid: "coordinate",
    description: "Centered x/y axes with quadrant grid",
  },
  {
    id: "storyboard_4",
    label: "4-Panel Storyboard",
    grid: "none",
    description: "Four structured visual panels for sequencing",
  },
];

export function isLightCanvasTheme(theme: WhiteboardTheme): boolean {
  return theme === "light_paper";
}

const LIGHT_INK_HEXES = new Set(["#f3f0e8", "#f7f4ea", "#f3f6f4", "#ffffff", "#fff"]);
const DARK_INK_HEXES = new Set(["#17201b", "#101913", "#101411", "#0b100d", "#000000", "#000"]);

function flipMonochromeColor(
  color: string | undefined,
  toLightCanvas: boolean,
): string | undefined {
  if (!color) return color;
  const norm = color.trim().toLowerCase();
  if (toLightCanvas && LIGHT_INK_HEXES.has(norm)) {
    return WHITEBOARD_SURFACE_THEMES.light_paper.defaultInk;
  }
  if (!toLightCanvas && DARK_INK_HEXES.has(norm)) {
    return WHITEBOARD_SURFACE_THEMES.dark_slate.defaultInk;
  }
  return color;
}

/**
 * When a teacher switches a whiteboard page between a Dark surface (Dark Slate / Chalkboard)
 * and Warm Paper, flip monochrome ink/text/equation colors automatically so nothing vanishes.
 */
export function adaptObjectsForCanvasTheme(
  objects: readonly WhiteboardObject[],
  fromTheme: WhiteboardTheme,
  toTheme: WhiteboardTheme,
): WhiteboardObject[] {
  const fromLight = isLightCanvasTheme(fromTheme);
  const toLight = isLightCanvasTheme(toTheme);
  if (fromLight === toLight) return [];

  const changed: WhiteboardObject[] = [];
  for (const obj of objects) {
    let nextPayload: Record<string, unknown> | null = null;
    const raw = obj.payload as Record<string, unknown>;

    switch (obj.type) {
      case "stroke": {
        const sp = obj.payload as StrokePayload;
        if (sp.tool !== "highlighter") {
          const flipped = flipMonochromeColor(sp.color, toLight);
          if (flipped !== sp.color) nextPayload = { ...raw, color: flipped };
        }
        break;
      }
      case "text": {
        const tp = obj.payload as TextPayload;
        const flipped = flipMonochromeColor(tp.color, toLight);
        if (flipped !== tp.color) nextPayload = { ...raw, color: flipped };
        break;
      }
      case "shape": {
        const sp = obj.payload as ShapePayload;
        const flippedLabel = flipMonochromeColor(sp.label_color, toLight);
        const flippedStroke = flipMonochromeColor(sp.stroke, toLight);
        if (flippedLabel !== sp.label_color || flippedStroke !== sp.stroke) {
          nextPayload = { ...raw, label_color: flippedLabel, stroke: flippedStroke };
        }
        break;
      }
      case "line_arrow": {
        const lp = obj.payload as LineArrowPayload;
        const flipped = flipMonochromeColor(lp.stroke, toLight);
        if (flipped !== lp.stroke) nextPayload = { ...raw, stroke: flipped };
        break;
      }
      case "math_equation": {
        const mp = obj.payload as WhiteboardMathEquationPayload;
        const flipped = flipMonochromeColor(mp.color, toLight);
        const nextBg =
          mp.background_color === "rgba(24, 31, 26, 0.88)" && toLight
            ? "rgba(255, 255, 255, 0.94)"
            : mp.background_color === "rgba(255, 255, 255, 0.94)" && !toLight
              ? "rgba(24, 31, 26, 0.88)"
              : mp.background_color;
        if (flipped !== mp.color || nextBg !== mp.background_color) {
          nextPayload = { ...raw, color: flipped, background_color: nextBg };
        }
        break;
      }
      case "diagram_node": {
        const dp = obj.payload as DiagramNodePayload;
        const flippedText = flipMonochromeColor(dp.text_color, toLight);
        const flippedStroke = flipMonochromeColor(dp.stroke, toLight);
        if (flippedText !== dp.text_color || flippedStroke !== dp.stroke) {
          nextPayload = { ...raw, text_color: flippedText, stroke: flippedStroke };
        }
        break;
      }
      default:
        break;
    }

    if (nextPayload) {
      changed.push({ ...obj, payload: nextPayload });
    }
  }
  return changed;
}

export function createUuid(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  // RFC4122 v4 fallback for environments without crypto.randomUUID
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function defaultObjectPermissions(): WhiteboardObjectPermissions {
  return {
    learner_can_move: false,
    learner_can_edit: false,
    learner_can_delete: false,
    teacher_only: false,
  };
}

export function gridForTemplate(template: WhiteboardTemplate): WhiteboardGrid {
  const found = WHITEBOARD_PAGE_TEMPLATES.find((t) => t.id === template);
  return found ? found.grid : "none";
}

export function createWhiteboardPage(opts?: {
  name?: string;
  orderKey?: string;
  theme?: WhiteboardTheme;
  template?: WhiteboardTemplate;
  grid?: WhiteboardGrid;
}): WhiteboardPage {
  const theme = opts?.theme ?? "dark_slate";
  const template = opts?.template ?? "blank";
  const grid = opts?.grid ?? gridForTemplate(template);
  const palette = WHITEBOARD_SURFACE_THEMES[theme];

  const objects: WhiteboardObject[] = [];
  if (template === "storyboard_4") {
    const padX = 90;
    const padY = 90;
    const gap = 48;
    const panelW = (DEFAULT_PAGE_WIDTH - padX * 2 - gap) / 2;
    const panelH = (DEFAULT_PAGE_HEIGHT - padY * 2 - gap) / 2;
    let key: string | null = null;
    for (let idx = 0; idx < 4; idx++) {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      key = generateKeyBetween(key, null);
      objects.push({
        id: createUuid(),
        type: "shape",
        order_key: key,
        x: padX + col * (panelW + gap),
        y: padY + row * (panelH + gap),
        width: panelW,
        height: panelH,
        rotation: 0,
        opacity: 1,
        locked: false,
        style_mode: "clean",
        permissions: defaultObjectPermissions(),
        payload: {
          shape_kind: "rounded_rect",
          fill: "transparent",
          stroke: palette.defaultShapeStroke,
          stroke_width: 2,
          corner_radius: 16,
          rough_seed: 100 + idx,
          label: `Panel ${idx + 1}`,
          label_color: palette.defaultInk,
          label_font_size: 18,
        } satisfies ShapePayload,
      });
    }
  }

  return {
    id: createUuid(),
    name: opts?.name ?? "Page 1",
    order_key: opts?.orderKey ?? "a0",
    width: DEFAULT_PAGE_WIDTH,
    height: DEFAULT_PAGE_HEIGHT,
    background: {
      theme,
      grid,
      grid_size: 32,
      template,
      canvas_mode: "infinite",
    },
    groups: [],
    objects,
  };
}

export function createDefaultWhiteboardDocument(
  theme: WhiteboardTheme = "dark_slate",
  template: WhiteboardTemplate = "blank",
): WhiteboardDocument {
  return {
    schema_version: 1,
    pages: [createWhiteboardPage({ name: "Page 1", orderKey: "a0", theme, template })],
  };
}

export function getNextObjectOrderKey(page: WhiteboardPage): string {
  const sorted = sortByOrderKey(page.objects);
  const last = sorted.length > 0 ? sorted[sorted.length - 1].order_key : null;
  return generateKeyBetween(last, null);
}

export function clonePageWithFreshIDs(
  source: WhiteboardPage,
  name: string,
  orderKey: string,
): WhiteboardPage {
  const groupIdMap = new Map<string, string>();
  for (const g of source.groups) {
    groupIdMap.set(g.id, createUuid());
  }
  const objIdMap = new Map<string, string>();
  for (const o of source.objects) {
    objIdMap.set(o.id, createUuid());
  }

  return {
    ...source,
    id: createUuid(),
    name,
    order_key: orderKey,
    background: { ...source.background },
    groups: source.groups.map((g) => ({
      ...g,
      id: groupIdMap.get(g.id) ?? createUuid(),
      object_ids: g.object_ids
        .map((id) => objIdMap.get(id))
        .filter((id): id is string => Boolean(id)),
    })),
    objects: source.objects.map((o) => ({
      ...o,
      id: objIdMap.get(o.id) ?? createUuid(),
      group_id: o.group_id ? (groupIdMap.get(o.group_id) ?? null) : null,
      permissions: { ...o.permissions },
      payload: structuredClone(o.payload),
    })),
  };
}

export function cloneObjectsWithOffset(
  page: WhiteboardPage,
  sourceObjects: readonly WhiteboardObject[],
  dx = 28,
  dy = 28,
): WhiteboardObject[] {
  let cursor =
    sortByOrderKey(page.objects).at(-1)?.order_key ?? null;
  return sourceObjects.map((o) => {
    cursor = generateKeyBetween(cursor, null);
    return {
      ...o,
      id: createUuid(),
      order_key: cursor,
      x: o.x + dx,
      y: o.y + dy,
      locked: false,
      group_id: null,
      permissions: { ...o.permissions },
      payload: structuredClone(o.payload),
    };
  });
}
