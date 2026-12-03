import getStroke from "perfect-freehand";
import rough from "roughjs";
import type { Drawable, OpSet } from "roughjs/bin/core";
import type { WhiteboardRendererCapabilities } from "@/whiteboard/core/adapter";
import type {
  ConnectorPort,
  LineArrowPayload,
  LineRouting,
  ShapeKind,
  ShapePayload,
  StrokePayload,
  TextFontFamily,
  TextFontStyle,
  TextFontWeight,
  WhiteboardObject,
} from "@/whiteboard/core/schema";

export const KONVA_RENDERER_CAPABILITIES: WhiteboardRendererCapabilities = {
  rendererId: "whiteboard-konva",
  supportsFreehandPressure: true,
  supportsRoughSketchMode: true,
  supportsCameraSyncedDomOverlay: true,
  supportsMultiSelectTransform: true,
  maxRecommendedObjectsPerPage: 1000,
};

const roughGenerator = rough.generator();

function average(a: number, b: number): number {
  return (a + b) / 2;
}

/**
 * Shared typography helpers ensuring unified font styling across Konva nodes,
 * Canvas2D educational primitives, and DOM overlay cards.
 */
export function resolveFontFamilyCss(family?: TextFontFamily): string {
  if (family === "Fredoka") return '"Plus Jakarta Sans", Inter, sans-serif';
  if (family === "JetBrains Mono") {
    return '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
  }
  return "Inter, sans-serif";
}

export function resolveKonvaFontStyle(
  weight?: TextFontWeight,
  style?: TextFontStyle,
): string {
  const isBold = weight === "bold" || weight === "semibold";
  const isItalic = style === "italic";
  if (isBold && isItalic) return "italic bold";
  if (isBold) return "bold";
  if (isItalic) return "italic";
  return "normal";
}

export function resolveCanvas2DFont(opts: {
  sizePx: number;
  family?: TextFontFamily;
  weight?: TextFontWeight;
  style?: TextFontStyle;
}): string {
  const stylePart = opts.style === "italic" ? "italic " : "";
  const weightPart =
    opts.weight === "bold"
      ? "700 "
      : opts.weight === "semibold"
        ? "600 "
        : opts.weight === "medium"
          ? "500 "
          : "400 ";
  return `${stylePart}${weightPart}${Math.round(opts.sizePx)}px ${resolveFontFamilyCss(opts.family)}`;
}

export function strokeDashFromPreset(
  preset: "solid" | "dashed" | "dotted",
): number[] | undefined {
  if (preset === "dashed") return [10, 7];
  if (preset === "dotted") return [3, 6];
  return undefined;
}

export function presetFromStrokeDash(
  dash?: number[],
): "solid" | "dashed" | "dotted" {
  if (!dash || dash.length === 0) return "solid";
  return dash[0] <= 4 ? "dotted" : "dashed";
}

/**
 * Converts a perfect-freehand outline polygon into a smooth closed SVG path string.
 */
export function getSvgPathFromStroke(points: number[][], closed = true): string {
  const len = points.length;
  if (len === 0) return "";
  if (len === 1) {
    const [x, y] = points[0];
    return `M ${x.toFixed(2)} ${y.toFixed(2)} m -1,0 a 1,1 0 1,0 2,0 a 1,1 0 1,0 -2,0 Z`;
  }

  let a = points[0];
  let b = points[1];
  const c = points[2];

  if (len === 2) {
    return `M ${a[0].toFixed(2)} ${a[1].toFixed(2)} L ${b[0].toFixed(2)} ${b[1].toFixed(2)} ${closed ? "Z" : ""}`;
  }

  let result = `M${a[0].toFixed(2)},${a[1].toFixed(2)} Q${b[0].toFixed(2)},${b[1].toFixed(2)} ${average(b[0], c[0]).toFixed(2)},${average(b[1], c[1]).toFixed(2)} T`;

  for (let i = 2, max = len - 1; i < max; i++) {
    a = points[i];
    b = points[i + 1];
    result += `${average(a[0], b[0]).toFixed(2)},${average(a[1], b[1]).toFixed(2)} `;
  }

  if (closed) {
    result += "Z";
  }
  return result;
}

/**
 * Computes the perfect-freehand filled polygon SVG path for a canonical StrokePayload.
 */
export function buildFreehandSvgPath(payload: StrokePayload): string {
  if (!payload.points || payload.points.length === 0) return "";
  const isHighlighter = payload.tool === "highlighter";
  const outline = getStroke(payload.points, {
    size: payload.size,
    thinning: isHighlighter ? 0 : payload.thinning ?? 0.55,
    smoothing: payload.smoothing ?? 0.55,
    streamline: payload.streamline ?? 0.55,
    simulatePressure: !isHighlighter,
    start: { taper: isHighlighter ? 0 : 8, cap: true },
    end: { taper: isHighlighter ? 0 : 8, cap: true },
  });
  return getSvgPathFromStroke(outline, true);
}

/**
 * Computes tight bounding box and relative points so a stroke behaves like any transformable object.
 */
export function normalizeStrokePoints(rawPoints: number[][], padding = 8): {
  x: number;
  y: number;
  width: number;
  height: number;
  points: number[][];
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of rawPoints) {
    if (pt[0] < minX) minX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] > maxY) maxY = pt[1];
  }
  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: 16, height: 16, points: [[8, 8, 0.5]] };
  }
  const ox = minX - padding;
  const oy = minY - padding;
  const width = Math.max(16, maxX - minX + padding * 2);
  const height = Math.max(16, maxY - minY + padding * 2);
  const points = rawPoints.map((pt) =>
    pt.length >= 3
      ? [Number((pt[0] - ox).toFixed(2)), Number((pt[1] - oy).toFixed(2)), Number(pt[2].toFixed(3))]
      : [Number((pt[0] - ox).toFixed(2)), Number((pt[1] - oy).toFixed(2))],
  );
  return { x: ox, y: oy, width, height, points };
}

/**
 * Generates crisp clean-mode SVG paths for non-rectangular canonical shapes.
 */
export function buildCleanShapeSvgPath(
  kind: ShapeKind,
  width: number,
  height: number,
): string {
  const w = Math.max(4, width);
  const h = Math.max(4, height);

  switch (kind) {
    case "triangle":
      return `M ${(w / 2).toFixed(2)} 0 L ${w.toFixed(2)} ${h.toFixed(2)} L 0 ${h.toFixed(2)} Z`;

    case "diamond":
      return `M ${(w / 2).toFixed(2)} 0 L ${w.toFixed(2)} ${(h / 2).toFixed(2)} L ${(w / 2).toFixed(2)} ${h.toFixed(2)} L 0 ${(h / 2).toFixed(2)} Z`;

    case "star": {
      const cx = w / 2;
      const cy = h / 2;
      const outerRx = w / 2;
      const outerRy = h / 2;
      const innerRx = outerRx * 0.42;
      const innerRy = outerRy * 0.42;
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const rx = i % 2 === 0 ? outerRx : innerRx;
        const ry = i % 2 === 0 ? outerRy : innerRy;
        const px = cx + Math.cos(angle) * rx;
        const py = cy + Math.sin(angle) * ry;
        pts.push(`${i === 0 ? "M" : "L"} ${px.toFixed(2)} ${py.toFixed(2)}`);
      }
      return `${pts.join(" ")} Z`;
    }

    case "speech_bubble": {
      const bodyH = h * 0.78;
      const r = Math.min(18, w * 0.16, bodyH * 0.25);
      const tailX1 = w * 0.22;
      const tailX2 = w * 0.36;
      const tailTipX = w * 0.14;
      return [
        `M ${r} 0`,
        `L ${w - r} 0`,
        `Q ${w} 0 ${w} ${r}`,
        `L ${w} ${bodyH - r}`,
        `Q ${w} ${bodyH} ${w - r} ${bodyH}`,
        `L ${tailX2} ${bodyH}`,
        `L ${tailTipX} ${h}`,
        `L ${tailX1} ${bodyH}`,
        `L ${r} ${bodyH}`,
        `Q 0 ${bodyH} 0 ${bodyH - r}`,
        `L 0 ${r}`,
        `Q 0 0 ${r} 0`,
        "Z",
      ].join(" ");
    }

    default:
      return `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`;
  }
}

function portDirectionVector(
  port: ConnectorPort | undefined,
  dx: number,
  dy: number,
  isTarget: boolean,
): [number, number] {
  if (port === "n") return [0, -1];
  if (port === "s") return [0, 1];
  if (port === "w") return [-1, 0];
  if (port === "e") return [1, 0];
  const sign = isTarget ? -1 : 1;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return [(dx >= 0 ? 1 : -1) * sign, 0];
  }
  return [0, (dy >= 0 ? 1 : -1) * sign];
}

function buildArrowHeadTrianglePath(
  tipX: number,
  tipY: number,
  fromX: number,
  fromY: number,
  strokeWidth: number,
): string {
  const angle = Math.atan2(tipY - fromY, tipX - fromX);
  const headLen = Math.max(11, strokeWidth * 4.1);
  const spread = Math.PI / 6.2;
  const lx = tipX - headLen * Math.cos(angle - spread);
  const ly = tipY - headLen * Math.sin(angle - spread);
  const rx = tipX - headLen * Math.cos(angle + spread);
  const ry = tipY - headLen * Math.sin(angle + spread);
  return `M ${tipX.toFixed(2)} ${tipY.toFixed(2)} L ${lx.toFixed(2)} ${ly.toFixed(2)} L ${rx.toFixed(2)} ${ry.toFixed(2)} Z`;
}

export interface ConnectorGeometry {
  routing: LineRouting;
  curveSvgPath: string;
  elbowPoints: number[];
  endArrowPath: string;
  startArrowPath: string;
  endTangentFrom: [number, number];
  startTangentFrom: [number, number];
}

/**
 * Computes straight, smooth cubic Bezier curved, or orthogonal elbow connector geometry
 * with tangent-aligned arrowheads for clean and sketch rendering.
 */
export function buildConnectorGeometry(payload: LineArrowPayload): ConnectorGeometry {
  const pts = payload.points;
  const routing: LineRouting = payload.routing ?? "straight";
  if (pts.length < 4) {
    return {
      routing,
      curveSvgPath: "",
      elbowPoints: pts,
      endArrowPath: "",
      startArrowPath: "",
      endTangentFrom: [0, 0],
      startTangentFrom: [0, 0],
    };
  }

  const x1 = pts[0];
  const y1 = pts[1];
  const x2 = pts[pts.length - 2];
  const y2 = pts[pts.length - 1];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const sw = Math.max(1.5, payload.stroke_width || 3);

  // Curved Bezier
  const [d1x, d1y] = portDirectionVector(payload.from_port, dx, dy, false);
  const [d2x, d2y] = portDirectionVector(payload.to_port, dx, dy, true);
  const handleLen = Math.min(180, Math.max(36, dist * 0.42));
  const cx1 = x1 + d1x * handleLen;
  const cy1 = y1 + d1y * handleLen;
  const cx2 = x2 + d2x * handleLen;
  const cy2 = y2 + d2y * handleLen;
  const curveSvgPath = `M ${x1.toFixed(2)} ${y1.toFixed(2)} C ${cx1.toFixed(2)} ${cy1.toFixed(2)}, ${cx2.toFixed(2)} ${cy2.toFixed(2)}, ${x2.toFixed(2)} ${y2.toFixed(2)}`;

  // Orthogonal Elbow polyline
  const preferHoriz =
    payload.from_port === "e" ||
    payload.from_port === "w" ||
    (!payload.from_port && Math.abs(dx) >= Math.abs(dy));
  let elbowPoints: number[];
  if (preferHoriz) {
    const midX = (x1 + x2) / 2;
    elbowPoints = [x1, y1, midX, y1, midX, y2, x2, y2];
  } else {
    const midY = (y1 + y2) / 2;
    elbowPoints = [x1, y1, x1, midY, x2, midY, x2, y2];
  }

  // Tangents for accurate arrowhead alignment
  let endTangentFrom: [number, number] = [x1, y1];
  let startTangentFrom: [number, number] = [x2, y2];
  if (routing === "curved") {
    endTangentFrom =
      Math.hypot(x2 - cx2, y2 - cy2) > 1 ? [cx2, cy2] : [x1, y1];
    startTangentFrom =
      Math.hypot(x1 - cx1, y1 - cy1) > 1 ? [cx1, cy1] : [x2, y2];
  } else if (routing === "elbow") {
    const px = elbowPoints[elbowPoints.length - 4];
    const py = elbowPoints[elbowPoints.length - 3];
    endTangentFrom = Math.hypot(x2 - px, y2 - py) > 0.5 ? [px, py] : [x1, y1];
    const sx = elbowPoints[2];
    const sy = elbowPoints[3];
    startTangentFrom = Math.hypot(x1 - sx, y1 - sy) > 0.5 ? [sx, sy] : [x2, y2];
  }

  const endArrowPath =
    payload.kind === "arrow" || payload.kind === "double_arrow"
      ? buildArrowHeadTrianglePath(
          x2,
          y2,
          endTangentFrom[0],
          endTangentFrom[1],
          sw,
        )
      : "";
  const startArrowPath =
    payload.kind === "double_arrow"
      ? buildArrowHeadTrianglePath(
          x1,
          y1,
          startTangentFrom[0],
          startTangentFrom[1],
          sw,
        )
      : "";

  return {
    routing,
    curveSvgPath,
    elbowPoints,
    endArrowPath,
    startArrowPath,
    endTangentFrom,
    startTangentFrom,
  };
}

function opSetToSvgPath(set: OpSet): string {
  const parts: string[] = [];
  for (const op of set.ops) {
    const d = op.data;
    switch (op.op) {
      case "move":
        parts.push(`M ${d[0].toFixed(2)} ${d[1].toFixed(2)}`);
        break;
      case "lineTo":
        parts.push(`L ${d[0].toFixed(2)} ${d[1].toFixed(2)}`);
        break;
      case "bcurveTo":
        parts.push(
          `C ${d[0].toFixed(2)} ${d[1].toFixed(2)}, ${d[2].toFixed(2)} ${d[3].toFixed(2)}, ${d[4].toFixed(2)} ${d[5].toFixed(2)}`,
        );
        break;
    }
  }
  return parts.join(" ");
}

function drawableToPaths(drawable: Drawable): {
  fillPaths: string[];
  strokePaths: string[];
} {
  const fillPaths: string[] = [];
  const strokePaths: string[] = [];
  for (const set of drawable.sets) {
    const d = opSetToSvgPath(set);
    if (!d) continue;
    if (set.type === "fillPath" || set.type === "fillSketch") {
      fillPaths.push(d);
    } else {
      strokePaths.push(d);
    }
  }
  return { fillPaths, strokePaths };
}

/**
 * Uses RoughJS (MIT) to produce deterministic hand-drawn / storybook SVG paths for Sketch mode.
 */
export function buildRoughShapePaths(
  width: number,
  height: number,
  payload: ShapePayload,
): { fillPaths: string[]; strokePaths: string[] } {
  const w = Math.max(8, width);
  const h = Math.max(8, height);
  const hasFill =
    Boolean(payload.fill) &&
    payload.fill !== "transparent" &&
    payload.fill !== "none";
  const opts = {
    seed: payload.rough_seed || 42,
    roughness: 1.5,
    bowing: 1.2,
    stroke: payload.stroke || "#8FAF94",
    strokeWidth: Math.max(1, payload.stroke_width || 2),
    fill: hasFill ? payload.fill : undefined,
    fillStyle: "hachure" as const,
    hachureGap: 8,
  };

  let drawable: Drawable;
  switch (payload.shape_kind) {
    case "ellipse":
      drawable = roughGenerator.ellipse(w / 2, h / 2, w, h, opts);
      break;
    case "triangle":
      drawable = roughGenerator.polygon(
        [
          [w / 2, 0],
          [w, h],
          [0, h],
        ],
        opts,
      );
      break;
    case "diamond":
      drawable = roughGenerator.polygon(
        [
          [w / 2, 0],
          [w, h / 2],
          [w / 2, h],
          [0, h / 2],
        ],
        opts,
      );
      break;
    case "star":
    case "speech_bubble":
      drawable = roughGenerator.path(
        buildCleanShapeSvgPath(payload.shape_kind, w, h),
        opts,
      );
      break;
    default:
      drawable = roughGenerator.rectangle(0, 0, w, h, opts);
      break;
  }

  return drawableToPaths(drawable);
}

/**
 * Uses RoughJS (MIT) to build a hand-drawn straight, curved, or elbow connector SVG path set for Sketch mode.
 */
export function buildRoughLinePaths(payload: LineArrowPayload): {
  strokePaths: string[];
} {
  const pts = payload.points;
  if (pts.length < 4) return { strokePaths: [] };
  const x1 = pts[0];
  const y1 = pts[1];
  const x2 = pts[pts.length - 2];
  const y2 = pts[pts.length - 1];
  const geom = buildConnectorGeometry(payload);
  const opts = {
    seed: payload.rough_seed || 17,
    roughness: 1.35,
    bowing: 1.1,
    stroke: payload.stroke || "#D6C29F",
    strokeWidth: Math.max(1, payload.stroke_width || 3),
  };

  const paths: string[] = [];
  if (geom.routing === "curved" && geom.curveSvgPath) {
    paths.push(...drawableToPaths(roughGenerator.path(geom.curveSvgPath, opts)).strokePaths);
  } else if (geom.routing === "elbow" && geom.elbowPoints.length >= 4) {
    for (let i = 0; i < geom.elbowPoints.length - 2; i += 2) {
      const sx = geom.elbowPoints[i];
      const sy = geom.elbowPoints[i + 1];
      const ex = geom.elbowPoints[i + 2];
      const ey = geom.elbowPoints[i + 3];
      if (Math.hypot(ex - sx, ey - sy) < 0.5) continue;
      paths.push(...drawableToPaths(roughGenerator.line(sx, sy, ex, ey, opts)).strokePaths);
    }
  } else {
    paths.push(...drawableToPaths(roughGenerator.line(x1, y1, x2, y2, opts)).strokePaths);
  }

  const addArrowHead = (tipX: number, tipY: number, fromX: number, fromY: number) => {
    const angle = Math.atan2(tipY - fromY, tipX - fromX);
    const headLen = Math.max(12, (payload.stroke_width || 3) * 4.2);
    const spread = Math.PI / 6.5;
    const lx = tipX - headLen * Math.cos(angle - spread);
    const ly = tipY - headLen * Math.sin(angle - spread);
    const rx = tipX - headLen * Math.cos(angle + spread);
    const ry = tipY - headLen * Math.sin(angle + spread);
    paths.push(...drawableToPaths(roughGenerator.line(tipX, tipY, lx, ly, opts)).strokePaths);
    paths.push(...drawableToPaths(roughGenerator.line(tipX, tipY, rx, ry, opts)).strokePaths);
  };

  if (payload.kind === "arrow" || payload.kind === "double_arrow") {
    addArrowHead(x2, y2, geom.endTangentFrom[0], geom.endTangentFrom[1]);
  }
  if (payload.kind === "double_arrow") {
    addArrowHead(x1, y1, geom.startTangentFrom[0], geom.startTangentFrom[1]);
  }

  return { strokePaths: paths };
}

export interface SmartSnapGuide {
  orientation: "v" | "h";
  pos: number;
  start: number;
  end: number;
  kind: "edge" | "center";
}

/**
 * Computes Figma/Excalidraw-style magnetic alignment guides & optional grid snapping
 * for a dragged object relative to sibling objects on the page.
 */
export function computeSmartSnapAndGuides(opts: {
  movingId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  siblings: readonly WhiteboardObject[];
  excludeIds?: ReadonlySet<string>;
  threshold: number;
  snapToGrid: boolean;
  gridSize: number;
  bypassSnap: boolean;
}): { x: number; y: number; guides: SmartSnapGuide[] } {
  const {
    movingId,
    x,
    y,
    width,
    height,
    siblings,
    excludeIds,
    threshold,
    snapToGrid,
    gridSize,
    bypassSnap,
  } = opts;

  if (bypassSnap) {
    return { x, y, guides: [] };
  }

  let bestDx: number | null = null;
  let bestDistX = threshold + 0.001;
  let bestVGuide: SmartSnapGuide | null = null;

  let bestDy: number | null = null;
  let bestDistY = threshold + 0.001;
  let bestHGuide: SmartSnapGuide | null = null;

  const mLeft = x;
  const mCenterX = x + width / 2;
  const mRight = x + width;
  const mTop = y;
  const mMiddleY = y + height / 2;
  const mBottom = y + height;

  for (const sib of siblings) {
    if (sib.id === movingId || excludeIds?.has(sib.id)) continue;
    if (sib.type === "stroke" || sib.type === "line_arrow") continue;

    const sLeft = sib.x;
    const sCenterX = sib.x + sib.width / 2;
    const sRight = sib.x + sib.width;
    const sTop = sib.y;
    const sMiddleY = sib.y + sib.height / 2;
    const sBottom = sib.y + sib.height;

    const xPairs: Array<[number, number, "edge" | "center"]> = [
      [mLeft, sLeft, "edge"],
      [mLeft, sRight, "edge"],
      [mRight, sLeft, "edge"],
      [mRight, sRight, "edge"],
      [mCenterX, sCenterX, "center"],
    ];

    for (const [mVal, sVal, kind] of xPairs) {
      const d = Math.abs(sVal - mVal);
      if (d < bestDistX) {
        bestDistX = d;
        bestDx = sVal - mVal;
        bestVGuide = {
          orientation: "v",
          pos: sVal,
          start: Math.min(mTop, sTop) - 24,
          end: Math.max(mBottom, sBottom) + 24,
          kind,
        };
      }
    }

    const yPairs: Array<[number, number, "edge" | "center"]> = [
      [mTop, sTop, "edge"],
      [mTop, sBottom, "edge"],
      [mBottom, sTop, "edge"],
      [mBottom, sBottom, "edge"],
      [mMiddleY, sMiddleY, "center"],
    ];

    for (const [mVal, sVal, kind] of yPairs) {
      const d = Math.abs(sVal - mVal);
      if (d < bestDistY) {
        bestDistY = d;
        bestDy = sVal - mVal;
        bestHGuide = {
          orientation: "h",
          pos: sVal,
          start: Math.min(mLeft, sLeft) - 24,
          end: Math.max(mRight, sRight) + 24,
          kind,
        };
      }
    }
  }

  let nextX = bestDx !== null ? x + bestDx : x;
  let nextY = bestDy !== null ? y + bestDy : y;
  const guides: SmartSnapGuide[] = [];

  if (bestVGuide) {
    guides.push(bestVGuide);
  } else if (snapToGrid && gridSize >= 8) {
    nextX = Math.round(nextX / gridSize) * gridSize;
  }

  if (bestHGuide) {
    guides.push(bestHGuide);
  } else if (snapToGrid && gridSize >= 8) {
    nextY = Math.round(nextY / gridSize) * gridSize;
  }

  return { x: nextX, y: nextY, guides };
}
