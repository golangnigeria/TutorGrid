import getStroke from "perfect-freehand";
import rough from "roughjs";
import type { Drawable, OpSet } from "roughjs/bin/core";
import type { WhiteboardRendererCapabilities } from "@/whiteboard/core/adapter";
import type {
  LineArrowPayload,
  ShapeKind,
  ShapePayload,
  StrokePayload,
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
 * Uses RoughJS (MIT) to build a hand-drawn line or arrow SVG path set for Sketch mode.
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
  const opts = {
    seed: payload.rough_seed || 17,
    roughness: 1.35,
    bowing: 1.1,
    stroke: payload.stroke || "#D6C29F",
    strokeWidth: Math.max(1, payload.stroke_width || 3),
  };

  const mainDrawable = roughGenerator.line(x1, y1, x2, y2, opts);
  const paths = [...drawableToPaths(mainDrawable).strokePaths];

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
    addArrowHead(x2, y2, x1, y1);
  }
  if (payload.kind === "double_arrow") {
    addArrowHead(x1, y1, x2, y2);
  }

  return { strokePaths: paths };
}
