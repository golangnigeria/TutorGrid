import { memo, useMemo, useState } from "react";
import { Circle, Group, Path, Rect, Shape, Text } from "react-konva";
import {
  createUuid,
  type ActivityObjectPayload,
  type ChartPayload,
  type CoordinatePlanePayload,
  type DiagramNodePayload,
  type GeometryToolPayload,
  type NumberLinePayload,
  type ResourceObjectPayload,
  type StickerPayload,
  type WhiteboardObject,
} from "@/whiteboard/core/schema";
import {
  resolveCanvas2DFont,
  resolveFontFamilyCss,
  resolveKonvaFontStyle,
} from "@/whiteboard/konva/geometryUtils";
import { EDUCATIONAL_STICKER_CATALOG } from "./factories";
import {
  compileSafeMathExpression,
  computePolygonMetrics,
  formatNumberLineTick,
} from "./safeMathParser";

interface EducationalNodeProps {
  obj: WhiteboardObject;
  isSelected: boolean;
  canInteract: boolean;
  isEditingInline: boolean;
  onUpdatePayload: (nextPayload: Record<string, unknown>) => void;
}

/**
 * Interactive Number Line (integers / fractions / decimals, draggable markers & directional jump arcs).
 */
const NumberLineNode = memo(function NumberLineNode({
  obj,
  isSelected,
  canInteract,
  onUpdatePayload,
}: {
  obj: WhiteboardObject<NumberLinePayload>;
  isSelected: boolean;
  canInteract: boolean;
  onUpdatePayload: (next: Record<string, unknown>) => void;
}) {
  const p = obj.payload;
  const w = Math.max(180, obj.width);
  const h = Math.max(80, obj.height);
  const padX = 32;
  const axisY = h * 0.62;
  const usableW = Math.max(40, w - padX * 2);
  const span = Math.max(0.0001, p.max - p.min);
  const valToX = (v: number) => padX + ((v - p.min) / span) * usableW;
  const step = Math.max(0.01, p.step || 1);

  const [dragPreview, setDragPreview] = useState<{
    id: string;
    value: number;
  } | null>(null);

  const effectiveMarkers = useMemo(() => {
    const base = p.markers ?? [];
    if (!dragPreview) return base;
    return base.map((m) =>
      m.id === dragPreview.id ? { ...m, value: dragPreview.value } : m,
    );
  }, [p.markers, dragPreview]);

  return (
    <Group>
      <Shape
        x={0}
        y={0}
        width={w}
        height={h}
        listening={false}
        sceneFunc={(ctx) => {
          ctx.save();
          // Subtle card backdrop
          ctx.fillStyle = "rgba(24, 31, 26, 0.72)";
          ctx.strokeStyle = "rgba(243, 240, 232, 0.14)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(0, 0, w, h, 12);
          ctx.fill();
          ctx.stroke();

          // Main axis line with end arrowheads
          ctx.strokeStyle = p.color || "#F3F0E8";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(padX - 12, axisY);
          ctx.lineTo(w - padX + 12, axisY);
          ctx.stroke();

          // Left & right arrows
          ctx.fillStyle = p.color || "#F3F0E8";
          ctx.beginPath();
          ctx.moveTo(padX - 16, axisY);
          ctx.lineTo(padX - 7, axisY - 5);
          ctx.lineTo(padX - 7, axisY + 5);
          ctx.closePath();
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(w - padX + 16, axisY);
          ctx.lineTo(w - padX + 7, axisY - 5);
          ctx.lineTo(w - padX + 7, axisY + 5);
          ctx.closePath();
          ctx.fill();

          // Ticks & formatted labels
          const tickCount = Math.min(200, Math.floor(span / step));
          ctx.font = resolveCanvas2DFont({
            sizePx: 12,
            family: p.font_family,
            weight: p.font_weight,
            style: p.font_style,
          });
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          for (let i = 0; i <= tickCount; i++) {
            const val = p.min + i * step;
            if (val > p.max + 1e-6) break;
            const tx = valToX(val);
            const isZero = Math.abs(val) < 1e-6;
            ctx.strokeStyle = isZero ? p.accent_color || "#8FAF94" : p.color || "#F3F0E8";
            ctx.lineWidth = isZero ? 2.5 : 1.4;
            ctx.beginPath();
            ctx.moveTo(tx, axisY - (isZero ? 9 : 6));
            ctx.lineTo(tx, axisY + (isZero ? 9 : 6));
            ctx.stroke();

            if (p.show_labels && (tickCount <= 22 || i % Math.ceil(tickCount / 16) === 0)) {
              ctx.fillStyle = isZero ? p.accent_color || "#8FAF94" : p.color || "#F3F0E8";
              ctx.fillText(
                formatNumberLineTick(val, p.mode, p.denominator),
                tx,
                axisY + 13,
              );
            }
          }

          // Directional jump arcs above axis
          for (const jump of p.jumps ?? []) {
            const x1 = valToX(jump.from);
            const x2 = valToX(jump.to);
            const midX = (x1 + x2) / 2;
            const arcH = Math.min(axisY - 22, Math.max(24, Math.abs(x2 - x1) * 0.28));
            const ctrlY = axisY - arcH * 1.45;
            ctx.strokeStyle = jump.color || "#8FAF94";
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(x1, axisY - 6);
            ctx.quadraticCurveTo(midX, ctrlY, x2, axisY - 8);
            ctx.stroke();

            // Arrowhead at destination
            const dir = x2 >= x1 ? 1 : -1;
            ctx.fillStyle = jump.color || "#8FAF94";
            ctx.beginPath();
            ctx.moveTo(x2, axisY - 6);
            ctx.lineTo(x2 - dir * 7, axisY - 15);
            ctx.lineTo(x2 + dir * 2, axisY - 15);
            ctx.closePath();
            ctx.fill();

            if (jump.label) {
              ctx.font = resolveCanvas2DFont({
                sizePx: 12,
                family: p.font_family,
                weight: p.font_weight ?? "semibold",
                style: p.font_style,
              });
              ctx.textAlign = "center";
              ctx.textBaseline = "bottom";
              ctx.fillStyle = jump.color || "#8FAF94";
              ctx.fillText(jump.label, midX, Math.max(16, axisY - arcH * 0.85));
            }
          }

          // Plotted markers
          for (const marker of effectiveMarkers) {
            const mx = valToX(marker.value);
            ctx.fillStyle = marker.color || "#D6C29F";
            ctx.beginPath();
            ctx.arc(mx, axisY, 6.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#101411";
            ctx.lineWidth = 1.5;
            ctx.stroke();

            const caption =
              marker.label ||
              formatNumberLineTick(marker.value, p.mode, p.denominator);
            if (caption) {
              ctx.font = resolveCanvas2DFont({
                sizePx: 12,
                family: p.font_family,
                weight: p.font_weight ?? "semibold",
                style: p.font_style,
              });
              ctx.textAlign = "center";
              ctx.textBaseline = "bottom";
              ctx.fillStyle = marker.color || "#D6C29F";
              ctx.fillText(caption, mx, axisY - 12);
            }
          }

          ctx.restore();
        }}
      />

      {/* Direct on-canvas draggable marker handles when selected */}
      {isSelected &&
        canInteract &&
        !obj.locked &&
        (p.markers ?? []).map((marker) => {
          const shownVal =
            dragPreview?.id === marker.id ? dragPreview.value : marker.value;
          const mx = valToX(shownVal);
          return (
            <Circle
              key={`nl-m-${marker.id}`}
              x={mx}
              y={axisY}
              radius={8.5}
              fill={marker.color || "#D6C29F"}
              stroke="#F3F0E8"
              strokeWidth={2}
              draggable
              onMouseDown={(e) => {
                e.cancelBubble = true;
              }}
              onDragStart={(e) => {
                e.cancelBubble = true;
              }}
              onDragMove={(e) => {
                e.cancelBubble = true;
                const clampedX = Math.max(padX, Math.min(w - padX, e.target.x()));
                e.target.x(clampedX);
                e.target.y(axisY);
                const rawVal = p.min + ((clampedX - padX) / usableW) * span;
                const snapped = Math.max(
                  p.min,
                  Math.min(p.max, Math.round(rawVal / step) * step),
                );
                setDragPreview({
                  id: marker.id,
                  value: Number(snapped.toFixed(3)),
                });
              }}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                const clampedX = Math.max(padX, Math.min(w - padX, e.target.x()));
                const rawVal = p.min + ((clampedX - padX) / usableW) * span;
                const snapped = Number(
                  Math.max(
                    p.min,
                    Math.min(p.max, Math.round(rawVal / step) * step),
                  ).toFixed(3),
                );
                e.target.x(valToX(snapped));
                e.target.y(axisY);
                setDragPreview(null);
                onUpdatePayload({
                  ...p,
                  markers: (p.markers ?? []).map((m) =>
                    m.id === marker.id ? { ...m, value: snapped } : m,
                  ),
                });
              }}
            />
          );
        })}
    </Group>
  );
});

/**
 * Interactive Coordinate Plane with procedural axes, click-to-plot points, and zero-eval function graphs.
 */
const CoordinatePlaneNode = memo(function CoordinatePlaneNode({
  obj,
  isSelected,
  canInteract,
  onUpdatePayload,
}: {
  obj: WhiteboardObject<CoordinatePlanePayload>;
  isSelected: boolean;
  canInteract: boolean;
  onUpdatePayload: (next: Record<string, unknown>) => void;
}) {
  const p = obj.payload;
  const w = Math.max(180, obj.width);
  const h = Math.max(180, obj.height);
  const pad = 28;
  const innerW = Math.max(60, w - pad * 2);
  const innerH = Math.max(60, h - pad * 2);
  const xSpan = Math.max(0.001, p.x_max - p.x_min);
  const ySpan = Math.max(0.001, p.y_max - p.y_min);

  const compiledFns = useMemo(() => {
    return (p.functions ?? [])
      .filter((f) => f.visible && f.expression.trim())
      .map((f) => ({
        ...f,
        evalFn: compileSafeMathExpression(f.expression),
      }));
  }, [p.functions]);

  return (
    <Group>
      <Shape
        x={0}
        y={0}
        width={w}
        height={h}
        listening={false}
        sceneFunc={(ctx) => {
          const toPxX = (x: number) => pad + ((x - p.x_min) / xSpan) * innerW;
          const toPxY = (y: number) => pad + ((p.y_max - y) / ySpan) * innerH;

          ctx.save();
          ctx.fillStyle = "rgba(20, 26, 22, 0.88)";
          ctx.strokeStyle = "rgba(243, 240, 232, 0.16)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(0, 0, w, h, 14);
          ctx.fill();
          ctx.stroke();

          // Clip plotting region
          ctx.save();
          ctx.beginPath();
          ctx.rect(pad, pad, innerW, innerH);
          ctx.clip();

          const step = Math.max(0.25, p.grid_step || 1);
          if (p.show_grid) {
            ctx.strokeStyle = p.grid_color || "rgba(166, 176, 168, 0.22)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let gx = Math.ceil(p.x_min / step) * step; gx <= p.x_max; gx += step) {
              const px = toPxX(gx);
              ctx.moveTo(px, pad);
              ctx.lineTo(px, pad + innerH);
            }
            for (let gy = Math.ceil(p.y_min / step) * step; gy <= p.y_max; gy += step) {
              const py = toPxY(gy);
              ctx.moveTo(pad, py);
              ctx.lineTo(pad + innerW, py);
            }
            ctx.stroke();
          }

          // X & Y Axes
          const originX = toPxX(0);
          const originY = toPxY(0);
          ctx.strokeStyle = p.axis_color || "#D6C29F";
          ctx.lineWidth = 2;
          ctx.beginPath();
          if (originY >= pad && originY <= pad + innerH) {
            ctx.moveTo(pad, originY);
            ctx.lineTo(pad + innerW, originY);
          }
          if (originX >= pad && originX <= pad + innerW) {
            ctx.moveTo(originX, pad);
            ctx.lineTo(originX, pad + innerH);
          }
          ctx.stroke();

          // Tick labels along axes
          if (p.show_labels) {
            ctx.font = "10px Inter, sans-serif";
            ctx.fillStyle = "rgba(243, 240, 232, 0.65)";
            const xStepLbl = Math.max(step, Math.ceil(xSpan / 10));
            const yStepLbl = Math.max(step, Math.ceil(ySpan / 10));
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            for (let gx = Math.ceil(p.x_min / xStepLbl) * xStepLbl; gx <= p.x_max; gx += xStepLbl) {
              if (Math.abs(gx) < 1e-6) continue;
              const px = toPxX(gx);
              const labelY = Math.min(pad + innerH - 14, Math.max(pad + 4, originY + 5));
              ctx.fillText(String(Number(gx.toFixed(1))), px, labelY);
            }
            ctx.textAlign = "right";
            ctx.textBaseline = "middle";
            for (let gy = Math.ceil(p.y_min / yStepLbl) * yStepLbl; gy <= p.y_max; gy += yStepLbl) {
              if (Math.abs(gy) < 1e-6) continue;
              const py = toPxY(gy);
              const labelX = Math.max(pad + 22, Math.min(pad + innerW - 6, originX - 6));
              ctx.fillText(String(Number(gy.toFixed(1))), labelX, py);
            }
          }

          // Safe sampled function curves
          const samples = Math.min(240, Math.max(120, Math.round(innerW / 2)));
          for (const fn of compiledFns) {
            if (!fn.evalFn) continue;
            ctx.strokeStyle = fn.color || "#8FAF94";
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            let drawing = false;
            let prevPy = 0;
            for (let s = 0; s <= samples; s++) {
              const x = p.x_min + (s / samples) * xSpan;
              const y = fn.evalFn(x);
              if (y === null || !Number.isFinite(y) || Math.abs(y) > ySpan * 4) {
                drawing = false;
                continue;
              }
              const px = toPxX(x);
              const py = toPxY(y);
              if (!drawing || Math.abs(py - prevPy) > innerH * 0.9) {
                ctx.moveTo(px, py);
                drawing = true;
              } else {
                ctx.lineTo(px, py);
              }
              prevPy = py;
            }
            ctx.stroke();
          }

          // Plotted coordinate points
          for (const pt of p.points ?? []) {
            const px = toPxX(pt.x);
            const py = toPxY(pt.y);
            ctx.fillStyle = pt.color || "#D6C29F";
            ctx.beginPath();
            ctx.arc(px, py, 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#101411";
            ctx.lineWidth = 1.5;
            ctx.stroke();
            if (pt.label) {
              ctx.font = "600 11px Inter, sans-serif";
              ctx.textAlign = "left";
              ctx.textBaseline = "bottom";
              ctx.fillStyle = pt.color || "#D6C29F";
              ctx.fillText(pt.label, px + 8, py - 4);
            }
          }

          ctx.restore();

          // Compact function legend at top-left
          let legendY = pad + 8;
          for (const fn of compiledFns) {
            ctx.font = "600 11px Inter, sans-serif";
            ctx.textAlign = "left";
            ctx.textBaseline = "top";
            ctx.fillStyle = fn.color || "#8FAF94";
            ctx.fillText(fn.label || `y = ${fn.expression}`, pad + 8, legendY);
            legendY += 16;
          }

          if (isSelected && canInteract && !obj.locked) {
            ctx.font = "500 10px Inter, sans-serif";
            ctx.textAlign = "right";
            ctx.textBaseline = "bottom";
            ctx.fillStyle = "rgba(143, 175, 148, 0.85)";
            ctx.fillText("Click grid to plot / toggle points", w - 12, h - 8);
          }

          ctx.restore();
        }}
      />

      {/* Interactive click-to-plot overlay when selected */}
      {isSelected && canInteract && !obj.locked && (
        <Rect
          x={pad}
          y={pad}
          width={innerW}
          height={innerH}
          fill="transparent"
          onClick={(e) => {
            e.cancelBubble = true;
            const rel = e.target.getRelativePointerPosition();
            if (!rel) return;
            const rawX = p.x_min + (rel.x / innerW) * xSpan;
            const rawY = p.y_max - (rel.y / innerH) * ySpan;
            const step = Math.max(0.25, p.grid_step || 1);
            const sx = Number(
              Math.max(p.x_min, Math.min(p.x_max, Math.round(rawX / step) * step)).toFixed(2),
            );
            const sy = Number(
              Math.max(p.y_min, Math.min(p.y_max, Math.round(rawY / step) * step)).toFixed(2),
            );

            const pts = p.points ?? [];
            const hitIdx = pts.findIndex(
              (pt) => Math.hypot(pt.x - sx, pt.y - sy) <= Math.max(0.35, step * 0.45),
            );
            if (hitIdx >= 0) {
              onUpdatePayload({
                ...p,
                points: pts.filter((_, idx) => idx !== hitIdx),
              });
            } else if (pts.length < 40) {
              onUpdatePayload({
                ...p,
                points: [
                  ...pts,
                  {
                    id: createUuid(),
                    x: sx,
                    y: sy,
                    label: `(${sx}, ${sy})`,
                    color: "#D6C29F",
                  },
                ],
              });
            }
          }}
        />
      )}
    </Group>
  );
});

/**
 * Interactive Geometry Tools & Manipulatives: Ruler, Protractor (draggable angle ray), Draggable Polygon, Fraction Bar.
 */
const GeometryToolNode = memo(function GeometryToolNode({
  obj,
  isSelected,
  canInteract,
  onUpdatePayload,
}: {
  obj: WhiteboardObject<GeometryToolPayload>;
  isSelected: boolean;
  canInteract: boolean;
  onUpdatePayload: (next: Record<string, unknown>) => void;
}) {
  const p = obj.payload;
  const w = Math.max(80, obj.width);
  const h = Math.max(48, obj.height);
  const [liveProtractorDeg, setLiveProtractorDeg] = useState<number | null>(null);

  if (p.tool_kind === "ruler") {
    return (
      <Shape
        x={0}
        y={0}
        width={w}
        height={h}
        listening={false}
        sceneFunc={(ctx) => {
          ctx.save();
          ctx.fillStyle = "rgba(214, 194, 159, 0.2)";
          ctx.strokeStyle = p.stroke_color || "#D6C29F";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(0, 0, w, h, 8);
          ctx.fill();
          ctx.stroke();

          const units = Math.max(5, Math.min(30, p.length_units || 15));
          const padX = 16;
          const usableW = Math.max(40, w - padX * 2);
          const subDivs = p.units === "in" ? 4 : 5;
          const totalTicks = units * subDivs;

          ctx.strokeStyle = p.stroke_color || "#F3F0E8";
          ctx.fillStyle = p.stroke_color || "#F3F0E8";
          ctx.font = resolveCanvas2DFont({
            sizePx: 11,
            family: p.font_family,
            weight: p.font_weight ?? "semibold",
            style: p.font_style,
          });
          ctx.textAlign = "center";
          ctx.textBaseline = "top";

          for (let i = 0; i <= totalTicks; i++) {
            const x = padX + (i / totalTicks) * usableW;
            const isMajor = i % subDivs === 0;
            const tickH = isMajor ? 22 : i % 2 === 0 ? 14 : 9;
            ctx.lineWidth = isMajor ? 1.6 : 1;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, tickH);
            ctx.stroke();

            if (isMajor) {
              ctx.fillText(String(i / subDivs), x, 26);
            }
          }

          ctx.textAlign = "right";
          ctx.fillStyle = p.accent_color || "#8FAF94";
          ctx.fillText(p.units.toUpperCase(), w - 12, h - 18);
          ctx.restore();
        }}
      />
    );
  }

  if (p.tool_kind === "protractor") {
    const cx = w / 2;
    const cy = h - 18;
    const radius = Math.min(w / 2 - 12, h - 28);
    const activeDeg = Math.max(
      0,
      Math.min(180, liveProtractorDeg ?? p.angle_deg ?? 45),
    );
    const angRad = (activeDeg * Math.PI) / 180;
    const handleX = cx + Math.cos(angRad) * (radius + 2);
    const handleY = cy - Math.sin(angRad) * (radius + 2);

    return (
      <Group>
        <Shape
          x={0}
          y={0}
          width={w}
          height={h}
          listening={false}
          sceneFunc={(ctx) => {
            ctx.save();

            // Semi-circle body
            ctx.fillStyle = "rgba(143, 175, 148, 0.16)";
            ctx.strokeStyle = p.stroke_color || "#F3F0E8";
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, Math.PI, 0, false);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Inner cutout arc
            ctx.beginPath();
            ctx.arc(cx, cy, radius * 0.48, Math.PI, 0, false);
            ctx.strokeStyle = "rgba(243, 240, 232, 0.25)";
            ctx.lineWidth = 1;
            ctx.stroke();

            // Degree ticks (0°..180°)
            ctx.font = resolveCanvas2DFont({
              sizePx: 10,
              family: p.font_family,
              weight: p.font_weight,
              style: p.font_style,
            });
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            for (let deg = 0; deg <= 180; deg += 5) {
              const rad = (deg * Math.PI) / 180;
              const isMajor = deg % 30 === 0;
              const isMid = deg % 10 === 0;
              const innerR = radius - (isMajor ? 16 : isMid ? 11 : 6);
              ctx.strokeStyle = isMajor ? "#D6C29F" : "rgba(243, 240, 232, 0.55)";
              ctx.lineWidth = isMajor ? 1.6 : 1;
              ctx.beginPath();
              ctx.moveTo(cx + Math.cos(rad) * innerR, cy - Math.sin(rad) * innerR);
              ctx.lineTo(cx + Math.cos(rad) * radius, cy - Math.sin(rad) * radius);
              ctx.stroke();

              if (isMajor) {
                const lr = radius - 28;
                ctx.fillStyle = "#F3F0E8";
                ctx.fillText(
                  `${deg}°`,
                  cx + Math.cos(rad) * lr,
                  cy - Math.sin(rad) * lr,
                );
              }
            }

            // Active measuring angle ray
            if (p.show_measurements) {
              ctx.strokeStyle = p.accent_color || "#8FAF94";
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(
                cx + Math.cos(angRad) * (radius + 6),
                cy - Math.sin(angRad) * (radius + 6),
              );
              ctx.stroke();

              // Center crosshair & angle readout
              ctx.fillStyle = "#D6C29F";
              ctx.beginPath();
              ctx.arc(cx, cy, 4, 0, Math.PI * 2);
              ctx.fill();

              ctx.font = resolveCanvas2DFont({
                sizePx: 13,
                family: p.font_family,
                weight: "bold",
                style: p.font_style,
              });
              ctx.fillStyle = "#D6C29F";
              ctx.fillText(`${Math.round(activeDeg)}°`, cx, cy - radius * 0.24);
            }

            ctx.restore();
          }}
        />

        {/* Direct draggable angle handle when selected */}
        {isSelected && canInteract && !obj.locked && p.show_measurements && (
          <Circle
            x={handleX}
            y={handleY}
            radius={7.5}
            fill="#D6C29F"
            stroke="#101411"
            strokeWidth={2}
            draggable
            onMouseDown={(e) => {
              e.cancelBubble = true;
            }}
            onDragStart={(e) => {
              e.cancelBubble = true;
            }}
            onDragMove={(e) => {
              e.cancelBubble = true;
              const dx = e.target.x() - cx;
              const dy = cy - e.target.y();
              let deg = (Math.atan2(Math.max(0, dy), dx) * 180) / Math.PI;
              deg = Math.max(0, Math.min(180, deg));
              if (e.evt.shiftKey) {
                deg = Math.round(deg / 5) * 5;
              } else {
                deg = Math.round(deg);
              }
              const r = (deg * Math.PI) / 180;
              e.target.x(cx + Math.cos(r) * (radius + 2));
              e.target.y(cy - Math.sin(r) * (radius + 2));
              setLiveProtractorDeg(deg);
            }}
            onDragEnd={(e) => {
              e.cancelBubble = true;
              const finalDeg = liveProtractorDeg ?? activeDeg;
              setLiveProtractorDeg(null);
              onUpdatePayload({
                ...p,
                angle_deg: finalDeg,
                show_measurements: true,
              });
            }}
          />
        )}
      </Group>
    );
  }

  if (p.tool_kind === "fraction_bar") {
    const denom = Math.max(1, Math.min(24, p.denominator || 4));
    const num = Math.max(0, Math.min(denom, p.numerator ?? 0));
    const barY = 26;
    const barH = Math.max(30, h - 38);
    const segW = (w - 20) / denom;

    return (
      <Group>
        <Rect
          x={0}
          y={0}
          width={w}
          height={h}
          fill="rgba(24, 31, 26, 0.85)"
          stroke="rgba(243, 240, 232, 0.16)"
          strokeWidth={1.2}
          cornerRadius={12}
        />
        <Text
          x={12}
          y={6}
          text={`${num} / ${denom}${p.label ? `  ·  ${p.label}` : ""}`}
          fill="#F3F0E8"
          fontSize={13}
          fontStyle={resolveKonvaFontStyle(p.font_weight ?? "bold", p.font_style)}
          fontFamily={resolveFontFamilyCss(p.font_family)}
          listening={false}
        />
        {Array.from({ length: denom }).map((_, idx) => {
          const filled = idx < num;
          return (
            <Rect
              key={`fb-${idx}`}
              x={10 + idx * segW}
              y={barY}
              width={Math.max(4, segW - 2)}
              height={barH}
              fill={filled ? p.accent_color || "#8FAF94" : "rgba(243, 240, 232, 0.06)"}
              opacity={filled ? 0.78 : 1}
              stroke={p.stroke_color || "#F3F0E8"}
              strokeWidth={1.4}
              cornerRadius={4}
              onClick={(e) => {
                if (!canInteract || obj.locked) return;
                e.cancelBubble = true;
                const nextNum = idx + 1 === num ? idx : idx + 1;
                onUpdatePayload({
                  ...p,
                  numerator: nextNum,
                  label: `${nextNum}/${denom}`,
                });
              }}
            />
          );
        })}
      </Group>
    );
  }

  // Interactive Polygon with draggable vertices and live angle/side readouts
  const verts = p.vertices && p.vertices.length >= 3
    ? p.vertices
    : [
        [0.5, 0.12],
        [0.88, 0.86],
        [0.12, 0.86],
      ];
  const metrics = computePolygonMetrics(verts, w, h, 45);
  const pathData =
    verts
      .map(
        ([nx, ny], idx) =>
          `${idx === 0 ? "M" : "L"} ${(nx * w).toFixed(1)} ${(ny * h).toFixed(1)}`,
      )
      .join(" ") + " Z";

  return (
    <Group>
      <Path
        data={pathData}
        fill="rgba(143, 175, 148, 0.2)"
        stroke={p.accent_color || "#8FAF94"}
        strokeWidth={2.4}
        lineJoin="round"
      />
      {p.show_measurements &&
        verts.map(([nx, ny], idx) => {
          const next = verts[(idx + 1) % verts.length];
          const midX = ((nx + next[0]) / 2) * w;
          const midY = ((ny + next[1]) / 2) * h;
          const vx = nx * w;
          const vy = ny * h;
          return (
            <Group key={`pm-${idx}`} listening={false}>
              <Text
                x={midX - 18}
                y={midY - 8}
                text={`${metrics.sideLengths[idx] ?? ""}`}
                fill="#D6C29F"
                fontSize={12}
                fontStyle={resolveKonvaFontStyle(p.font_weight ?? "bold", p.font_style)}
                fontFamily={resolveFontFamilyCss(p.font_family)}
              />
              <Text
                x={vx - 14}
                y={vy - 20}
                text={`${metrics.interiorAnglesDeg[idx] ?? 0}°`}
                fill="#F3F0E8"
                fontSize={11}
                fontStyle={resolveKonvaFontStyle(p.font_weight, p.font_style)}
                fontFamily={resolveFontFamilyCss(p.font_family)}
              />
            </Group>
          );
        })}

      {/* Draggable vertex handles when selected */}
      {isSelected &&
        canInteract &&
        !obj.locked &&
        verts.map(([nx, ny], idx) => (
          <Circle
            key={`vh-${idx}`}
            x={nx * w}
            y={ny * h}
            radius={6.5}
            fill="#D6C29F"
            stroke="#101411"
            strokeWidth={2}
            draggable
            onMouseDown={(e) => {
              e.cancelBubble = true;
            }}
            onDragStart={(e) => {
              e.cancelBubble = true;
            }}
            onDragMove={(e) => {
              e.cancelBubble = true;
            }}
            onDragEnd={(e) => {
              e.cancelBubble = true;
              const nextNx = Math.max(0.03, Math.min(0.97, e.target.x() / w));
              const nextNy = Math.max(0.03, Math.min(0.97, e.target.y() / h));
              const nextVerts = verts.map((v, vIdx) =>
                vIdx === idx
                  ? [Number(nextNx.toFixed(3)), Number(nextNy.toFixed(3))]
                  : v,
              );
              onUpdatePayload({ ...p, vertices: nextVerts });
            }}
          />
        ))}
    </Group>
  );
});

/**
 * Typed Flowchart & Mind-Map Node supporting snap-bound connectors and rich typography.
 */
const DiagramNode = memo(function DiagramNode({
  obj,
  isEditingInline,
}: {
  obj: WhiteboardObject<DiagramNodePayload>;
  isEditingInline: boolean;
}) {
  const p = obj.payload;
  const w = Math.max(100, obj.width);
  const h = Math.max(54, obj.height);
  const titleFontFamily = p.font_family
    ? resolveFontFamilyCss(p.font_family)
    : p.node_kind === "mind_root"
      ? "Fredoka, Inter, sans-serif"
      : "Inter, sans-serif";
  const titleFontStyle = resolveKonvaFontStyle(
    p.font_weight ?? "bold",
    p.font_style,
  );
  const textAlign = p.text_align ?? "center";

  return (
    <Group>
      {p.node_kind === "decision" ? (
        <Path
          data={`M ${(w / 2).toFixed(1)} 0 L ${w.toFixed(1)} ${(h / 2).toFixed(1)} L ${(w / 2).toFixed(1)} ${h.toFixed(1)} L 0 ${(h / 2).toFixed(1)} Z`}
          fill={p.fill || "rgba(24, 31, 26, 0.92)"}
          stroke={p.stroke || "#E2B55A"}
          strokeWidth={2}
        />
      ) : (
        <>
          <Rect
            x={0}
            y={0}
            width={w}
            height={h}
            fill={p.fill || "rgba(24, 31, 26, 0.92)"}
            stroke={p.stroke || "#8FAF94"}
            strokeWidth={p.node_kind === "mind_root" ? 2.6 : 1.8}
            cornerRadius={
              p.node_kind === "start_end" || p.node_kind === "mind_root"
                ? h / 2
                : p.node_kind === "mind_branch"
                  ? 14
                  : 8
            }
          />
          {p.node_kind === "callout" && (
            <Rect
              x={0}
              y={0}
              width={6}
              height={h}
              fill={p.stroke || "#B28EC7"}
              cornerRadius={[8, 0, 0, 8]}
              listening={false}
            />
          )}
        </>
      )}

      {!isEditingInline && (
        <>
          <Text
            x={16}
            y={p.subtitle ? 12 : 8}
            width={Math.max(40, w - 32)}
            height={p.subtitle ? h * 0.44 : h - 16}
            text={p.title || "Diagram Node"}
            fill={p.text_color || "#F3F0E8"}
            fontSize={p.font_size || (p.node_kind === "mind_root" ? 17 : 15)}
            fontStyle={titleFontStyle}
            textDecoration={p.text_decoration === "underline" ? "underline" : ""}
            fontFamily={titleFontFamily}
            align={textAlign}
            verticalAlign="middle"
            wrap="word"
            listening={false}
          />
          {p.subtitle && (
            <Text
              x={16}
              y={h * 0.48}
              width={Math.max(40, w - 32)}
              height={h * 0.44}
              text={p.subtitle}
              fill="rgba(220, 224, 218, 0.85)"
              fontSize={Math.max(11, (p.font_size || 15) - 3)}
              fontFamily={titleFontFamily}
              fontStyle={p.font_style === "italic" ? "italic" : "normal"}
              align={textAlign}
              verticalAlign="top"
              wrap="word"
              listening={false}
            />
          )}
        </>
      )}
    </Group>
  );
});

/**
 * Structured Editable Bar, Line, and Pie Educational Charts.
 */
const ChartNode = memo(function ChartNode({
  obj,
  isEditingInline,
}: {
  obj: WhiteboardObject<ChartPayload>;
  isEditingInline: boolean;
}) {
  const p = obj.payload;
  const w = Math.max(220, obj.width);
  const h = Math.max(160, obj.height);

  return (
    <Shape
      x={0}
      y={0}
      width={w}
      height={h}
      listening={false}
      sceneFunc={(ctx) => {
        ctx.save();
        ctx.fillStyle = "rgba(24, 31, 26, 0.9)";
        ctx.strokeStyle = "rgba(243, 240, 232, 0.16)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(0, 0, w, h, 14);
        ctx.fill();
        ctx.stroke();

        // Title (hidden while editing inline)
        if (p.title && !isEditingInline) {
          ctx.font = resolveCanvas2DFont({
            sizePx: 14,
            family: p.font_family ?? "Fredoka",
            weight: p.font_weight ?? "semibold",
            style: p.font_style,
          });
          ctx.fillStyle = p.text_color || "#F3F0E8";
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          ctx.fillText(p.title, 16, 12);
        }

        const data = p.data ?? [];
        if (data.length === 0) {
          ctx.restore();
          return;
        }

        const topPad = p.title ? 40 : 20;
        const bottomPad = 34;
        const leftPad = 38;
        const rightPad = 20;
        const plotW = Math.max(60, w - leftPad - rightPad);
        const plotH = Math.max(60, h - topPad - bottomPad);

        if (p.chart_kind === "pie") {
          const total = data.reduce((acc, d) => acc + Math.max(0, d.value), 0) || 1;
          const legendW = p.show_legend ? Math.min(120, w * 0.34) : 0;
          const cx = (w - legendW) / 2;
          const cy = topPad + (h - topPad - 14) / 2;
          const radius = Math.max(24, Math.min((w - legendW) / 2 - 20, (h - topPad) / 2 - 20));
          let angle = -Math.PI / 2;

          data.forEach((d, idx) => {
            const frac = Math.max(0, d.value) / total;
            const sweep = frac * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, radius, angle, angle + sweep);
            ctx.closePath();
            ctx.fillStyle = d.color || "#8FAF94";
            ctx.fill();
            ctx.strokeStyle = "#101411";
            ctx.lineWidth = 1.5;
            ctx.stroke();

            if (p.show_values && frac >= 0.08) {
              const mid = angle + sweep / 2;
              ctx.font = resolveCanvas2DFont({
                sizePx: 11,
                family: p.font_family,
                weight: "semibold",
              });
              ctx.fillStyle = "#101411";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(
                `${Math.round(frac * 100)}%`,
                cx + Math.cos(mid) * radius * 0.62,
                cy + Math.sin(mid) * radius * 0.62,
              );
            }

            if (p.show_legend) {
              const ly = topPad + 10 + idx * 20;
              const lx = w - legendW + 6;
              ctx.fillStyle = d.color || "#8FAF94";
              ctx.fillRect(lx, ly, 10, 10);
              ctx.font = resolveCanvas2DFont({
                sizePx: 11,
                family: p.font_family,
                style: p.font_style,
              });
              ctx.fillStyle = p.text_color || "#F3F0E8";
              ctx.textAlign = "left";
              ctx.textBaseline = "top";
              ctx.fillText(d.label.slice(0, 12), lx + 16, ly - 1);
            }
            angle += sweep;
          });
          ctx.restore();
          return;
        }

        // Bar & Line chart shared axes
        const maxVal = Math.max(1, ...data.map((d) => d.value));
        const minVal = Math.min(0, ...data.map((d) => d.value));
        const valSpan = Math.max(1, maxVal - minVal);
        const valToY = (v: number) => topPad + ((maxVal - v) / valSpan) * plotH;

        ctx.strokeStyle = "rgba(166, 176, 168, 0.16)";
        ctx.lineWidth = 1;
        for (let g = 0; g <= 4; g++) {
          const gy = topPad + (g / 4) * plotH;
          ctx.beginPath();
          ctx.moveTo(leftPad, gy);
          ctx.lineTo(leftPad + plotW, gy);
          ctx.stroke();

          const gv = maxVal - (g / 4) * valSpan;
          ctx.font = "10px Inter, sans-serif";
          ctx.fillStyle = "rgba(166, 176, 168, 0.8)";
          ctx.textAlign = "right";
          ctx.textBaseline = "middle";
          ctx.fillText(String(Math.round(gv)), leftPad - 6, gy);
        }

        ctx.strokeStyle = "rgba(243, 240, 232, 0.35)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(leftPad, topPad);
        ctx.lineTo(leftPad, topPad + plotH);
        ctx.lineTo(leftPad + plotW, topPad + plotH);
        ctx.stroke();

        const stepW = plotW / data.length;

        if (p.chart_kind === "bar") {
          const barW = Math.max(10, stepW * 0.56);
          const zeroY = valToY(0);
          data.forEach((d, idx) => {
            const cx = leftPad + stepW * (idx + 0.5);
            const vy = valToY(d.value);
            const topY = Math.min(vy, zeroY);
            const barH = Math.max(2, Math.abs(zeroY - vy));
            ctx.fillStyle = d.color || "#8FAF94";
            ctx.beginPath();
            ctx.roundRect(cx - barW / 2, topY, barW, barH, [5, 5, 0, 0]);
            ctx.fill();

            if (p.show_values) {
              ctx.font = resolveCanvas2DFont({
                sizePx: 11,
                family: p.font_family,
                weight: "semibold",
              });
              ctx.fillStyle = p.text_color || "#F3F0E8";
              ctx.textAlign = "center";
              ctx.textBaseline = "bottom";
              ctx.fillText(String(d.value), cx, topY - 4);
            }

            ctx.font = resolveCanvas2DFont({
              sizePx: 11,
              family: p.font_family,
              style: p.font_style,
            });
            ctx.fillStyle = "#A6B0A8";
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            ctx.fillText(d.label.slice(0, 10), cx, topPad + plotH + 8);
          });
        } else {
          const pts = data.map((d, idx) => ({
            x: leftPad + stepW * (idx + 0.5),
            y: valToY(d.value),
            d,
          }));
          ctx.strokeStyle = data[0]?.color || "#8FAF94";
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          pts.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          ctx.stroke();

          pts.forEach((pt) => {
            ctx.fillStyle = pt.d.color || "#D6C29F";
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#101411";
            ctx.lineWidth = 1.5;
            ctx.stroke();

            if (p.show_values) {
              ctx.font = resolveCanvas2DFont({
                sizePx: 11,
                family: p.font_family,
                weight: "semibold",
              });
              ctx.fillStyle = p.text_color || "#F3F0E8";
              ctx.textAlign = "center";
              ctx.textBaseline = "bottom";
              ctx.fillText(String(pt.d.value), pt.x, pt.y - 8);
            }
            ctx.font = resolveCanvas2DFont({
              sizePx: 11,
              family: p.font_family,
              style: p.font_style,
            });
            ctx.fillStyle = "#A6B0A8";
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            ctx.fillText(pt.d.label.slice(0, 10), pt.x, topPad + plotH + 8);
          });
        }

        ctx.restore();
      }}
    />
  );
});

/**
 * Curated MIT Illustrated Educational Sticker badge.
 */
const StickerNode = memo(function StickerNode({
  obj,
  isEditingInline,
}: {
  obj: WhiteboardObject<StickerPayload>;
  isEditingInline: boolean;
}) {
  const p = obj.payload;
  const w = Math.max(72, obj.width);
  const h = Math.max(72, obj.height);
  const catalogItem =
    EDUCATIONAL_STICKER_CATALOG.find((s) => s.id === p.sticker_id) ??
    EDUCATIONAL_STICKER_CATALOG[0];
  const emojiSize = Math.round(Math.min(w, h) * (p.show_label ? 0.44 : 0.56));

  return (
    <Group listening={false}>
      <Rect
        x={0}
        y={0}
        width={w}
        height={h}
        fill="rgba(24, 31, 26, 0.84)"
        stroke={p.accent_color || catalogItem.accent}
        strokeWidth={2}
        cornerRadius={22}
      />
      <Text
        x={0}
        y={p.show_label ? h * 0.14 : h * 0.22}
        width={w}
        text={catalogItem.emoji}
        fontSize={emojiSize}
        align="center"
      />
      {p.show_label && !isEditingInline && (
        <Text
          x={8}
          y={h * 0.72}
          width={w - 16}
          text={p.label || catalogItem.label}
          fill={p.text_color || "#F3F0E8"}
          fontSize={Math.max(11, Math.min(15, Math.round(w * 0.105)))}
          fontStyle={resolveKonvaFontStyle(p.font_weight ?? "bold", p.font_style)}
          fontFamily={resolveFontFamilyCss(p.font_family ?? "Fredoka")}
          align="center"
        />
      )}
    </Group>
  );
});

export const KonvaEducationalObject = memo(function KonvaEducationalObject({
  obj,
  isSelected,
  canInteract,
  isEditingInline,
  onUpdatePayload,
}: EducationalNodeProps) {
  switch (obj.type) {
    case "number_line":
      return (
        <NumberLineNode
          obj={obj as WhiteboardObject<NumberLinePayload>}
          isSelected={isSelected}
          canInteract={canInteract}
          onUpdatePayload={onUpdatePayload}
        />
      );
    case "coordinate_plane":
      return (
        <CoordinatePlaneNode
          obj={obj as WhiteboardObject<CoordinatePlanePayload>}
          isSelected={isSelected}
          canInteract={canInteract}
          onUpdatePayload={onUpdatePayload}
        />
      );
    case "geometry_tool":
      return (
        <GeometryToolNode
          obj={obj as WhiteboardObject<GeometryToolPayload>}
          isSelected={isSelected}
          canInteract={canInteract}
          onUpdatePayload={onUpdatePayload}
        />
      );
    case "diagram_node":
      return (
        <DiagramNode
          obj={obj as WhiteboardObject<DiagramNodePayload>}
          isEditingInline={isEditingInline}
        />
      );
    case "chart":
      return (
        <ChartNode
          obj={obj as WhiteboardObject<ChartPayload>}
          isEditingInline={isEditingInline}
        />
      );
    case "sticker":
      return (
        <StickerNode
          obj={obj as WhiteboardObject<StickerPayload>}
          isEditingInline={isEditingInline}
        />
      );
    case "resource_object": {
      const rp = obj.payload as ResourceObjectPayload;
      const accent = rp.accent_color || "#D6C29F";
      return (
        <Group>
          <Rect
            x={0}
            y={0}
            width={Math.max(180, obj.width)}
            height={Math.max(76, obj.height)}
            fill="rgba(24, 31, 26, 0.92)"
            stroke={isSelected ? "#8FAF94" : "rgba(214, 194, 159, 0.34)"}
            strokeWidth={isSelected ? 1.8 : 1.3}
            cornerRadius={14}
          />
          <Rect
            x={0}
            y={0}
            width={6}
            height={Math.max(76, obj.height)}
            fill={accent}
            cornerRadius={[14, 0, 0, 14]}
            listening={false}
          />
        </Group>
      );
    }
    case "activity_object": {
      const ap = obj.payload as ActivityObjectPayload;
      const w = Math.max(300, obj.width);
      const h = Math.max(220, obj.height);
      const accent =
        ap.accent_color ||
        (ap.activity_type === "sort_match" ? "#D6C29F" : "#8FAF94");
      return (
        <Group>
          <Rect
            x={0}
            y={0}
            width={w}
            height={h}
            fill="rgba(24, 31, 26, 0.94)"
            stroke={isSelected ? "#8FAF94" : "rgba(243, 240, 232, 0.2)"}
            strokeWidth={isSelected ? 2 : 1.4}
            cornerRadius={16}
          />
          {/* Draggable top header strip */}
          <Rect
            x={0}
            y={0}
            width={w}
            height={36}
            fill="rgba(16, 20, 17, 0.72)"
            cornerRadius={[16, 16, 0, 0]}
          />
          <Rect
            x={0}
            y={0}
            width={5}
            height={h}
            fill={accent}
            cornerRadius={[16, 0, 0, 16]}
            listening={false}
          />
        </Group>
      );
    }
    case "math_equation":
    case "english_tiles":
      // Rendered crisp in Camera-Synced React DOM Overlay; Konva draws subtle backing card for drag/select
      return (
        <Rect
          x={0}
          y={0}
          width={Math.max(40, obj.width)}
          height={Math.max(36, obj.height)}
          fill={
            obj.type === "math_equation"
              ? "rgba(24, 31, 26, 0.88)"
              : "rgba(24, 31, 26, 0.9)"
          }
          stroke={isSelected ? "#8FAF94" : "rgba(243, 240, 232, 0.16)"}
          strokeWidth={isSelected ? 1.8 : 1.2}
          cornerRadius={14}
        />
      );
    default:
      return (
        <Group listening={false}>
          <Rect
            x={0}
            y={0}
            width={Math.max(60, obj.width)}
            height={Math.max(40, obj.height)}
            fill="rgba(24, 31, 26, 0.85)"
            stroke="#8FAF94"
            strokeWidth={1.5}
            dash={[6, 4]}
            cornerRadius={12}
          />
          <Text
            x={10}
            y={10}
            width={Math.max(40, obj.width - 20)}
            height={Math.max(20, obj.height - 20)}
            text={`Educational Object\n(${obj.type.replace(/_/g, " ")})`}
            fill="#D6C29F"
            fontSize={13}
            fontFamily="Inter, sans-serif"
            align="center"
            verticalAlign="middle"
          />
        </Group>
      );
  }
});
