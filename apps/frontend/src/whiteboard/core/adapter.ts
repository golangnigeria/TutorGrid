import type { WhiteboardDocument, WhiteboardObject } from "./schema";

export interface WhiteboardViewport {
  x: number;
  y: number;
  zoom: number;
}

export type WhiteboardToolId =
  | "select"
  | "hand"
  | "pen"
  | "highlighter"
  | "eraser"
  | "shape"
  | "line"
  | "arrow"
  | "text";

export interface WhiteboardRendererCapabilities {
  rendererId: string;
  supportsFreehandPressure: boolean;
  supportsRoughSketchMode: boolean;
  supportsCameraSyncedDomOverlay: boolean;
  supportsMultiSelectTransform: boolean;
  maxRecommendedObjectsPerPage: number;
}

/**
 * Renderer-agnostic adapter contract guarding TutorGrid's whiteboard-core independence (ADR 0008).
 * Renderers (e.g., whiteboard-konva) consume canonical WhiteboardDocument state and emit
 * canonical commands rather than leaking renderer-proprietary scene graphs.
 */
export interface WhiteboardRendererAdapter {
  readonly capabilities: WhiteboardRendererCapabilities;
  exportPagePngDataUrl?: () => string | null;
  fitPageToViewport: (
    pageWidth: number,
    pageHeight: number,
    stageWidth: number,
    stageHeight: number,
    padding?: number,
  ) => WhiteboardViewport;
  hitTestObjects?: (
    doc: WhiteboardDocument,
    pageId: string,
    x: number,
    y: number,
  ) => WhiteboardObject[];
}

export function computeFitViewport(
  pageWidth: number,
  pageHeight: number,
  stageWidth: number,
  stageHeight: number,
  padding = 56,
): WhiteboardViewport {
  if (stageWidth <= 0 || stageHeight <= 0 || pageWidth <= 0 || pageHeight <= 0) {
    return { x: 0, y: 0, zoom: 1 };
  }
  const availW = Math.max(120, stageWidth - padding * 2);
  const availH = Math.max(120, stageHeight - padding * 2);
  const zoom = Math.max(0.15, Math.min(2.0, Math.min(availW / pageWidth, availH / pageHeight)));
  const x = (stageWidth - pageWidth * zoom) / 2;
  const y = (stageHeight - pageHeight * zoom) / 2;
  return { x, y, zoom };
}

/**
 * Computes an infinite-canvas viewport that cleanly frames all objects on a page,
 * or centers neatly near world origin (0, 0) at 100% zoom when the canvas is empty.
 */
export function computeFitContentViewport(
  objects: readonly WhiteboardObject[],
  stageWidth: number,
  stageHeight: number,
  padding = 96,
): WhiteboardViewport {
  if (stageWidth <= 0 || stageHeight <= 0) {
    return { x: 0, y: 0, zoom: 1 };
  }
  if (objects.length === 0) {
    return {
      x: Math.round(stageWidth * 0.12),
      y: Math.round(stageHeight * 0.14),
      zoom: 1,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const o of objects) {
    if (o.x < minX) minX = o.x;
    if (o.y < minY) minY = o.y;
    if (o.x + Math.max(20, o.width) > maxX) maxX = o.x + Math.max(20, o.width);
    if (o.y + Math.max(20, o.height) > maxY) maxY = o.y + Math.max(20, o.height);
  }
  const contentW = Math.max(200, maxX - minX);
  const contentH = Math.max(160, maxY - minY);
  const availW = Math.max(160, stageWidth - padding * 2);
  const availH = Math.max(140, stageHeight - padding * 2);
  const zoom = Math.max(0.2, Math.min(1.4, Math.min(availW / contentW, availH / contentH)));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  return {
    zoom,
    x: stageWidth / 2 - centerX * zoom,
    y: stageHeight / 2 - centerY * zoom,
  };
}
