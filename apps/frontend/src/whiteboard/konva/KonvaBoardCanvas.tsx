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
import {
  Arrow,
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
  WHITEBOARD_SURFACE_THEMES,
  type LineArrowKind,
  type LineArrowPayload,
  type ShapeKind,
  type ShapePayload,
  type StrokePayload,
  type TextPayload,
  type WhiteboardObject,
  type WhiteboardPage,
  type WhiteboardStyleMode,
} from "@/whiteboard/core/schema";
import {
  buildCleanShapeSvgPath,
  buildFreehandSvgPath,
  buildRoughLinePaths,
  buildRoughShapePaths,
  normalizeStrokePoints,
} from "./geometryUtils";

export interface KonvaToolSettings {
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  penSize: number;
  highlighterSize: number;
  shapeKind: ShapeKind;
  lineKind: LineArrowKind;
  styleMode: WhiteboardStyleMode;
  fontSize: number;
  fontFamily: "Inter" | "Fredoka" | "JetBrains Mono";
}

export interface KonvaBoardHandle {
  fitToPage: () => void;
  zoomBy: (factor: number) => void;
  resetZoom: () => void;
  exportPngDataUrl: () => string | null;
}

interface KonvaBoardCanvasProps {
  page: WhiteboardPage;
  readOnly: boolean;
  tool: WhiteboardToolId;
  toolSettings: KonvaToolSettings;
  selectedIds: string[];
  onSelectIds: (ids: string[]) => void;
  onCommitCommand: (cmd: WhiteboardCommand) => void;
  onViewportChange?: (vp: WhiteboardViewport) => void;
  onToolAutoSwitch?: (nextTool: WhiteboardToolId) => void;
}

interface EditingOverlayState {
  objectId: string;
  mode: "text" | "shape_label";
  value: string;
}

interface DraftGeometry {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

const PageBackgroundLayer = memo(function PageBackgroundLayer({
  page,
}: {
  page: WhiteboardPage;
}) {
  const palette =
    WHITEBOARD_SURFACE_THEMES[page.background.theme] ??
    WHITEBOARD_SURFACE_THEMES.dark_slate;
  const gridSize = Math.max(12, page.background.grid_size || 32);

  return (
    <Layer listening={false}>
      {/* Page drop card surface */}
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

      {/* Procedural single-pass Canvas2D grid */}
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

                // Axis tick marks
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                for (let x = gridSize; x < w; x += gridSize) {
                  ctx.moveTo(x, cy - 5);
                  ctx.lineTo(x, cy + 5);
                }
                for (let y = gridSize; y < h; y += gridSize) {
                  ctx.moveTo(cx - 5, y);
                  ctx.lineTo(cx + 5, y);
                }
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
              // Left margin line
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

  const roughLine = useMemo(() => {
    if (obj.type !== "line_arrow" || obj.style_mode !== "sketch") return null;
    return buildRoughLinePaths(obj.payload as LineArrowPayload);
  }, [obj.type, obj.style_mode, obj.payload]);

  const draggable = canInteract && isSelectTool && !obj.locked;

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
      onDblClick={(e) => {
        if (!canInteract || obj.locked) return;
        if (obj.type === "text" || obj.type === "shape") {
          e.cancelBubble = true;
          onStartEdit(obj);
        }
      }}
      onDblTap={(e) => {
        if (!canInteract || obj.locked) return;
        if (obj.type === "text" || obj.type === "shape") {
          e.cancelBubble = true;
          onStartEdit(obj);
        }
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
                fontFamily="Inter, sans-serif"
                align="center"
                verticalAlign="middle"
                listening={false}
              />
            )}
          </>
        );
      })()}

      {obj.type === "line_arrow" && (() => {
        const lp = obj.payload as LineArrowPayload;
        return (
          <>
            {obj.style_mode === "sketch" && roughLine ? (
              roughLine.strokePaths.map((d, idx) => (
                <Path
                  key={`rl-${idx}`}
                  data={d}
                  stroke={lp.stroke}
                  strokeWidth={Math.max(1.5, lp.stroke_width || 3)}
                  lineCap="round"
                  lineJoin="round"
                />
              ))
            ) : lp.kind === "line" ? (
              <Line
                points={lp.points}
                stroke={lp.stroke}
                strokeWidth={lp.stroke_width || 3}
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
                strokeWidth={lp.stroke_width || 3}
                dash={lp.dash}
                pointerLength={Math.max(10, (lp.stroke_width || 3) * 4)}
                pointerWidth={Math.max(10, (lp.stroke_width || 3) * 3.5)}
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
        const fontStyleStr = [
          tp.font_weight === "bold" || tp.font_weight === "semibold" ? "bold" : "",
          tp.font_style === "italic" ? "italic" : "",
        ]
          .filter(Boolean)
          .join(" ") || "normal";

        return (
          <>
            {tp.background_color && tp.background_color !== "transparent" && (
              <Rect
                x={0}
                y={0}
                width={obj.width}
                height={obj.height}
                fill={tp.background_color}
                cornerRadius={8}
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
                fontFamily={
                  tp.font_family === "Fredoka"
                    ? "Fredoka, Inter, sans-serif"
                    : tp.font_family === "JetBrains Mono"
                      ? "ui-monospace, SFMono-Regular, monospace"
                      : "Inter, sans-serif"
                }
                fontStyle={fontStyleStr}
                align={tp.text_align || "left"}
                lineHeight={1.32}
                wrap="word"
              />
            )}
          </>
        );
      })()}

      {/* Forward-compatible fallback badge for Slice 5b/5c typed educational objects */}
      {obj.type !== "stroke" &&
        obj.type !== "shape" &&
        obj.type !== "line_arrow" &&
        obj.type !== "text" && (
          <>
            <Rect
              x={0}
              y={0}
              width={obj.width}
              height={obj.height}
              fill="rgba(24, 31, 26, 0.85)"
              stroke="#8FAF94"
              strokeWidth={1.5}
              dash={[6, 4]}
              cornerRadius={12}
            />
            <Text
              x={12}
              y={12}
              width={Math.max(40, obj.width - 24)}
              height={Math.max(24, obj.height - 24)}
              text={`Educational Object\n(${obj.type.replace(/_/g, " ")})`}
              fill="#D6C29F"
              fontSize={14}
              fontFamily="Inter, sans-serif"
              align="center"
              verticalAlign="middle"
            />
          </>
        )}
    </Group>
  );
});

export const KonvaBoardCanvas = forwardRef<KonvaBoardHandle, KonvaBoardCanvasProps>(
  function KonvaBoardCanvas(
    {
      page,
      readOnly,
      tool,
      toolSettings,
      selectedIds,
      onSelectIds,
      onCommitCommand,
      onViewportChange,
      onToolAutoSwitch,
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
      zoom: 0.72,
    });
    const [spacePressed, setSpacePressed] = useState(false);

    // Live interaction states
    const [liveStroke, setLiveStroke] = useState<number[][] | null>(null);
    const [draftGeom, setDraftGeom] = useState<DraftGeometry | null>(null);
    const [marquee, setMarquee] = useState<DraftGeometry | null>(null);
    const [erasingIds, setErasingIds] = useState<Set<string>>(new Set());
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
      const next = computeFitViewport(
        page.width,
        page.height,
        stageSize.width,
        stageSize.height,
        64,
      );
      updateViewport(next);
    }, [page.width, page.height, stageSize.width, stageSize.height, updateViewport]);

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
      if (readOnly || tool !== "select" || editingOverlay) {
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
    }, [selectedIds, page.objects, readOnly, tool, editingOverlay]);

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
          const x = (stageSize.width - page.width * nextZoom) / 2;
          const y = (stageSize.height - page.height * nextZoom) / 2;
          updateViewport({ x, y, zoom: nextZoom });
        },
        exportPngDataUrl: () => {
          const stage = stageRef.current;
          if (!stage) return null;
          return stage.toDataURL({ pixelRatio: 2 });
        },
      }),
      [fitToPage, page.height, page.width, stageSize.height, stageSize.width, updateViewport, viewport],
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
        }
      }
      setEditingOverlay(null);
    }, [editingOverlay, onCommitCommand, page.id, page.objects]);

    const handleSelectObject = useCallback(
      (obj: WhiteboardObject, additive: boolean) => {
        // Selecting any object in a group selects the entire group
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
      }
    }, []);

    const handleObjectDragEnd = useCallback(
      (obj: WhiteboardObject, newX: number, newY: number) => {
        const dx = newX - obj.x;
        const dy = newY - obj.y;
        if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) return;

        // If dragging part of a multi-selection, translate all selected unlocked objects cleanly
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

        // Reset Konva scale so canonical width/height owns dimensions cleanly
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
        for (const obj of page.objects) {
          if (obj.locked) continue;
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
      [page.objects, viewport.zoom],
    );

    const handleStageMouseDown = useCallback(
      (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
        if (editingOverlay) {
          commitEditingOverlay();
        }

        const isMouse = "button" in e.evt;
        const mouseButton = isMouse ? (e.evt as MouseEvent).button : 0;

        // Panning via Hand tool, Spacebar, or Middle-Mouse button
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

        if (tool === "select") {
          const clickedOnEmpty = e.target === e.target.getStage();
          if (clickedOnEmpty) {
            onSelectIds([]);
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
              font_weight: "normal",
              font_style: "normal",
              text_align: "left",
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
        onSelectIds,
        onToolAutoSwitch,
        page,
        readOnly,
        spacePressed,
        tool,
        toolSettings.fontFamily,
        toolSettings.fontSize,
        toolSettings.strokeColor,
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
            return [...prev, [pt.x, pt.y, pressure]];
          });
          return;
        }

        if (tool === "eraser" && (erasingIds.size > 0 || (e.evt instanceof MouseEvent && e.evt.buttons === 1))) {
          markObjectsAtPointForErase(pt);
          return;
        }

        if (draftGeom) {
          setDraftGeom((prev) =>
            prev ? { ...prev, endX: pt.x, endY: pt.y } : null,
          );
        }
      },
      [
        draftGeom,
        erasingIds.size,
        getCanvasPoint,
        liveStroke,
        markObjectsAtPointForErase,
        marquee,
        tool,
        updateViewport,
        viewport,
      ],
    );

    const handleStageMouseUp = useCallback(() => {
      if (isPanningRef.current) {
        isPanningRef.current = false;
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
              corner_radius: toolSettings.shapeKind === "rounded_rect" ? 14 : 0,
              rough_seed: Math.floor(Math.random() * 10000) + 1,
              label: "",
              label_color: palette.defaultInk,
              label_font_size: 18,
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
              points: [
                Number((sx - minX).toFixed(2)),
                Number((sy - minY).toFixed(2)),
                Number((ex - minX).toFixed(2)),
                Number((ey - minY).toFixed(2)),
              ],
              stroke: toolSettings.strokeColor,
              stroke_width: toolSettings.strokeWidth,
              rough_seed: Math.floor(Math.random() * 10000) + 1,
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

        // Trackpad/mouse wheel zoom around cursor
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
        : tool === "pen" || tool === "highlighter" || tool === "shape" || tool === "line" || tool === "arrow"
          ? "cursor-crosshair"
          : tool === "text"
            ? "cursor-text"
            : tool === "eraser"
              ? "cursor-cell"
              : "cursor-default";

    return (
      <div
        ref={containerRef}
        className={`relative h-full w-full overflow-hidden select-none bg-[#0D110E]/85 ${cursorClass}`}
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
          {/* Layer 1: Isolated page surface & procedural grid */}
          <PageBackgroundLayer page={page} />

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
                onDragEnd={handleObjectDragEnd}
                onTransformEnd={handleObjectTransformEnd}
                registerNodeRef={registerNodeRef}
              />
            ))}
          </Layer>

          {/* Layer 3: Live 60fps ink / shape / arrow creation preview */}
          <Layer listening={false}>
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

            {draftGeom && (tool === "line" || tool === "arrow") && (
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
          </Layer>

          {/* Layer 4: Selection Transformer & Marquee box */}
          <Layer>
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

        {/* Camera-Synced React DOM Overlay Plane (ADR 0008: text editing today; KaTeX/charts/PixiJS in 5b–5c) */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            style={{
              transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
              transformOrigin: "0 0",
            }}
            className="absolute left-0 top-0"
          >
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
                    fontFamily:
                      tp.font_family === "Fredoka"
                        ? "Fredoka, Inter, sans-serif"
                        : tp.font_family === "JetBrains Mono"
                          ? "ui-monospace, SFMono-Regular, monospace"
                          : "Inter, sans-serif",
                    fontWeight:
                      tp.font_weight === "bold"
                        ? 700
                        : tp.font_weight === "semibold"
                          ? 600
                          : tp.font_weight === "medium"
                            ? 500
                            : 400,
                    fontStyle: tp.font_style || "normal",
                    textAlign: tp.text_align || "left",
                    color: tp.color || "#F3F0E8",
                    backgroundColor:
                      tp.background_color && tp.background_color !== "transparent"
                        ? tp.background_color
                        : "rgba(16, 20, 17, 0.45)",
                    padding: `${tp.padding ?? 8}px`,
                    lineHeight: 1.32,
                  }}
                  placeholder="Type text..."
                  className="pointer-events-auto absolute resize-none rounded-lg border border-[#8FAF94] outline-none"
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
                    color: sp.label_color || "#F3F0E8",
                    fontSize: sp.label_font_size || 18,
                  }}
                  placeholder="Shape label..."
                  className="pointer-events-auto absolute rounded-md border border-[#8FAF94] bg-[#101411]/85 px-2 text-center outline-none"
                />
              );
            })()}
          </div>
        </div>
      </div>
    );
  },
);
