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
