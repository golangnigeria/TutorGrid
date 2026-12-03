import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import type Konva from "konva";
import type {
  RemoteCursorFrame,
  RemoteInkPreviewFrame,
  RemoteTextFocusFrame,
} from "@/collab/CollabClient";
import type { ResourceRefInfo } from "@/lib/lessons";
import {
  Arrow,
  Circle,
  Ellipse,
  Group,
  Layer,
  Line,
  Path,
  Rect,
  Shape,
  Stage,
  Text,
  Transformer,
} from "react-konva";
import {
  computeFitContentViewport,
  computeFitViewport,
  type WhiteboardToolId,
  type WhiteboardViewport,
} from "@/whiteboard/core/adapter";
import type { WhiteboardCommand } from "@/whiteboard/core/commands";
import { sortByOrderKey } from "@/whiteboard/core/fractionalIndex";
import {
  createUuid,
  defaultObjectPermissions,
  getNextObjectOrderKey,
  isLightCanvasTheme,
  WHITEBOARD_SURFACE_THEMES,
  type ChartPayload,
  type ConnectorPort,
  type DiagramNodePayload,
  type EnglishTilesPayload,
  type LineArrowKind,
  type LineArrowPayload,
  type LineRouting,
  type ShapeKind,
  type ShapePayload,
  type StickerPayload,
  type StrokePayload,
  type TextAlign,
  type TextDecoration,
  type TextFontFamily,
  type TextFontStyle,
  type TextFontWeight,
  type TextPayload,
  type WhiteboardMathEquationPayload,
  type WhiteboardObject,
  type WhiteboardPage,
  type WhiteboardStyleMode,
} from "@/whiteboard/core/schema";
import { DomOverlayEducationalNodes } from "@/whiteboard/education/DomOverlayEducationalNodes";
import {
  analyzeEnglishSentence,
  speakEducationalText,
} from "@/whiteboard/education/englishAnalyzer";
import { KonvaEducationalObject } from "@/whiteboard/education/KonvaEducationalNodes";
import {
  buildCleanShapeSvgPath,
  buildConnectorGeometry,
  buildFreehandSvgPath,
  buildRoughLinePaths,
  buildRoughShapePaths,
  computeSmartSnapAndGuides,
  normalizeStrokePoints,
  resolveFontFamilyCss,
  resolveKonvaFontStyle,
  strokeDashFromPreset,
  type SmartSnapGuide,
} from "./geometryUtils";

export type EraserMode = "ink_only" | "all";
export type StrokeDashPreset = "solid" | "dashed" | "dotted";

export interface KonvaToolSettings {
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  strokeDash: StrokeDashPreset;
  penSize: number;
  highlighterSize: number;
  shapeKind: ShapeKind;
  lineKind: LineArrowKind;
  lineRouting: LineRouting;
  styleMode: WhiteboardStyleMode;
  fontSize: number;
  fontFamily: TextFontFamily;
  fontWeight: TextFontWeight;
  fontStyle: TextFontStyle;
  textDecoration: TextDecoration;
  textAlign: TextAlign;
  eraserMode: EraserMode;
}

export interface KonvaBoardHandle {
  fitToPage: () => void;
  zoomBy: (factor: number) => void;
  resetZoom: () => void;
  exportPngDataUrl: () => string | null;
  getViewportCenter: () => { x: number; y: number };
}

interface KonvaBoardCanvasProps {
  boardId?: string;
  page: WhiteboardPage;
  readOnly: boolean;
  tool: WhiteboardToolId;
  toolSettings: KonvaToolSettings;
  snapToGrid?: boolean;
  selectedIds: string[];
  resourceAvailability?: Record<string, ResourceRefInfo>;
  remoteCursors?: RemoteCursorFrame[];
  remoteInkPreviews?: RemoteInkPreviewFrame[];
  remoteTextFocuses?: RemoteTextFocusFrame[];
  onSelectIds: (ids: string[]) => void;
  onCommitCommand: (cmd: WhiteboardCommand) => void;
  onViewportChange?: (vp: WhiteboardViewport) => void;
  onToolAutoSwitch?: (nextTool: WhiteboardToolId) => void;
  onOpenActivityMonitor?: (obj: WhiteboardObject) => void;
  onCursorMove?: (x: number, y: number) => void;
  onLiveStrokeFrame?: (
    points: number[][],
    color: string,
    size: number,
    tool: "pen" | "highlighter",
  ) => void;
  onTextFocusChange?: (objectId: string | null) => void;
}

interface EditingOverlayState {
  objectId: string;
  mode:
    | "text"
    | "shape_label"
    | "diagram_title"
    | "chart_title"
    | "math_latex"
    | "english_sentence"
    | "sticker_label";
  value: string;
}

interface DraftGeometry {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

interface PortDragState {
  fromObjectId: string;
  fromPort: Exclude<ConnectorPort, "auto">;
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  target?: {
    id: string;
    port: Exclude<ConnectorPort, "auto">;
    x: number;
    y: number;
  };
}

const CARDINAL_PORTS: readonly Exclude<ConnectorPort, "auto">[] = [
  "n",
  "e",
  "s",
  "w",
];

function getPortCoordinates(
  obj: WhiteboardObject,
  port: Exclude<ConnectorPort, "auto">,
): { x: number; y: number } {
  if (port === "n") return { x: obj.x + obj.width / 2, y: obj.y };
  if (port === "s") return { x: obj.x + obj.width / 2, y: obj.y + obj.height };
  if (port === "w") return { x: obj.x, y: obj.y + obj.height / 2 };
  return { x: obj.x + obj.width, y: obj.y + obj.height / 2 };
}

const PageBackgroundLayer = memo(function PageBackgroundLayer({
  page,
  viewport,
  stageSize,
}: {
  page: WhiteboardPage;
  viewport: WhiteboardViewport;
  stageSize: { width: number; height: number };
}) {
  const palette =
    WHITEBOARD_SURFACE_THEMES[page.background.theme] ??
    WHITEBOARD_SURFACE_THEMES.dark_slate;
  const gridSize = Math.max(12, page.background.grid_size || 32);
  const canvasMode = page.background.canvas_mode ?? "infinite";

  if (canvasMode === "frame") {
    return (
      <Layer listening={false}>
        <Rect
          x={0}
          y={0}
          width={page.width}
          height={page.height}
          fill={palette.canvasFill}
          stroke={palette.borderColor}
          strokeWidth={1.5}
          cornerRadius={12}
        />
        {page.background.grid !== "none" && (
          <Shape
            x={0}
            y={0}
            width={page.width}
            height={page.height}
            listening={false}
            sceneFunc={(ctx) => {
              const w = page.width;
              const h = page.height;
              ctx.save();
              ctx.beginPath();
              ctx.rect(0, 0, w, h);
              ctx.clip();

              const grid = page.background.grid;
              if (grid === "dot") {
                ctx.fillStyle = palette.gridColor;
                for (let x = gridSize; x < w; x += gridSize) {
                  for (let y = gridSize; y < h; y += gridSize) {
                    ctx.fillRect(x - 1, y - 1, 2.2, 2.2);
                  }
                }
              } else if (grid === "square" || grid === "coordinate") {
                ctx.strokeStyle = palette.gridColor;
                ctx.lineWidth = 1;
                ctx.beginPath();
                for (let x = gridSize; x < w; x += gridSize) {
                  ctx.moveTo(x, 0);
                  ctx.lineTo(x, h);
                }
                for (let y = gridSize; y < h; y += gridSize) {
                  ctx.moveTo(0, y);
                  ctx.lineTo(w, y);
                }
                ctx.stroke();

                if (grid === "coordinate") {
                  const cx = Math.round(w / 2 / gridSize) * gridSize;
                  const cy = Math.round(h / 2 / gridSize) * gridSize;
                  ctx.strokeStyle = palette.axisColor;
                  ctx.lineWidth = 2;
                  ctx.beginPath();
                  ctx.moveTo(0, cy);
                  ctx.lineTo(w, cy);
                  ctx.moveTo(cx, 0);
                  ctx.lineTo(cx, h);
                  ctx.stroke();
                }
              } else if (grid === "ruled") {
                ctx.strokeStyle = palette.gridColor;
                ctx.lineWidth = 1;
                const lineGap = Math.max(24, gridSize * 1.35);
                ctx.beginPath();
                for (let y = lineGap * 2; y < h - lineGap; y += lineGap) {
                  ctx.moveTo(48, y);
                  ctx.lineTo(w - 48, y);
                }
                ctx.stroke();
                ctx.strokeStyle = palette.axisColor;
                ctx.beginPath();
                ctx.moveTo(112, 0);
                ctx.lineTo(112, h);
                ctx.stroke();
              }
              ctx.restore();
            }}
          />
        )}
      </Layer>
    );
  }

  // True Infinite Canvas: viewport-covering surface + seamless world-space grid
  const zoom = Math.max(0.15, viewport.zoom);
  const effectiveStep = zoom < 0.42 ? gridSize * 2 : gridSize;
  const worldMinX = Math.floor(-viewport.x / zoom / effectiveStep) * effectiveStep - effectiveStep * 2;
  const worldMaxX =
    Math.ceil((stageSize.width - viewport.x) / zoom / effectiveStep) * effectiveStep + effectiveStep * 2;
  const worldMinY = Math.floor(-viewport.y / zoom / effectiveStep) * effectiveStep - effectiveStep * 2;
  const worldMaxY =
    Math.ceil((stageSize.height - viewport.y) / zoom / effectiveStep) * effectiveStep + effectiveStep * 2;
  const worldW = Math.max(400, worldMaxX - worldMinX);
  const worldH = Math.max(400, worldMaxY - worldMinY);

  return (
    <Layer listening={false}>
      <Rect
        x={worldMinX}
        y={worldMinY}
        width={worldW}
        height={worldH}
        fill={palette.canvasFill}
      />

      <Shape
        x={worldMinX}
        y={worldMinY}
        width={worldW}
        height={worldH}
        listening={false}
        sceneFunc={(ctx) => {
          ctx.save();
          // Shift so sceneFunc draws directly in world coordinates
          ctx.translate(-worldMinX, -worldMinY);

          const grid = page.background.grid;
          if (grid === "dot") {
            ctx.fillStyle = palette.gridColor;
            const dotSize = Math.max(1.8, Math.min(3, 2 / Math.sqrt(zoom)));
            const half = dotSize / 2;
            const cols = Math.ceil((worldMaxX - worldMinX) / effectiveStep);
            const rows = Math.ceil((worldMaxY - worldMinY) / effectiveStep);
            const stride = cols * rows > 7000 ? 2 : 1;
            const step = effectiveStep * stride;
            const sx = Math.floor(worldMinX / step) * step;
            const sy = Math.floor(worldMinY / step) * step;
            for (let x = sx; x <= worldMaxX; x += step) {
              for (let y = sy; y <= worldMaxY; y += step) {
                ctx.fillRect(x - half, y - half, dotSize, dotSize);
              }
            }
          } else if (grid === "square" || grid === "coordinate") {
            ctx.strokeStyle = palette.gridColor;
            ctx.lineWidth = Math.max(0.7, 1 / zoom);
            ctx.beginPath();
            for (let x = worldMinX; x <= worldMaxX; x += effectiveStep) {
              ctx.moveTo(x, worldMinY);
              ctx.lineTo(x, worldMaxY);
            }
            for (let y = worldMinY; y <= worldMaxY; y += effectiveStep) {
              ctx.moveTo(worldMinX, y);
              ctx.lineTo(worldMaxX, y);
            }
            ctx.stroke();

            if (grid === "coordinate") {
              ctx.strokeStyle = palette.axisColor;
              ctx.lineWidth = Math.max(1.5, 2 / zoom);
              ctx.beginPath();
              ctx.moveTo(worldMinX, 0);
              ctx.lineTo(worldMaxX, 0);
              ctx.moveTo(0, worldMinY);
              ctx.lineTo(0, worldMaxY);
              ctx.stroke();

              // Axis ticks around world origin
              ctx.lineWidth = Math.max(1, 1.3 / zoom);
              ctx.beginPath();
              for (let x = worldMinX; x <= worldMaxX; x += effectiveStep) {
                ctx.moveTo(x, -5 / zoom);
                ctx.lineTo(x, 5 / zoom);
              }
              for (let y = worldMinY; y <= worldMaxY; y += effectiveStep) {
                ctx.moveTo(-5 / zoom, y);
                ctx.lineTo(5 / zoom, y);
              }
              ctx.stroke();
            }
          } else if (grid === "ruled") {
            ctx.strokeStyle = palette.gridColor;
            ctx.lineWidth = Math.max(0.8, 1 / zoom);
            const lineGap = Math.max(28, effectiveStep * 1.35);
            const sy = Math.floor(worldMinY / lineGap) * lineGap;
            ctx.beginPath();
            for (let y = sy; y <= worldMaxY; y += lineGap) {
              ctx.moveTo(worldMinX, y);
              ctx.lineTo(worldMaxX, y);
            }
            ctx.stroke();
            // Subtle vertical margin guide near x=96
            ctx.strokeStyle = palette.axisColor;
            ctx.beginPath();
            ctx.moveTo(96, worldMinY);
            ctx.lineTo(96, worldMaxY);
            ctx.stroke();
          }

          // Subtle origin crosshair when not coordinate grid so teachers stay oriented in infinite space
          if (grid !== "coordinate") {
            ctx.strokeStyle = palette.borderColor;
            ctx.lineWidth = 1 / zoom;
            const arm = 10 / zoom;
            ctx.beginPath();
            ctx.moveTo(-arm, 0);
            ctx.lineTo(arm, 0);
            ctx.moveTo(0, -arm);
            ctx.lineTo(0, arm);
            ctx.stroke();
          }

          ctx.restore();
        }}
      />
    </Layer>
  );
});

const WhiteboardObjectNode = memo(function WhiteboardObjectNode({
  obj,
  isSelected,
  isEditingText,
  isMarkedForErase,
  canInteract,
  isSelectTool,
  onSelectObject,
  onStartEdit,
  onHoverConnectable,
  onUpdatePayload,
  onDragMove,
  onDragEnd,
  onTransformEnd,
  registerNodeRef,
}: {
  obj: WhiteboardObject;
  isSelected: boolean;
  isEditingText: boolean;
  isMarkedForErase: boolean;
  canInteract: boolean;
  isSelectTool: boolean;
  onSelectObject: (obj: WhiteboardObject, additive: boolean) => void;
  onStartEdit: (obj: WhiteboardObject) => void;
  onHoverConnectable: (id: string | null) => void;
  onUpdatePayload: (obj: WhiteboardObject, next: Record<string, unknown>) => void;
  onDragMove: (obj: WhiteboardObject, node: Konva.Node, altKey: boolean) => void;
  onDragEnd: (obj: WhiteboardObject, x: number, y: number) => void;
  onTransformEnd: (obj: WhiteboardObject, node: Konva.Node) => void;
  registerNodeRef: (id: string, node: Konva.Group | null) => void;
}) {
  const strokePath = useMemo(() => {
    if (obj.type !== "stroke") return "";
    return buildFreehandSvgPath(obj.payload as StrokePayload);
  }, [obj.type, obj.payload]);

  const roughShape = useMemo(() => {
    if (obj.type !== "shape" || obj.style_mode !== "sketch") return null;
    return buildRoughShapePaths(
      obj.width,
      obj.height,
      obj.payload as ShapePayload,
    );
  }, [obj.type, obj.style_mode, obj.width, obj.height, obj.payload]);

  const connectorGeom = useMemo(() => {
    if (obj.type !== "line_arrow") return null;
    return buildConnectorGeometry(obj.payload as LineArrowPayload);
  }, [obj.type, obj.payload]);

  const roughLine = useMemo(() => {
    if (obj.type !== "line_arrow" || obj.style_mode !== "sketch") return null;
    return buildRoughLinePaths(obj.payload as LineArrowPayload);
  }, [obj.type, obj.style_mode, obj.payload]);

  const draggable = canInteract && isSelectTool && !obj.locked;
  const isConnectable = obj.type === "diagram_node" || obj.type === "shape";

  const handleDoubleActivate = (e: Konva.KonvaEventObject<MouseEvent | Event>) => {
    if (obj.type === "sticker" && (!canInteract || obj.locked)) {
      e.cancelBubble = true;
      const sp = obj.payload as StickerPayload;
      if (sp.label) speakEducationalText(sp.label);
      return;
    }
    if (!canInteract || obj.locked) return;
    if (
      obj.type === "text" ||
      obj.type === "shape" ||
      obj.type === "diagram_node" ||
      obj.type === "chart" ||
      obj.type === "math_equation" ||
      obj.type === "english_tiles" ||
      obj.type === "sticker"
    ) {
      e.cancelBubble = true;
      onStartEdit(obj);
    }
  };

  return (
    <Group
      ref={(node) => registerNodeRef(obj.id, node)}
      id={obj.id}
      x={obj.x}
      y={obj.y}
      width={Math.max(12, obj.width)}
      height={Math.max(12, obj.height)}
      rotation={obj.rotation}
      opacity={isMarkedForErase ? Math.min(0.35, obj.opacity) : obj.opacity}
      draggable={draggable}
      onMouseEnter={() => {
        if (isConnectable && isSelectTool && canInteract) {
          onHoverConnectable(obj.id);
        }
      }}
      onClick={(e) => {
        if (!isSelectTool) return;
        e.cancelBubble = true;
        onSelectObject(obj, e.evt.shiftKey);
      }}
      onTap={(e) => {
        if (!isSelectTool) return;
        e.cancelBubble = true;
        onSelectObject(obj, false);
      }}
      onDblClick={handleDoubleActivate}
      onDblTap={handleDoubleActivate}
      onDragMove={(e) => {
        onDragMove(obj, e.target, Boolean(e.evt?.altKey));
      }}
      onDragEnd={(e) => {
        onDragEnd(obj, e.target.x(), e.target.y());
      }}
      onTransformEnd={(e) => {
        onTransformEnd(obj, e.target);
      }}
    >
      {/* Hit bounding box so thin strokes/lines remain easy to select */}
      <Rect
        x={0}
        y={0}
        width={Math.max(12, obj.width)}
        height={Math.max(12, obj.height)}
        fill="transparent"
        stroke={
          isMarkedForErase
            ? "#D47A6A"
            : isSelected && obj.locked
              ? "#D6C29F"
              : undefined
        }
        dash={obj.locked && isSelected ? [6, 4] : undefined}
        strokeWidth={isMarkedForErase || (isSelected && obj.locked) ? 1.5 : 0}
      />

      {obj.type === "stroke" && (() => {
        const sp = obj.payload as StrokePayload;
        return (
          <Path
            data={strokePath}
            fill={sp.color}
            opacity={sp.tool === "highlighter" ? Math.min(0.45, sp.opacity || 0.4) : sp.opacity || 1}
          />
        );
      })()}

      {obj.type === "shape" && (() => {
        const sp = obj.payload as ShapePayload;
        const fill = sp.fill === "none" ? "transparent" : sp.fill;
        return (
          <>
            {obj.style_mode === "sketch" && roughShape ? (
              <>
                {roughShape.fillPaths.map((d, idx) => (
                  <Path
                    key={`rf-${idx}`}
                    data={d}
                    stroke={fill}
                    strokeWidth={1.6}
                    lineCap="round"
                    lineJoin="round"
                  />
                ))}
                {roughShape.strokePaths.map((d, idx) => (
                  <Path
                    key={`rs-${idx}`}
                    data={d}
                    stroke={sp.stroke}
                    strokeWidth={Math.max(1, sp.stroke_width || 2)}
                    lineCap="round"
                    lineJoin="round"
                  />
                ))}
              </>
            ) : sp.shape_kind === "ellipse" ? (
              <Ellipse
                x={obj.width / 2}
                y={obj.height / 2}
                radiusX={Math.max(4, obj.width / 2)}
                radiusY={Math.max(4, obj.height / 2)}
                fill={fill}
                stroke={sp.stroke}
                strokeWidth={sp.stroke_width}
                dash={sp.dash}
              />
            ) : sp.shape_kind === "rectangle" || sp.shape_kind === "rounded_rect" ? (
              <Rect
                x={0}
                y={0}
                width={obj.width}
                height={obj.height}
                fill={fill}
                stroke={sp.stroke}
                strokeWidth={sp.stroke_width}
                cornerRadius={
                  sp.shape_kind === "rounded_rect"
                    ? sp.corner_radius || 14
                    : sp.corner_radius || 0
                }
                dash={sp.dash}
              />
            ) : (
              <Path
                data={buildCleanShapeSvgPath(sp.shape_kind, obj.width, obj.height)}
                fill={fill}
                stroke={sp.stroke}
                strokeWidth={sp.stroke_width}
                dash={sp.dash}
                lineJoin="round"
              />
            )}

            {sp.label && !isEditingText && (
              <Text
                x={10}
                y={sp.shape_kind === "speech_bubble" ? 6 : 8}
                width={Math.max(20, obj.width - 20)}
                height={Math.max(
                  20,
                  (sp.shape_kind === "speech_bubble" ? obj.height * 0.76 : obj.height) - 16,
                )}
                text={sp.label}
                fill={sp.label_color || "#F3F0E8"}
                fontSize={sp.label_font_size || 18}
                fontFamily={resolveFontFamilyCss(sp.font_family)}
                fontStyle={resolveKonvaFontStyle(sp.font_weight, sp.font_style)}
                textDecoration={sp.text_decoration === "underline" ? "underline" : ""}
                align={sp.text_align || "center"}
                verticalAlign="middle"
                wrap="word"
                listening={false}
              />
            )}
          </>
        );
      })()}

      {obj.type === "line_arrow" && connectorGeom && (() => {
        const lp = obj.payload as LineArrowPayload;
        const sw = lp.stroke_width || 3;
        return (
          <>
            {obj.style_mode === "sketch" && roughLine ? (
              roughLine.strokePaths.map((d, idx) => (
                <Path
                  key={`rl-${idx}`}
                  data={d}
                  stroke={lp.stroke}
                  strokeWidth={Math.max(1.5, sw)}
                  lineCap="round"
                  lineJoin="round"
                />
              ))
            ) : connectorGeom.routing === "curved" ? (
              <>
                <Path
                  data={connectorGeom.curveSvgPath}
                  stroke={lp.stroke}
                  strokeWidth={sw}
                  dash={lp.dash}
                  lineCap="round"
                  hitStrokeWidth={14}
                />
                {connectorGeom.endArrowPath && (
                  <Path data={connectorGeom.endArrowPath} fill={lp.stroke} />
                )}
                {connectorGeom.startArrowPath && (
                  <Path data={connectorGeom.startArrowPath} fill={lp.stroke} />
                )}
              </>
            ) : connectorGeom.routing === "elbow" ? (
              <>
                <Line
                  points={connectorGeom.elbowPoints}
                  stroke={lp.stroke}
                  strokeWidth={sw}
                  dash={lp.dash}
                  lineCap="round"
                  lineJoin="round"
                  hitStrokeWidth={14}
                />
                {connectorGeom.endArrowPath && (
                  <Path data={connectorGeom.endArrowPath} fill={lp.stroke} />
                )}
                {connectorGeom.startArrowPath && (
                  <Path data={connectorGeom.startArrowPath} fill={lp.stroke} />
                )}
              </>
            ) : lp.kind === "line" ? (
              <Line
                points={lp.points}
                stroke={lp.stroke}
                strokeWidth={sw}
                dash={lp.dash}
                lineCap="round"
                lineJoin="round"
                hitStrokeWidth={14}
              />
            ) : (
              <Arrow
                points={lp.points}
                stroke={lp.stroke}
                fill={lp.stroke}
                strokeWidth={sw}
                dash={lp.dash}
                pointerLength={Math.max(10, sw * 4)}
                pointerWidth={Math.max(10, sw * 3.5)}
                pointerAtBeginning={lp.kind === "double_arrow"}
                lineCap="round"
                lineJoin="round"
                hitStrokeWidth={14}
              />
            )}
          </>
        );
      })()}

      {obj.type === "text" && (() => {
        const tp = obj.payload as TextPayload;
        const pad = tp.padding ?? 8;
        const fontStyleStr = resolveKonvaFontStyle(tp.font_weight, tp.font_style);

        return (
          <>
            {tp.background_color && tp.background_color !== "transparent" && (
              <Rect
                x={0}
                y={0}
                width={obj.width}
                height={obj.height}
                fill={tp.background_color}
                stroke={
                  obj.permissions.teacher_only
                    ? "rgba(214, 194, 159, 0.45)"
                    : undefined
                }
                strokeWidth={obj.permissions.teacher_only ? 1.2 : 0}
                cornerRadius={10}
              />
            )}
            {!isEditingText && (
              <Text
                x={pad}
                y={pad}
                width={Math.max(24, obj.width - pad * 2)}
                text={tp.text || "Double-click to edit"}
                fill={tp.text ? tp.color : "rgba(166, 176, 168, 0.55)"}
                fontSize={tp.font_size || 22}
                fontFamily={resolveFontFamilyCss(tp.font_family)}
                fontStyle={fontStyleStr}
                textDecoration={tp.text_decoration === "underline" ? "underline" : ""}
                align={tp.text_align || "left"}
                lineHeight={1.34}
                wrap="word"
              />
            )}
          </>
        );
      })()}

      {/* Typed Slice 5b educational primitives + Resource Object backing card */}
      {obj.type !== "stroke" &&
        obj.type !== "shape" &&
        obj.type !== "line_arrow" &&
        obj.type !== "text" && (
          <KonvaEducationalObject
            obj={obj}
            isSelected={isSelected}
            canInteract={canInteract}
            isEditingInline={isEditingText}
            onUpdatePayload={(next) => onUpdatePayload(obj, next)}
          />
        )}

      {/* Teacher-Only visibility indicator pill */}
      {obj.permissions.teacher_only && (
        <Group
          x={Math.max(8, obj.width - 88)}
          y={-11}
          listening={false}
        >
          <Rect
            width={84}
            height={18}
            fill="#2A2417"
            stroke="#D6C29F"
            strokeWidth={1}
            cornerRadius={9}
          />
          <Text
            x={0}
            y={3}
            width={84}
            text="TEACHER ONLY"
            fill="#D6C29F"
            fontSize={8.5}
            fontStyle="bold"
            fontFamily="Inter, sans-serif"
            align="center"
          />
        </Group>
      )}
    </Group>
  );
});

export const KonvaBoardCanvas = forwardRef<KonvaBoardHandle, KonvaBoardCanvasProps>(
  function KonvaBoardCanvas(
    {
      boardId,
      page,
      readOnly,
      tool,
      toolSettings,
      snapToGrid = false,
      selectedIds,
      resourceAvailability,
      remoteCursors,
      remoteInkPreviews,
      remoteTextFocuses,
      onSelectIds,
      onCommitCommand,
      onViewportChange,
      onToolAutoSwitch,
      onOpenActivityMonitor,
      onCursorMove,
      onLiveStrokeFrame,
      onTextFocusChange,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const stageRef = useRef<Konva.Stage | null>(null);
    const transformerRef = useRef<Konva.Transformer | null>(null);
    const nodeRefs = useRef<Map<string, Konva.Group>>(new Map());

    const [stageSize, setStageSize] = useState({ width: 1000, height: 680 });
    const [viewport, setViewport] = useState<WhiteboardViewport>({
      x: 40,
      y: 40,
      zoom: 0.85,
    });
    const [spacePressed, setSpacePressed] = useState(false);

    // Live interaction states
    const [liveStroke, setLiveStroke] = useState<number[][] | null>(null);
    const [draftGeom, setDraftGeom] = useState<DraftGeometry | null>(null);
    const [marquee, setMarquee] = useState<DraftGeometry | null>(null);
    const [erasingIds, setErasingIds] = useState<Set<string>>(new Set());
    const [activeGuides, setActiveGuides] = useState<SmartSnapGuide[]>([]);
    const [hoveredConnectableId, setHoveredConnectableId] = useState<string | null>(
      null,
    );
    const [portDrag, setPortDrag] = useState<PortDragState | null>(null);
    const [editingOverlay, setEditingOverlay] =
      useState<EditingOverlayState | null>(null);

    const isPanningRef = useRef(false);
    const panOriginRef = useRef({ clientX: 0, clientY: 0, vpX: 0, vpY: 0 });
    const initializedPageIdRef = useRef<string | null>(null);

    const sortedObjects = useMemo(
      () => sortByOrderKey(page.objects),
      [page.objects],
    );

    const updateViewport = useCallback(
      (next: WhiteboardViewport) => {
        setViewport(next);
        onViewportChange?.(next);
      },
      [onViewportChange],
    );

    const fitToPage = useCallback(() => {
      const mode = page.background.canvas_mode ?? "infinite";
      const next =
        mode === "frame"
          ? computeFitViewport(
              page.width,
              page.height,
              stageSize.width,
              stageSize.height,
              64,
            )
          : computeFitContentViewport(
              page.objects,
              stageSize.width,
              stageSize.height,
              96,
            );
      updateViewport(next);
    }, [
      page.background.canvas_mode,
      page.height,
      page.objects,
      page.width,
      stageSize.height,
      stageSize.width,
      updateViewport,
    ]);

    // Observe container dimensions
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const update = () => {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setStageSize({ width: rect.width, height: rect.height });
        }
      };
      update();
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    // Auto-fit when opening a new page or on first real stage measurement
    useEffect(() => {
      if (stageSize.width <= 100 || stageSize.height <= 100) return;
      if (initializedPageIdRef.current !== page.id) {
        initializedPageIdRef.current = page.id;
        fitToPage();
      }
    }, [page.id, stageSize.width, stageSize.height, fitToPage]);

    // Spacebar temporary hand-pan shortcut
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (e.code === "Space" && !e.repeat) {
          e.preventDefault();
          setSpacePressed(true);
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code === "Space") {
          setSpacePressed(false);
        }
      };
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      return () => {
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
      };
    }, []);

    // Attach Konva Transformer to all selected unlocked nodes
    useEffect(() => {
      const tr = transformerRef.current;
      if (!tr) return;
      if (readOnly || tool !== "select" || editingOverlay || portDrag) {
        tr.nodes([]);
        tr.getLayer()?.batchDraw();
        return;
      }
      const selectedUnlockedNodes: Konva.Node[] = [];
      for (const id of selectedIds) {
        const obj = page.objects.find((o) => o.id === id);
        if (!obj || obj.locked) continue;
        const node = nodeRefs.current.get(id);
        if (node) selectedUnlockedNodes.push(node);
      }
      tr.nodes(selectedUnlockedNodes);
      tr.getLayer()?.batchDraw();
    }, [selectedIds, page.objects, readOnly, tool, editingOverlay, portDrag]);

    useImperativeHandle(
      ref,
      () => ({
        fitToPage,
        zoomBy: (factor: number) => {
          const nextZoom = Math.max(0.2, Math.min(4, viewport.zoom * factor));
          const cx = stageSize.width / 2;
          const cy = stageSize.height / 2;
          const worldX = (cx - viewport.x) / viewport.zoom;
          const worldY = (cy - viewport.y) / viewport.zoom;
          updateViewport({
            zoom: nextZoom,
            x: cx - worldX * nextZoom,
            y: cy - worldY * nextZoom,
          });
        },
        resetZoom: () => {
          const nextZoom = 1;
          const cx = stageSize.width / 2;
          const cy = stageSize.height / 2;
          const worldX = (cx - viewport.x) / viewport.zoom;
          const worldY = (cy - viewport.y) / viewport.zoom;
          updateViewport({
            x: cx - worldX * nextZoom,
            y: cy - worldY * nextZoom,
            zoom: nextZoom,
          });
        },
        exportPngDataUrl: () => {
          const stage = stageRef.current;
          if (!stage) return null;
          return stage.toDataURL({ pixelRatio: 2 });
        },
        getViewportCenter: () => ({
          x: Math.round((stageSize.width / 2 - viewport.x) / viewport.zoom),
          y: Math.round((stageSize.height / 2 - viewport.y) / viewport.zoom),
        }),
      }),
      [fitToPage, stageSize.height, stageSize.width, updateViewport, viewport],
    );

    const registerNodeRef = useCallback((id: string, node: Konva.Group | null) => {
      if (node) {
        nodeRefs.current.set(id, node);
      } else {
        nodeRefs.current.delete(id);
      }
    }, []);

    const getCanvasPoint = useCallback((): { x: number; y: number } | null => {
      const stage = stageRef.current;
      if (!stage) return null;
      const ptr = stage.getPointerPosition();
      if (!ptr) return null;
      return {
        x: (ptr.x - viewport.x) / viewport.zoom,
        y: (ptr.y - viewport.y) / viewport.zoom,
      };
    }, [viewport]);

    const commitEditingOverlay = useCallback(() => {
      if (!editingOverlay) return;
      const target = page.objects.find((o) => o.id === editingOverlay.objectId);
      if (target) {
        if (editingOverlay.mode === "text" && target.type === "text") {
          const tp = target.payload as TextPayload;
          const lines = Math.max(1, editingOverlay.value.split("\n").length);
          const minHeight = Math.max(
            target.height,
            lines * (tp.font_size || 22) * 1.4 + (tp.padding ?? 8) * 2 + 12,
          );
          onCommitCommand({
            type: "object.upsert",
            page_id: page.id,
            object: {
              ...target,
              height: Math.round(minHeight),
              payload: { ...tp, text: editingOverlay.value },
            },
          });
        } else if (
          editingOverlay.mode === "shape_label" &&
          target.type === "shape"
        ) {
          const sp = target.payload as ShapePayload;
          onCommitCommand({
            type: "object.upsert",
            page_id: page.id,
            object: {
              ...target,
              payload: { ...sp, label: editingOverlay.value.trim() },
            },
          });
        } else if (
          editingOverlay.mode === "diagram_title" &&
          target.type === "diagram_node"
        ) {
          const dp = target.payload as DiagramNodePayload;
          onCommitCommand({
            type: "object.upsert",
            page_id: page.id,
            object: {
              ...target,
              payload: { ...dp, title: editingOverlay.value.trim() || "Node" },
            },
          });
        } else if (
          editingOverlay.mode === "chart_title" &&
          target.type === "chart"
        ) {
          const cp = target.payload as ChartPayload;
          onCommitCommand({
            type: "object.upsert",
            page_id: page.id,
            object: {
              ...target,
              payload: { ...cp, title: editingOverlay.value.trim() },
            },
          });
        } else if (
          editingOverlay.mode === "math_latex" &&
          target.type === "math_equation"
        ) {
          const mp = target.payload as WhiteboardMathEquationPayload;
          onCommitCommand({
            type: "object.upsert",
            page_id: page.id,
            object: {
              ...target,
              payload: { ...mp, latex: editingOverlay.value.trim() || "y = mx + b" },
            },
          });
        } else if (
          editingOverlay.mode === "english_sentence" &&
          target.type === "english_tiles"
        ) {
          const ep = target.payload as EnglishTilesPayload;
          const nextSentence =
            editingOverlay.value.trim() || ep.sentence || "The owl reads quietly.";
          onCommitCommand({
            type: "object.upsert",
            page_id: page.id,
            object: {
              ...target,
              payload: {
                ...ep,
                sentence: nextSentence,
                tiles: analyzeEnglishSentence(nextSentence),
              },
            },
          });
        } else if (
          editingOverlay.mode === "sticker_label" &&
          target.type === "sticker"
        ) {
          const sp = target.payload as StickerPayload;
          onCommitCommand({
            type: "object.upsert",
            page_id: page.id,
            object: {
              ...target,
              payload: {
                ...sp,
                label: editingOverlay.value.trim(),
                show_label: Boolean(editingOverlay.value.trim()),
              },
            },
          });
        }
      }
      setEditingOverlay(null);
      onTextFocusChange?.(null);
    }, [editingOverlay, onCommitCommand, onTextFocusChange, page.id, page.objects]);

    useEffect(() => {
      onTextFocusChange?.(editingOverlay ? editingOverlay.objectId : null);
    }, [editingOverlay, onTextFocusChange]);

    const handleSelectObject = useCallback(
      (obj: WhiteboardObject, additive: boolean) => {
        let targetIds = [obj.id];
        if (obj.group_id) {
          const group = page.groups.find((g) => g.id === obj.group_id);
          if (group && group.object_ids.length > 0) {
            targetIds = group.object_ids;
          }
        }
        if (additive) {
          const next = new Set(selectedIds);
          const allPresent = targetIds.every((id) => next.has(id));
          for (const id of targetIds) {
            if (allPresent) next.delete(id);
            else next.add(id);
          }
          onSelectIds(Array.from(next));
        } else {
          onSelectIds(targetIds);
        }
      },
      [onSelectIds, page.groups, selectedIds],
    );

    const handleStartEdit = useCallback((obj: WhiteboardObject) => {
      if (obj.type === "text") {
        const tp = obj.payload as TextPayload;
        setEditingOverlay({
          objectId: obj.id,
          mode: "text",
          value: tp.text || "",
        });
      } else if (obj.type === "shape") {
        const sp = obj.payload as ShapePayload;
        setEditingOverlay({
          objectId: obj.id,
          mode: "shape_label",
          value: sp.label || "",
        });
      } else if (obj.type === "diagram_node") {
        const dp = obj.payload as DiagramNodePayload;
        setEditingOverlay({
          objectId: obj.id,
          mode: "diagram_title",
          value: dp.title || "",
        });
      } else if (obj.type === "chart") {
        const cp = obj.payload as ChartPayload;
        setEditingOverlay({
          objectId: obj.id,
          mode: "chart_title",
          value: cp.title || "",
        });
      } else if (obj.type === "math_equation") {
        const mp = obj.payload as WhiteboardMathEquationPayload;
        setEditingOverlay({
          objectId: obj.id,
          mode: "math_latex",
          value: mp.latex || "",
        });
      } else if (obj.type === "english_tiles") {
        const ep = obj.payload as EnglishTilesPayload;
        setEditingOverlay({
          objectId: obj.id,
          mode: "english_sentence",
          value: ep.sentence || "",
        });
      } else if (obj.type === "sticker") {
        const sp = obj.payload as StickerPayload;
        setEditingOverlay({
          objectId: obj.id,
          mode: "sticker_label",
          value: sp.label || "",
        });
      }
    }, []);

    const handleUpdateObjectPayload = useCallback(
      (obj: WhiteboardObject, nextPayload: Record<string, unknown>) => {
        if (readOnly || obj.locked) return;
        onCommitCommand({
          type: "object.upsert",
          page_id: page.id,
          object: {
            ...obj,
            payload: nextPayload,
          },
        });
      },
      [onCommitCommand, page.id, readOnly],
    );

    const handleObjectDragMove = useCallback(
      (obj: WhiteboardObject, node: Konva.Node, altKey: boolean) => {
        const excludeSet =
          selectedIds.length > 1 && selectedIds.includes(obj.id)
            ? new Set(selectedIds)
            : undefined;
        const snapped = computeSmartSnapAndGuides({
          movingId: obj.id,
          x: node.x(),
          y: node.y(),
          width: obj.width,
          height: obj.height,
          siblings: page.objects,
          excludeIds: excludeSet,
          threshold: 6 / Math.max(0.25, viewport.zoom),
          snapToGrid,
          gridSize: page.background.grid_size || 32,
          bypassSnap: altKey,
        });
        node.x(snapped.x);
        node.y(snapped.y);
        setActiveGuides(snapped.guides);
      },
      [
        page.background.grid_size,
        page.objects,
        selectedIds,
        snapToGrid,
        viewport.zoom,
      ],
    );

    const handleObjectDragEnd = useCallback(
      (obj: WhiteboardObject, newX: number, newY: number) => {
        setActiveGuides([]);
        const dx = newX - obj.x;
        const dy = newY - obj.y;
        if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) return;

        if (selectedIds.length > 1 && selectedIds.includes(obj.id)) {
          const moved: WhiteboardObject[] = [];
          for (const id of selectedIds) {
            const item = page.objects.find((o) => o.id === id);
            if (!item || item.locked) continue;
            moved.push({
              ...item,
              x: Number((item.x + dx).toFixed(2)),
              y: Number((item.y + dy).toFixed(2)),
            });
          }
          if (moved.length > 0) {
            onCommitCommand({
              type: "object.upsert_many",
              page_id: page.id,
              objects: moved,
            });
          }
          return;
        }

        onCommitCommand({
          type: "object.upsert",
          page_id: page.id,
          object: {
            ...obj,
            x: Number(newX.toFixed(2)),
            y: Number(newY.toFixed(2)),
          },
        });
      },
      [onCommitCommand, page.id, page.objects, selectedIds],
    );

    const handleObjectTransformEnd = useCallback(
      (obj: WhiteboardObject, node: Konva.Node) => {
        const scaleX = node.scaleX();
        const scaleY = node.scaleY();
        const nextWidth = Math.max(16, Math.round(obj.width * Math.abs(scaleX)));
        const nextHeight = Math.max(16, Math.round(obj.height * Math.abs(scaleY)));
        const nextX = Number(node.x().toFixed(2));
        const nextY = Number(node.y().toFixed(2));
        const nextRot = Number(node.rotation().toFixed(2));

        node.scaleX(1);
        node.scaleY(1);

        let nextPayload = obj.payload;
        if (obj.type === "stroke" && (Math.abs(scaleX - 1) > 0.01 || Math.abs(scaleY - 1) > 0.01)) {
          const sp = obj.payload as StrokePayload;
          nextPayload = {
            ...sp,
            points: sp.points.map((pt) =>
              pt.length >= 3
                ? [Number((pt[0] * scaleX).toFixed(2)), Number((pt[1] * scaleY).toFixed(2)), pt[2]]
                : [Number((pt[0] * scaleX).toFixed(2)), Number((pt[1] * scaleY).toFixed(2))],
            ),
          };
        } else if (
          obj.type === "line_arrow" &&
          (Math.abs(scaleX - 1) > 0.01 || Math.abs(scaleY - 1) > 0.01)
        ) {
          const lp = obj.payload as LineArrowPayload;
          nextPayload = {
            ...lp,
            points: lp.points.map((v, idx) =>
              Number((v * (idx % 2 === 0 ? scaleX : scaleY)).toFixed(2)),
            ),
          };
        }

        onCommitCommand({
          type: "object.upsert",
          page_id: page.id,
          object: {
            ...obj,
            x: nextX,
            y: nextY,
            width: nextWidth,
            height: nextHeight,
            rotation: nextRot,
            payload: nextPayload,
          },
        });
      },
      [onCommitCommand, page.id],
    );

    const markObjectsAtPointForErase = useCallback(
      (pt: { x: number; y: number }) => {
        const hitRadius = 14 / Math.max(0.4, viewport.zoom);
        const hits: string[] = [];
        const inkOnly = toolSettings.eraserMode !== "all";
        for (const obj of page.objects) {
          if (obj.locked) continue;
          if (inkOnly && obj.type !== "stroke") continue;
          if (
            pt.x >= obj.x - hitRadius &&
            pt.x <= obj.x + obj.width + hitRadius &&
            pt.y >= obj.y - hitRadius &&
            pt.y <= obj.y + obj.height + hitRadius
          ) {
            hits.push(obj.id);
          }
        }
        if (hits.length > 0) {
          setErasingIds((prev) => {
            const next = new Set(prev);
            for (const id of hits) next.add(id);
            return next;
          });
        }
      },
      [page.objects, toolSettings.eraserMode, viewport.zoom],
    );

    const findNearestConnectablePort = useCallback(
      (
        x: number,
        y: number,
        excludeId: string,
      ): {
        id: string;
        port: Exclude<ConnectorPort, "auto">;
        x: number;
        y: number;
      } | null => {
        const maxDist = 26 / Math.max(0.35, viewport.zoom);
        let best: {
          id: string;
          port: Exclude<ConnectorPort, "auto">;
          x: number;
          y: number;
          dist: number;
        } | null = null;
        for (const obj of page.objects) {
          if (obj.id === excludeId) continue;
          if (obj.type !== "diagram_node" && obj.type !== "shape") continue;
          for (const port of CARDINAL_PORTS) {
            const p = getPortCoordinates(obj, port);
            const dist = Math.hypot(p.x - x, p.y - y);
            if (dist <= maxDist && (!best || dist < best.dist)) {
              best = { id: obj.id, port, x: p.x, y: p.y, dist };
            }
          }
        }
        return best
          ? { id: best.id, port: best.port, x: best.x, y: best.y }
          : null;
      },
      [page.objects, viewport.zoom],
    );

    const handleStageMouseDown = useCallback(
      (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
        if (editingOverlay) {
          commitEditingOverlay();
        }

        const isMouse = "button" in e.evt;
        const mouseButton = isMouse ? (e.evt as MouseEvent).button : 0;

        if (tool === "hand" || spacePressed || mouseButton === 1) {
          isPanningRef.current = true;
          const clientX = isMouse
            ? (e.evt as MouseEvent).clientX
            : (e.evt as TouchEvent).touches[0]?.clientX ?? 0;
          const clientY = isMouse
            ? (e.evt as MouseEvent).clientY
            : (e.evt as TouchEvent).touches[0]?.clientY ?? 0;
          panOriginRef.current = {
            clientX,
            clientY,
            vpX: viewport.x,
            vpY: viewport.y,
          };
          return;
        }

        const pt = getCanvasPoint();
        if (!pt) return;
        onCursorMove?.(pt.x, pt.y);

        if (tool === "select") {
          const clickedOnEmpty = e.target === e.target.getStage();
          if (clickedOnEmpty) {
            onSelectIds([]);
            setHoveredConnectableId(null);
            setMarquee({
              startX: pt.x,
              startY: pt.y,
              endX: pt.x,
              endY: pt.y,
            });
          }
          return;
        }

        if (readOnly) return;

        if (tool === "pen" || tool === "highlighter") {
          onSelectIds([]);
          const pressure =
            "pressure" in e.evt && typeof (e.evt as PointerEvent).pressure === "number"
              ? Math.max(0.15, (e.evt as PointerEvent).pressure || 0.5)
              : 0.5;
          setLiveStroke([[pt.x, pt.y, pressure]]);
          return;
        }

        if (tool === "eraser") {
          onSelectIds([]);
          setErasingIds(new Set());
          markObjectsAtPointForErase(pt);
          return;
        }

        if (tool === "shape" || tool === "line" || tool === "arrow") {
          onSelectIds([]);
          setDraftGeom({
            startX: pt.x,
            startY: pt.y,
            endX: pt.x,
            endY: pt.y,
          });
          return;
        }

        if (tool === "text") {
          const palette =
            WHITEBOARD_SURFACE_THEMES[page.background.theme] ??
            WHITEBOARD_SURFACE_THEMES.dark_slate;
          const newId = createUuid();
          const textObj: WhiteboardObject<TextPayload> = {
            id: newId,
            type: "text",
            order_key: getNextObjectOrderKey(page),
            x: Math.round(pt.x),
            y: Math.round(pt.y),
            width: 280,
            height: 64,
            rotation: 0,
            opacity: 1,
            locked: false,
            style_mode: "clean",
            permissions: defaultObjectPermissions(),
            payload: {
              text: "",
              font_family: toolSettings.fontFamily,
              font_size: toolSettings.fontSize,
              font_weight: toolSettings.fontWeight,
              font_style: toolSettings.fontStyle,
              text_decoration: toolSettings.textDecoration,
              text_align: toolSettings.textAlign,
              color: toolSettings.strokeColor || palette.defaultInk,
              background_color: "transparent",
              padding: 8,
            },
          };
          onCommitCommand({
            type: "object.upsert",
            page_id: page.id,
            object: textObj,
          });
          onSelectIds([newId]);
          setEditingOverlay({ objectId: newId, mode: "text", value: "" });
          onToolAutoSwitch?.("select");
        }
      },
      [
        commitEditingOverlay,
        editingOverlay,
        getCanvasPoint,
        markObjectsAtPointForErase,
        onCommitCommand,
        onCursorMove,
        onSelectIds,
        onToolAutoSwitch,
        page,
        readOnly,
        spacePressed,
        tool,
        toolSettings,
        viewport.x,
        viewport.y,
      ],
    );

    const handleStageMouseMove = useCallback(
      (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
        if (isPanningRef.current) {
          const isMouse = "clientX" in e.evt;
          const clientX = isMouse
            ? (e.evt as MouseEvent).clientX
            : (e.evt as TouchEvent).touches[0]?.clientX ?? 0;
          const clientY = isMouse
            ? (e.evt as MouseEvent).clientY
            : (e.evt as TouchEvent).touches[0]?.clientY ?? 0;
          const dx = clientX - panOriginRef.current.clientX;
          const dy = clientY - panOriginRef.current.clientY;
          updateViewport({
            ...viewport,
            x: panOriginRef.current.vpX + dx,
            y: panOriginRef.current.vpY + dy,
          });
          return;
        }

        const pt = getCanvasPoint();
        if (!pt) return;
        onCursorMove?.(pt.x, pt.y);

        if (portDrag) {
          const target = findNearestConnectablePort(
            pt.x,
            pt.y,
            portDrag.fromObjectId,
          );
          setPortDrag((prev) =>
            prev
              ? {
                  ...prev,
                  curX: target ? target.x : pt.x,
                  curY: target ? target.y : pt.y,
                  target: target ?? undefined,
                }
              : null,
          );
          return;
        }

        if (marquee) {
          setMarquee((prev) =>
            prev ? { ...prev, endX: pt.x, endY: pt.y } : null,
          );
          return;
        }

        if (liveStroke) {
          const pressure =
            "pressure" in e.evt && typeof (e.evt as PointerEvent).pressure === "number"
              ? Math.max(0.15, (e.evt as PointerEvent).pressure || 0.5)
              : 0.5;
          setLiveStroke((prev) => {
            if (!prev) return prev;
            if (prev.length >= 3800) return prev;
            const last = prev[prev.length - 1];
            const distSq = (pt.x - last[0]) ** 2 + (pt.y - last[1]) ** 2;
            if (distSq < 2.2) return prev;
            const nextPts = [...prev, [pt.x, pt.y, pressure]];
            onLiveStrokeFrame?.(
              nextPts,
              toolSettings.strokeColor,
              tool === "highlighter"
                ? toolSettings.highlighterSize
                : toolSettings.penSize,
              tool === "highlighter" ? "highlighter" : "pen",
            );
            return nextPts;
          });
          return;
        }

        if (
          tool === "eraser" &&
          (erasingIds.size > 0 || (e.evt instanceof MouseEvent && e.evt.buttons === 1))
        ) {
          markObjectsAtPointForErase(pt);
          return;
        }

        if (draftGeom) {
          const shiftKey = "shiftKey" in e.evt && Boolean(e.evt.shiftKey);
          let endX = pt.x;
          let endY = pt.y;
          if (shiftKey && tool === "shape") {
            const dx = endX - draftGeom.startX;
            const dy = endY - draftGeom.startY;
            const side = Math.max(Math.abs(dx), Math.abs(dy));
            endX = draftGeom.startX + (dx >= 0 ? side : -side);
            endY = draftGeom.startY + (dy >= 0 ? side : -side);
          } else if (shiftKey && (tool === "line" || tool === "arrow")) {
            const dx = endX - draftGeom.startX;
            const dy = endY - draftGeom.startY;
            const dist = Math.hypot(dx, dy);
            const snappedAngle =
              Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
            endX = draftGeom.startX + Math.cos(snappedAngle) * dist;
            endY = draftGeom.startY + Math.sin(snappedAngle) * dist;
          }
          setDraftGeom((prev) => (prev ? { ...prev, endX, endY } : null));
        }
      },
      [
        draftGeom,
        erasingIds.size,
        findNearestConnectablePort,
        getCanvasPoint,
        liveStroke,
        markObjectsAtPointForErase,
        marquee,
        onCursorMove,
        onLiveStrokeFrame,
        portDrag,
        tool,
        toolSettings.highlighterSize,
        toolSettings.penSize,
        toolSettings.strokeColor,
        updateViewport,
        viewport,
      ],
    );

    const handleStageMouseUp = useCallback(() => {
      if (isPanningRef.current) {
        isPanningRef.current = false;
        return;
      }

      if (portDrag) {
        const sx = portDrag.startX;
        const sy = portDrag.startY;
        const ex = portDrag.target ? portDrag.target.x : portDrag.curX;
        const ey = portDrag.target ? portDrag.target.y : portDrag.curY;
        if (Math.hypot(ex - sx, ey - sy) >= 14) {
          const pad = 12;
          const minX = Math.min(sx, ex) - pad;
          const minY = Math.min(sy, ey) - pad;
          const w = Math.max(24, Math.abs(ex - sx) + pad * 2);
          const h = Math.max(24, Math.abs(ey - sy) + pad * 2);
          const newId = createUuid();
          const connObj: WhiteboardObject<LineArrowPayload> = {
            id: newId,
            type: "line_arrow",
            order_key: getNextObjectOrderKey(page),
            x: Math.round(minX),
            y: Math.round(minY),
            width: Math.round(w),
            height: Math.round(h),
            rotation: 0,
            opacity: 1,
            locked: false,
            style_mode: toolSettings.styleMode,
            permissions: defaultObjectPermissions(),
            payload: {
              kind: toolSettings.lineKind || "arrow",
              routing: toolSettings.lineRouting || "curved",
              points: [
                Number((sx - minX).toFixed(2)),
                Number((sy - minY).toFixed(2)),
                Number((ex - minX).toFixed(2)),
                Number((ey - minY).toFixed(2)),
              ],
              stroke: toolSettings.strokeColor,
              stroke_width: toolSettings.strokeWidth,
              dash: strokeDashFromPreset(toolSettings.strokeDash),
              rough_seed: Math.floor(Math.random() * 10000) + 1,
              from_object_id: portDrag.fromObjectId,
              from_port: portDrag.fromPort,
              to_object_id: portDrag.target?.id,
              to_port: portDrag.target?.port,
            },
          };
          onCommitCommand({
            type: "object.upsert",
            page_id: page.id,
            object: connObj,
          });
          onSelectIds([newId]);
        }
        setPortDrag(null);
        return;
      }

      if (marquee) {
        const minX = Math.min(marquee.startX, marquee.endX);
        const maxX = Math.max(marquee.startX, marquee.endX);
        const minY = Math.min(marquee.startY, marquee.endY);
        const maxY = Math.max(marquee.startY, marquee.endY);
        if (maxX - minX > 4 || maxY - minY > 4) {
          const hits = page.objects
            .filter(
              (o) =>
                !o.locked &&
                o.x + o.width >= minX &&
                o.x <= maxX &&
                o.y + o.height >= minY &&
                o.y <= maxY,
            )
            .map((o) => o.id);
          onSelectIds(hits);
        }
        setMarquee(null);
        return;
      }

      if (liveStroke && liveStroke.length > 0) {
        const norm = normalizeStrokePoints(
          liveStroke,
          tool === "highlighter" ? Math.ceil(toolSettings.highlighterSize / 2) + 4 : 8,
        );
        const strokeObj: WhiteboardObject<StrokePayload> = {
          id: createUuid(),
          type: "stroke",
          order_key: getNextObjectOrderKey(page),
          x: Number(norm.x.toFixed(2)),
          y: Number(norm.y.toFixed(2)),
          width: Number(norm.width.toFixed(2)),
          height: Number(norm.height.toFixed(2)),
          rotation: 0,
          opacity: 1,
          locked: false,
          style_mode: "clean",
          permissions: defaultObjectPermissions(),
          payload: {
            tool: tool === "highlighter" ? "highlighter" : "pen",
            color: toolSettings.strokeColor,
            size:
              tool === "highlighter"
                ? toolSettings.highlighterSize
                : toolSettings.penSize,
            opacity: tool === "highlighter" ? 0.38 : 1,
            smoothing: 0.55,
            thinning: tool === "highlighter" ? 0 : 0.55,
            streamline: 0.55,
            points: norm.points,
          },
        };
        onCommitCommand({
          type: "object.upsert",
          page_id: page.id,
          object: strokeObj,
        });
        setLiveStroke(null);
        return;
      }

      if (tool === "eraser" && erasingIds.size > 0) {
        onCommitCommand({
          type: "object.delete",
          page_id: page.id,
          object_ids: Array.from(erasingIds),
        });
        setErasingIds(new Set());
        return;
      }

      if (draftGeom) {
        const dx = draftGeom.endX - draftGeom.startX;
        const dy = draftGeom.endY - draftGeom.startY;
        const isClick = Math.hypot(dx, dy) < 8;

        if (tool === "shape") {
          const w = isClick ? 200 : Math.max(24, Math.abs(dx));
          const h = isClick ? 120 : Math.max(24, Math.abs(dy));
          const x = isClick
            ? draftGeom.startX - w / 2
            : Math.min(draftGeom.startX, draftGeom.endX);
          const y = isClick
            ? draftGeom.startY - h / 2
            : Math.min(draftGeom.startY, draftGeom.endY);
          const palette =
            WHITEBOARD_SURFACE_THEMES[page.background.theme] ??
            WHITEBOARD_SURFACE_THEMES.dark_slate;
          const newId = createUuid();
          const shapeObj: WhiteboardObject<ShapePayload> = {
            id: newId,
            type: "shape",
            order_key: getNextObjectOrderKey(page),
            x: Math.round(x),
            y: Math.round(y),
            width: Math.round(w),
            height: Math.round(h),
            rotation: 0,
            opacity: 1,
            locked: false,
            style_mode: toolSettings.styleMode,
            permissions: defaultObjectPermissions(),
            payload: {
              shape_kind: toolSettings.shapeKind,
              fill: toolSettings.fillColor,
              stroke: toolSettings.strokeColor,
              stroke_width: toolSettings.strokeWidth,
              dash: strokeDashFromPreset(toolSettings.strokeDash),
              corner_radius: toolSettings.shapeKind === "rounded_rect" ? 14 : 0,
              rough_seed: Math.floor(Math.random() * 10000) + 1,
              label: "",
              label_color: palette.defaultInk,
              label_font_size: 18,
              font_family: toolSettings.fontFamily,
              font_weight: toolSettings.fontWeight,
              font_style: toolSettings.fontStyle,
              text_decoration: toolSettings.textDecoration,
              text_align: "center",
            },
          };
          onCommitCommand({
            type: "object.upsert",
            page_id: page.id,
            object: shapeObj,
          });
          onSelectIds([newId]);
          onToolAutoSwitch?.("select");
        } else if (tool === "line" || tool === "arrow") {
          const sx = draftGeom.startX;
          const sy = draftGeom.startY;
          const ex = isClick ? sx + 180 : draftGeom.endX;
          const ey = isClick ? sy : draftGeom.endY;

          const findConnectableAt = (px: number, py: number) =>
            [...page.objects]
              .reverse()
              .find(
                (o) =>
                  (o.type === "diagram_node" || o.type === "shape") &&
                  px >= o.x - 10 &&
                  px <= o.x + o.width + 10 &&
                  py >= o.y - 10 &&
                  py <= o.y + o.height + 10,
              );
          const fromNode = findConnectableAt(sx, sy);
          const toNode = findConnectableAt(ex, ey);
          const boundTo =
            toNode && (!fromNode || toNode.id !== fromNode.id)
              ? toNode.id
              : undefined;

          const pad = 12;
          const minX = Math.min(sx, ex) - pad;
          const minY = Math.min(sy, ey) - pad;
          const w = Math.max(24, Math.abs(ex - sx) + pad * 2);
          const h = Math.max(24, Math.abs(ey - sy) + pad * 2);
          const newId = createUuid();
          const lineObj: WhiteboardObject<LineArrowPayload> = {
            id: newId,
            type: "line_arrow",
            order_key: getNextObjectOrderKey(page),
            x: Math.round(minX),
            y: Math.round(minY),
            width: Math.round(w),
            height: Math.round(h),
            rotation: 0,
            opacity: 1,
            locked: false,
            style_mode: toolSettings.styleMode,
            permissions: defaultObjectPermissions(),
            payload: {
              kind: tool === "line" ? "line" : toolSettings.lineKind,
              routing: toolSettings.lineRouting,
              points: [
                Number((sx - minX).toFixed(2)),
                Number((sy - minY).toFixed(2)),
                Number((ex - minX).toFixed(2)),
                Number((ey - minY).toFixed(2)),
              ],
              stroke: toolSettings.strokeColor,
              stroke_width: toolSettings.strokeWidth,
              dash: strokeDashFromPreset(toolSettings.strokeDash),
              rough_seed: Math.floor(Math.random() * 10000) + 1,
              from_object_id: fromNode?.id,
              to_object_id: boundTo,
            },
          };
          onCommitCommand({
            type: "object.upsert",
            page_id: page.id,
            object: lineObj,
          });
          onSelectIds([newId]);
          onToolAutoSwitch?.("select");
        }

        setDraftGeom(null);
      }
    }, [
      draftGeom,
      erasingIds,
      liveStroke,
      marquee,
      onCommitCommand,
      onSelectIds,
      onToolAutoSwitch,
      page,
      portDrag,
      tool,
      toolSettings,
    ]);

    const handleWheel = useCallback(
      (e: Konva.KonvaEventObject<WheelEvent>) => {
        e.evt.preventDefault();
        const stage = stageRef.current;
        if (!stage) return;
        const ptr = stage.getPointerPosition();
        if (!ptr) return;

        const zoomFactor = e.evt.deltaY < 0 ? 1.09 : 1 / 1.09;
        const nextZoom = Math.max(0.2, Math.min(4, viewport.zoom * zoomFactor));
        const worldX = (ptr.x - viewport.x) / viewport.zoom;
        const worldY = (ptr.y - viewport.y) / viewport.zoom;
        updateViewport({
          zoom: nextZoom,
          x: ptr.x - worldX * nextZoom,
          y: ptr.y - worldY * nextZoom,
        });
      },
      [updateViewport, viewport],
    );

    const liveStrokePath = useMemo(() => {
      if (!liveStroke || liveStroke.length === 0) return "";
      return buildFreehandSvgPath({
        tool: tool === "highlighter" ? "highlighter" : "pen",
        color: toolSettings.strokeColor,
        size:
          tool === "highlighter"
            ? toolSettings.highlighterSize
            : toolSettings.penSize,
        opacity: tool === "highlighter" ? 0.38 : 1,
        smoothing: 0.55,
        thinning: tool === "highlighter" ? 0 : 0.55,
        streamline: 0.55,
        points: liveStroke,
      });
    }, [liveStroke, tool, toolSettings]);

    const portPreviewGeom = useMemo(() => {
      if (!portDrag) return null;
      return buildConnectorGeometry({
        kind: toolSettings.lineKind || "arrow",
        routing: toolSettings.lineRouting || "curved",
        points: [portDrag.startX, portDrag.startY, portDrag.curX, portDrag.curY],
        stroke: toolSettings.strokeColor,
        stroke_width: toolSettings.strokeWidth,
        from_port: portDrag.fromPort,
        to_port: portDrag.target?.port,
      });
    }, [portDrag, toolSettings]);

    const draftConnectorGeom = useMemo(() => {
      if (!draftGeom || (tool !== "line" && tool !== "arrow")) return null;
      return buildConnectorGeometry({
        kind: tool === "line" ? "line" : toolSettings.lineKind,
        routing: toolSettings.lineRouting,
        points: [draftGeom.startX, draftGeom.startY, draftGeom.endX, draftGeom.endY],
        stroke: toolSettings.strokeColor,
        stroke_width: toolSettings.strokeWidth,
      });
    }, [draftGeom, tool, toolSettings]);

    // Connectable nodes currently displaying 4 cardinal port dots (N/E/S/W)
    const portDisplayNodes = useMemo(() => {
      if (readOnly || tool !== "select" || editingOverlay) return [];
      const ids = new Set<string>();
      if (hoveredConnectableId) ids.add(hoveredConnectableId);
      if (selectedIds.length === 1) ids.add(selectedIds[0]);
      if (portDrag?.target) ids.add(portDrag.target.id);
      return page.objects.filter(
        (o) =>
          ids.has(o.id) &&
          !o.locked &&
          (o.type === "diagram_node" || o.type === "shape"),
      );
    }, [
      editingOverlay,
      hoveredConnectableId,
      page.objects,
      portDrag?.target,
      readOnly,
      selectedIds,
      tool,
    ]);

    const editingObject = useMemo(
      () =>
        editingOverlay
          ? page.objects.find((o) => o.id === editingOverlay.objectId) ?? null
          : null,
      [editingOverlay, page.objects],
    );

    const cursorClass =
      tool === "hand" || spacePressed
        ? "cursor-grab active:cursor-grabbing"
        : portDrag ||
            tool === "pen" ||
            tool === "highlighter" ||
            tool === "shape" ||
            tool === "line" ||
            tool === "arrow"
          ? "cursor-crosshair"
          : tool === "text"
            ? "cursor-text"
            : tool === "eraser"
              ? "cursor-cell"
              : "cursor-default";

    const activeCanvasPalette =
      WHITEBOARD_SURFACE_THEMES[page.background.theme] ??
      WHITEBOARD_SURFACE_THEMES.dark_slate;
    const isLightCanvas = isLightCanvasTheme(page.background.theme);

    return (
      <div
        ref={containerRef}
        style={{ backgroundColor: activeCanvasPalette.canvasFill }}
        className={`relative h-full w-full overflow-hidden select-none ${cursorClass}`}
      >
        <Stage
          ref={stageRef}
          width={stageSize.width}
          height={stageSize.height}
          x={viewport.x}
          y={viewport.y}
          scaleX={viewport.zoom}
          scaleY={viewport.zoom}
          onMouseDown={handleStageMouseDown}
          onMouseMove={handleStageMouseMove}
          onMouseUp={handleStageMouseUp}
          onTouchStart={handleStageMouseDown}
          onTouchMove={handleStageMouseMove}
          onTouchEnd={handleStageMouseUp}
          onWheel={handleWheel}
        >
          {/* Layer 1: Infinite or Framed surface & dynamic procedural grid */}
          <PageBackgroundLayer
            page={page}
            viewport={viewport}
            stageSize={stageSize}
          />

          {/* Layer 2: Canonical whiteboard-core objects */}
          <Layer>
            {sortedObjects.map((obj) => (
              <WhiteboardObjectNode
                key={obj.id}
                obj={obj}
                isSelected={selectedIds.includes(obj.id)}
                isEditingText={editingOverlay?.objectId === obj.id}
                isMarkedForErase={erasingIds.has(obj.id)}
                canInteract={!readOnly}
                isSelectTool={tool === "select"}
                onSelectObject={handleSelectObject}
                onStartEdit={handleStartEdit}
                onHoverConnectable={setHoveredConnectableId}
                onUpdatePayload={handleUpdateObjectPayload}
                onDragMove={handleObjectDragMove}
                onDragEnd={handleObjectDragEnd}
                onTransformEnd={handleObjectTransformEnd}
                registerNodeRef={registerNodeRef}
              />
            ))}
          </Layer>

          {/* Layer 3: Live 60fps ink / shape / arrow / port connector creation preview */}
          <Layer listening={false}>
            {(remoteInkPreviews ?? [])
              .filter((r) => r.pageId === page.id && r.points.length > 0)
              .map((r) => (
                <Path
                  key={`remote-ink-${r.userId}`}
                  data={buildFreehandSvgPath({
                    tool: r.tool,
                    color: r.color,
                    size: r.size,
                    opacity: r.tool === "highlighter" ? 0.35 : 0.9,
                    smoothing: 0.55,
                    thinning: r.tool === "highlighter" ? 0 : 0.55,
                    streamline: 0.55,
                    points: r.points,
                  })}
                  fill={r.color}
                  opacity={r.tool === "highlighter" ? 0.35 : 0.9}
                />
              ))}
            {liveStrokePath && (
              <Path
                data={liveStrokePath}
                fill={toolSettings.strokeColor}
                opacity={tool === "highlighter" ? 0.38 : 1}
              />
            )}

            {draftGeom && tool === "shape" && (
              <Rect
                x={Math.min(draftGeom.startX, draftGeom.endX)}
                y={Math.min(draftGeom.startY, draftGeom.endY)}
                width={Math.max(4, Math.abs(draftGeom.endX - draftGeom.startX))}
                height={Math.max(4, Math.abs(draftGeom.endY - draftGeom.startY))}
                fill={toolSettings.fillColor === "none" ? "transparent" : toolSettings.fillColor}
                stroke={toolSettings.strokeColor}
                strokeWidth={toolSettings.strokeWidth}
                dash={[6, 4]}
                cornerRadius={toolSettings.shapeKind === "rounded_rect" ? 14 : 0}
              />
            )}

            {draftGeom && draftConnectorGeom && (tool === "line" || tool === "arrow") && (
              <>
                {draftConnectorGeom.routing === "curved" ? (
                  <Path
                    data={draftConnectorGeom.curveSvgPath}
                    stroke={toolSettings.strokeColor}
                    strokeWidth={toolSettings.strokeWidth}
                    dash={[6, 4]}
                  />
                ) : draftConnectorGeom.routing === "elbow" ? (
                  <Line
                    points={draftConnectorGeom.elbowPoints}
                    stroke={toolSettings.strokeColor}
                    strokeWidth={toolSettings.strokeWidth}
                    dash={[6, 4]}
                  />
                ) : (
                  <Arrow
                    points={[
                      draftGeom.startX,
                      draftGeom.startY,
                      draftGeom.endX,
                      draftGeom.endY,
                    ]}
                    stroke={toolSettings.strokeColor}
                    fill={toolSettings.strokeColor}
                    strokeWidth={toolSettings.strokeWidth}
                    pointerLength={tool === "line" ? 0 : 12}
                    pointerWidth={tool === "line" ? 0 : 10}
                    dash={[6, 4]}
                  />
                )}
                {(draftConnectorGeom.routing === "curved" ||
                  draftConnectorGeom.routing === "elbow") &&
                  draftConnectorGeom.endArrowPath && (
                    <Path
                      data={draftConnectorGeom.endArrowPath}
                      fill={toolSettings.strokeColor}
                    />
                  )}
              </>
            )}

            {portDrag && portPreviewGeom && (
              <>
                {portPreviewGeom.routing === "curved" ? (
                  <Path
                    data={portPreviewGeom.curveSvgPath}
                    stroke="#8FAF94"
                    strokeWidth={Math.max(2, toolSettings.strokeWidth)}
                    dash={[6, 4]}
                  />
                ) : portPreviewGeom.routing === "elbow" ? (
                  <Line
                    points={portPreviewGeom.elbowPoints}
                    stroke="#8FAF94"
                    strokeWidth={Math.max(2, toolSettings.strokeWidth)}
                    dash={[6, 4]}
                  />
                ) : (
                  <Line
                    points={[
                      portDrag.startX,
                      portDrag.startY,
                      portDrag.curX,
                      portDrag.curY,
                    ]}
                    stroke="#8FAF94"
                    strokeWidth={Math.max(2, toolSettings.strokeWidth)}
                    dash={[6, 4]}
                  />
                )}
                {portPreviewGeom.endArrowPath && (
                  <Path data={portPreviewGeom.endArrowPath} fill="#8FAF94" />
                )}
              </>
            )}
          </Layer>

          {/* Layer 4: Smart Guides, Hover Port Dots, Selection Transformer & Marquee */}
          <Layer>
            {activeGuides.map((guide, idx) => (
              <Line
                key={`sg-${idx}`}
                points={
                  guide.orientation === "v"
                    ? [guide.pos, guide.start, guide.pos, guide.end]
                    : [guide.start, guide.pos, guide.end, guide.pos]
                }
                stroke={guide.kind === "center" ? "#D6C29F" : "#8FAF94"}
                strokeWidth={1.25 / Math.max(0.25, viewport.zoom)}
                dash={[4 / Math.max(0.25, viewport.zoom), 4 / Math.max(0.25, viewport.zoom)]}
                listening={false}
              />
            ))}

            {marquee && (
              <Rect
                x={Math.min(marquee.startX, marquee.endX)}
                y={Math.min(marquee.startY, marquee.endY)}
                width={Math.abs(marquee.endX - marquee.startX)}
                height={Math.abs(marquee.endY - marquee.startY)}
                fill="rgba(143, 175, 148, 0.14)"
                stroke="#8FAF94"
                strokeWidth={1.2 / viewport.zoom}
                dash={[5 / viewport.zoom, 4 / viewport.zoom]}
                listening={false}
              />
            )}

            {/* 4 Magnetic Cardinal Port Dots on hovered/selected diagram nodes & shapes */}
            {portDisplayNodes.map((node) =>
              CARDINAL_PORTS.map((port) => {
                const pos = getPortCoordinates(node, port);
                const isTargetSnap =
                  portDrag?.target?.id === node.id &&
                  portDrag?.target?.port === port;
                const radius = (isTargetSnap ? 6.5 : 4.8) / Math.max(0.45, viewport.zoom);
                return (
                  <Circle
                    key={`port-${node.id}-${port}`}
                    x={pos.x}
                    y={pos.y}
                    radius={radius}
                    fill={isTargetSnap ? "#D6C29F" : "#8FAF94"}
                    stroke="#101411"
                    strokeWidth={1.6 / Math.max(0.45, viewport.zoom)}
                    hitStrokeWidth={12 / Math.max(0.45, viewport.zoom)}
                    onMouseDown={(e) => {
                      e.cancelBubble = true;
                      setPortDrag({
                        fromObjectId: node.id,
                        fromPort: port,
                        startX: pos.x,
                        startY: pos.y,
                        curX: pos.x,
                        curY: pos.y,
                      });
                    }}
                  />
                );
              }),
            )}

            <Transformer
              ref={transformerRef}
              rotateEnabled
              borderStroke="#8FAF94"
              borderStrokeWidth={1.5}
              anchorStroke="#8FAF94"
              anchorFill="#101411"
              anchorSize={8}
              anchorCornerRadius={2}
              boundBoxFunc={(oldBox, newBox) => {
                if (newBox.width < 16 || newBox.height < 16) return oldBox;
                return newBox;
              }}
            />
          </Layer>
        </Stage>

        {/* Camera-Synced React DOM Overlay Plane (ADR 0008: KaTeX, English Tiles, Resource Attachments, Inline Editors) */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            style={{
              transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
              transformOrigin: "0 0",
            }}
            className="absolute left-0 top-0"
          >
            <DomOverlayEducationalNodes
              boardId={boardId}
              canvasTheme={page.background.theme}
              objects={sortedObjects}
              editingObjectId={editingOverlay?.objectId ?? null}
              readOnly={readOnly}
              resourceAvailability={resourceAvailability}
              onUpdateObjectPayload={handleUpdateObjectPayload}
              onOpenActivityMonitor={onOpenActivityMonitor}
            />

            {/* Soft text-focus presence badges from remote collaborators (ADR 0008) */}
            {(remoteTextFocuses ?? [])
              .filter((f) => f.pageId === page.id && f.objectId)
              .map((f) => {
                const targetObj = sortedObjects.find((o) => o.id === f.objectId);
                if (!targetObj) return null;
                return (
                  <div
                    key={`focus-${f.userId}-${f.objectId}`}
                    style={{
                      left: targetObj.x,
                      top: Math.max(0, targetObj.y - 26),
                    }}
                    className="pointer-events-none absolute z-30 rounded-full border border-ochre/60 bg-card/95 px-2.5 py-0.5 text-[10px] font-medium text-ochre backdrop-blur-md"
                  >
                    {f.label} is editing...
                  </div>
                );
              })}

            {/* Live ephemeral cursors from remote participants */}
            {(remoteCursors ?? [])
              .filter((c) => c.pageId === page.id)
              .map((c) => (
                <div
                  key={`cursor-${c.userId}`}
                  style={{
                    left: c.x,
                    top: c.y,
                  }}
                  className="pointer-events-none absolute z-40 flex items-center gap-1 -translate-x-0.5 -translate-y-0.5"
                >
                  <span
                    style={{ backgroundColor: c.color || "#8FAF94" }}
                    className="h-2.5 w-2.5 rounded-full ring-2 ring-background"
                  />
                  <span className="rounded-full border border-border bg-card/92 px-2 py-0.5 text-[10px] font-medium text-foreground whitespace-nowrap">
                    {c.label}
                  </span>
                </div>
              ))}

            {editingOverlay && editingObject && editingOverlay.mode === "text" && (() => {
              const tp = editingObject.payload as TextPayload;
              return (
                <textarea
                  autoFocus
                  value={editingOverlay.value}
                  onChange={(e) =>
                    setEditingOverlay({
                      ...editingOverlay,
                      value: e.target.value,
                    })
                  }
                  onBlur={commitEditingOverlay}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      commitEditingOverlay();
                    }
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                      e.preventDefault();
                      commitEditingOverlay();
                    }
                  }}
                  style={{
                    left: editingObject.x,
                    top: editingObject.y,
                    width: Math.max(160, editingObject.width),
                    minHeight: Math.max(48, editingObject.height),
                    transform: editingObject.rotation
                      ? `rotate(${editingObject.rotation}deg)`
                      : undefined,
                    transformOrigin: "0 0",
                    fontSize: tp.font_size || 22,
                    fontFamily: resolveFontFamilyCss(tp.font_family),
                    fontWeight:
                      tp.font_weight === "bold"
                        ? 700
                        : tp.font_weight === "semibold"
                          ? 600
                          : tp.font_weight === "medium"
                            ? 500
                            : 400,
                    fontStyle: tp.font_style || "normal",
                    textDecoration:
                      tp.text_decoration === "underline" ? "underline" : "none",
                    textAlign: tp.text_align || "left",
                    color: tp.color || activeCanvasPalette.defaultInk,
                    backgroundColor:
                      tp.background_color && tp.background_color !== "transparent"
                        ? tp.background_color
                        : isLightCanvas
                          ? "rgba(255, 255, 255, 0.94)"
                          : "rgba(19, 27, 22, 0.90)",
                    padding: `${tp.padding ?? 8}px`,
                    lineHeight: 1.34,
                  }}
                  placeholder="Type text..."
                  className="pointer-events-auto absolute resize-none rounded-lg border-2 border-primary outline-none"
                />
              );
            })()}

            {editingOverlay && editingObject && editingOverlay.mode === "shape_label" && (() => {
              const sp = editingObject.payload as ShapePayload;
              return (
                <input
                  autoFocus
                  type="text"
                  value={editingOverlay.value}
                  onChange={(e) =>
                    setEditingOverlay({
                      ...editingOverlay,
                      value: e.target.value,
                    })
                  }
                  onBlur={commitEditingOverlay}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "Escape") {
                      e.preventDefault();
                      commitEditingOverlay();
                    }
                  }}
                  style={{
                    left: editingObject.x + 12,
                    top: editingObject.y + editingObject.height / 2 - 20,
                    width: Math.max(80, editingObject.width - 24),
                    height: 40,
                    color: sp.label_color || activeCanvasPalette.defaultInk,
                    backgroundColor: isLightCanvas
                      ? "rgba(255, 255, 255, 0.95)"
                      : "rgba(19, 27, 22, 0.92)",
                    fontSize: sp.label_font_size || 18,
                    fontFamily: resolveFontFamilyCss(sp.font_family),
                    fontWeight:
                      sp.font_weight === "bold" || sp.font_weight === "semibold"
                        ? 700
                        : 400,
                    fontStyle: sp.font_style || "normal",
                  }}
                  placeholder="Shape label..."
                  className="pointer-events-auto absolute rounded-md border-2 border-primary px-2 text-center outline-none"
                />
              );
            })()}

            {editingOverlay &&
              editingObject &&
              (editingOverlay.mode === "diagram_title" ||
                editingOverlay.mode === "math_latex" ||
                editingOverlay.mode === "english_sentence" ||
                editingOverlay.mode === "chart_title" ||
                editingOverlay.mode === "sticker_label") && (
                <input
                  autoFocus
                  type="text"
                  value={editingOverlay.value}
                  onChange={(e) =>
                    setEditingOverlay({
                      ...editingOverlay,
                      value: e.target.value,
                    })
                  }
                  onBlur={commitEditingOverlay}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "Escape") {
                      e.preventDefault();
                      commitEditingOverlay();
                    }
                  }}
                  style={{
                    left: editingObject.x + 12,
                    top:
                      editingOverlay.mode === "chart_title"
                        ? editingObject.y + 8
                        : editingOverlay.mode === "sticker_label"
                          ? editingObject.y + editingObject.height * 0.66
                          : editingObject.y + editingObject.height / 2 - 20,
                    width: Math.max(120, editingObject.width - 24),
                    height: editingOverlay.mode === "chart_title" ? 32 : 40,
                    color: activeCanvasPalette.defaultInk,
                    backgroundColor: isLightCanvas
                      ? "rgba(255, 255, 255, 0.96)"
                      : "rgba(19, 27, 22, 0.95)",
                  }}
                  placeholder={
                    editingOverlay.mode === "math_latex"
                      ? "LaTeX e.g. \\frac{a}{b} + c^2"
                      : editingOverlay.mode === "english_sentence"
                        ? "Type an English sentence..."
                        : editingOverlay.mode === "chart_title"
                          ? "Chart title..."
                          : editingOverlay.mode === "sticker_label"
                            ? "Sticker caption..."
                            : "Node title..."
                  }
                  className={`pointer-events-auto absolute rounded-md border-2 border-primary px-2.5 text-sm outline-none ${
                    editingOverlay.mode === "math_latex"
                      ? "text-center font-mono"
                      : editingOverlay.mode === "chart_title"
                        ? "text-left font-medium"
                        : "text-center"
                  }`}
                />
              )}
          </div>
        </div>
      </div>
    );
  },
);
