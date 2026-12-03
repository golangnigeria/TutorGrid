import { Plus, SlidersHorizontal, Trash2, Volume2 } from "lucide-react";
import {
  createUuid,
  WHITEBOARD_COLOR_SWATCHES,
  type ActivityObjectPayload,
  type ChartKind,
  type ChartPayload,
  type CoordinatePlanePayload,
  type DiagramNodeKind,
  type DiagramNodePayload,
  type EnglishTilesPayload,
  type GeometryToolPayload,
  type NumberLinePayload,
  type ResourceObjectPayload,
  type StickerPayload,
  type WhiteboardMathEquationPayload,
  type WhiteboardObject,
} from "@/whiteboard/core/schema";
import {
  analyzeEnglishSentence,
  speakEducationalText,
} from "@/whiteboard/education/englishAnalyzer";
import { EDUCATIONAL_STICKER_CATALOG } from "@/whiteboard/education/factories";
import { compileSafeMathExpression } from "@/whiteboard/education/safeMathParser";

interface EducationalObjectInspectorProps {
  obj: WhiteboardObject;
  readOnly: boolean;
  onUpdatePayload: (patch: Record<string, unknown>) => void;
  onConfigureActivity?: (obj: WhiteboardObject<ActivityObjectPayload>) => void;
  onMonitorActivityRun?: (obj: WhiteboardObject<ActivityObjectPayload>) => void;
}

const MATH_CHIPS = [
  { label: "a/b", snippet: "\\frac{a}{b}" },
  { label: "√x", snippet: "\\sqrt{x}" },
  { label: "x²", snippet: "x^{2}" },
  { label: "π", snippet: "\\pi" },
  { label: "±", snippet: "\\pm" },
  { label: "∑", snippet: "\\sum_{i=1}^{n}" },
];

export function EducationalObjectInspector({
  obj,
  readOnly,
  onUpdatePayload,
  onConfigureActivity,
  onMonitorActivityRun,
}: EducationalObjectInspectorProps) {
  const disabled = readOnly || obj.locked;

  if (obj.type === "math_equation") {
    const p = obj.payload as WhiteboardMathEquationPayload;
    return (
      <div className="space-y-2.5 border-t border-white/10 pt-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#8FAF94]">
          KaTeX Math Equation
        </span>
        <textarea
          rows={3}
          disabled={disabled}
          value={p.latex}
          onChange={(e) => onUpdatePayload({ latex: e.target.value })}
          placeholder="e.g. \frac{-b \pm \sqrt{b^2-4ac}}{2a}"
          className="w-full rounded-lg border border-white/12 bg-[#101411] px-2.5 py-1.5 font-mono text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
        />
        <div className="flex flex-wrap gap-1">
          {MATH_CHIPS.map((c) => (
            <button
              key={c.label}
              type="button"
              disabled={disabled}
              onClick={() =>
                onUpdatePayload({ latex: `${p.latex}${p.latex ? " " : ""}${c.snippet}` })
              }
              className="rounded-md border border-white/10 bg-[#101411]/70 px-2 py-0.5 font-mono text-[11px] text-[#D6C29F] hover:border-[#8FAF94]/50"
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#A6B0A8]">Size</span>
          <input
            type="range"
            min={16}
            max={60}
            disabled={disabled}
            value={p.font_size || 28}
            onChange={(e) => onUpdatePayload({ font_size: Number(e.target.value) })}
            className="flex-1 accent-[#8FAF94]"
          />
          <span className="w-7 text-right text-xs tabular-nums">{p.font_size}</span>
        </div>
        <input
          type="text"
          disabled={disabled}
          value={p.caption || ""}
          onChange={(e) => onUpdatePayload({ caption: e.target.value })}
          placeholder="Optional caption..."
          className="w-full rounded-lg border border-white/12 bg-[#101411] px-2.5 py-1.5 text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
        />
      </div>
    );
  }

  if (obj.type === "number_line") {
    const p = obj.payload as NumberLinePayload;
    return (
      <div className="space-y-2.5 border-t border-white/10 pt-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#8FAF94]">
          Number Line Settings
        </span>
        <div className="grid grid-cols-3 gap-1">
          {(["integers", "fractions", "decimals"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={disabled}
              onClick={() =>
                onUpdatePayload({
                  mode: m,
                  step: m === "fractions" ? 1 / (p.denominator || 4) : m === "decimals" ? 0.5 : 1,
                })
              }
              className={`rounded-md border py-1 text-[11px] capitalize ${
                p.mode === m
                  ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                  : "border-white/10 bg-[#101411]/50 text-[#A6B0A8]"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#A6B0A8]">Min</span>
            <input
              type="number"
              disabled={disabled}
              value={p.min}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v < p.max) onUpdatePayload({ min: v });
              }}
              className="w-full rounded-md border border-white/12 bg-[#101411] px-2 py-1 text-xs"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#A6B0A8]">Max</span>
            <input
              type="number"
              disabled={disabled}
              value={p.max}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > p.min) onUpdatePayload({ max: v });
              }}
              className="w-full rounded-md border border-white/12 bg-[#101411] px-2 py-1 text-xs"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#A6B0A8]">Step</span>
            <input
              type="number"
              step="0.25"
              disabled={disabled}
              value={p.step}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0.05) onUpdatePayload({ step: v });
              }}
              className="w-full rounded-md border border-white/12 bg-[#101411] px-2 py-1 text-xs"
            />
          </label>
        </div>

        {/* Markers */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#A6B0A8]">Markers</span>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onUpdatePayload({
                  markers: [
                    ...(p.markers ?? []),
                    {
                      id: createUuid(),
                      value: Number(((p.min + p.max) / 2).toFixed(2)),
                      label: `P${(p.markers?.length ?? 0) + 1}`,
                      color: "#D6C29F",
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-0.5 rounded border border-white/12 px-1.5 py-0.5 text-[10px] text-[#8FAF94]"
            >
              <Plus className="h-3 w-3" /> Add
            </button>
          </div>
          {(p.markers ?? []).map((m) => (
            <div key={m.id} className="flex items-center gap-1">
              <input
                type="number"
                step={p.step}
                disabled={disabled}
                value={m.value}
                onChange={(e) =>
                  onUpdatePayload({
                    markers: p.markers.map((x) =>
                      x.id === m.id ? { ...x, value: Number(e.target.value) } : x,
                    ),
                  })
                }
                className="w-16 rounded border border-white/12 bg-[#101411] px-1.5 py-0.5 text-xs"
              />
              <input
                type="text"
                disabled={disabled}
                value={m.label}
                onChange={(e) =>
                  onUpdatePayload({
                    markers: p.markers.map((x) =>
                      x.id === m.id ? { ...x, label: e.target.value } : x,
                    ),
                  })
                }
                className="flex-1 rounded border border-white/12 bg-[#101411] px-1.5 py-0.5 text-xs"
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onUpdatePayload({
                    markers: p.markers.filter((x) => x.id !== m.id),
                  })
                }
                className="p-1 text-[#D47A6A]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>

        {/* Jumps */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#A6B0A8]">Jump Arcs</span>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onUpdatePayload({
                  jumps: [
                    ...(p.jumps ?? []),
                    {
                      id: createUuid(),
                      from: p.min,
                      to: Math.min(p.max, p.min + p.step * 2),
                      label: `+${Number((p.step * 2).toFixed(2))}`,
                      color: "#8FAF94",
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-0.5 rounded border border-white/12 px-1.5 py-0.5 text-[10px] text-[#8FAF94]"
            >
              <Plus className="h-3 w-3" /> Add
            </button>
          </div>
          {(p.jumps ?? []).map((j) => (
            <div key={j.id} className="flex items-center gap-1">
              <input
                type="number"
                step={p.step}
                disabled={disabled}
                value={j.from}
                onChange={(e) =>
                  onUpdatePayload({
                    jumps: p.jumps.map((x) =>
                      x.id === j.id ? { ...x, from: Number(e.target.value) } : x,
                    ),
                  })
                }
                className="w-12 rounded border border-white/12 bg-[#101411] px-1 py-0.5 text-xs"
              />
              <span className="text-[10px] text-[#A6B0A8]">→</span>
              <input
                type="number"
                step={p.step}
                disabled={disabled}
                value={j.to}
                onChange={(e) =>
                  onUpdatePayload({
                    jumps: p.jumps.map((x) =>
                      x.id === j.id ? { ...x, to: Number(e.target.value) } : x,
                    ),
                  })
                }
                className="w-12 rounded border border-white/12 bg-[#101411] px-1 py-0.5 text-xs"
              />
              <input
                type="text"
                disabled={disabled}
                value={j.label}
                onChange={(e) =>
                  onUpdatePayload({
                    jumps: p.jumps.map((x) =>
                      x.id === j.id ? { ...x, label: e.target.value } : x,
                    ),
                  })
                }
                className="flex-1 rounded border border-white/12 bg-[#101411] px-1.5 py-0.5 text-xs"
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onUpdatePayload({
                    jumps: p.jumps.filter((x) => x.id !== j.id),
                  })
                }
                className="p-1 text-[#D47A6A]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (obj.type === "coordinate_plane") {
    const p = obj.payload as CoordinatePlanePayload;
    return (
      <div className="space-y-2.5 border-t border-white/10 pt-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#8FAF94]">
          Coordinate Plane &amp; Graphs
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#A6B0A8]">X Range (±)</span>
            <input
              type="number"
              min={2}
              max={50}
              disabled={disabled}
              value={Math.max(Math.abs(p.x_min), Math.abs(p.x_max))}
              onChange={(e) => {
                const v = Math.max(2, Math.min(50, Number(e.target.value) || 6));
                onUpdatePayload({ x_min: -v, x_max: v });
              }}
              className="w-full rounded border border-white/12 bg-[#101411] px-2 py-1 text-xs"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-[#A6B0A8]">Y Range (±)</span>
            <input
              type="number"
              min={2}
              max={50}
              disabled={disabled}
              value={Math.max(Math.abs(p.y_min), Math.abs(p.y_max))}
              onChange={(e) => {
                const v = Math.max(2, Math.min(50, Number(e.target.value) || 6));
                onUpdatePayload({ y_min: -v, y_max: v });
              }}
              className="w-full rounded border border-white/12 bg-[#101411] px-2 py-1 text-xs"
            />
          </label>
        </div>

        {/* Functions */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#A6B0A8]">Functions y = f(x)</span>
            <button
              type="button"
              disabled={disabled || (p.functions?.length ?? 0) >= 8}
              onClick={() =>
                onUpdatePayload({
                  functions: [
                    ...(p.functions ?? []),
                    {
                      id: createUuid(),
                      expression: "x^2 - 3",
                      label: "y = x^2 - 3",
                      color:
                        WHITEBOARD_COLOR_SWATCHES[
                          ((p.functions?.length ?? 0) + 3) % WHITEBOARD_COLOR_SWATCHES.length
                        ].hex,
                      visible: true,
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-0.5 rounded border border-white/12 px-1.5 py-0.5 text-[10px] text-[#8FAF94]"
            >
              <Plus className="h-3 w-3" /> Add f(x)
            </button>
          </div>
          {(p.functions ?? []).map((fn) => {
            const valid = compileSafeMathExpression(fn.expression) !== null;
            return (
              <div key={fn.id} className="flex items-center gap-1">
                <input
                  type="text"
                  disabled={disabled}
                  value={fn.expression}
                  onChange={(e) =>
                    onUpdatePayload({
                      functions: p.functions.map((f) =>
                        f.id === fn.id
                          ? { ...f, expression: e.target.value, label: `y = ${e.target.value}` }
                          : f,
                      ),
                    })
                  }
                  placeholder="2*x + 1"
                  className={`flex-1 rounded border bg-[#101411] px-2 py-1 font-mono text-xs outline-none ${
                    valid ? "border-white/12" : "border-[#D47A6A]"
                  }`}
                />
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onUpdatePayload({
                      functions: p.functions.filter((f) => f.id !== fn.id),
                    })
                  }
                  className="p-1 text-[#D47A6A]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Points */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#A6B0A8]">Plotted Points</span>
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onUpdatePayload({
                  points: [
                    ...(p.points ?? []),
                    { id: createUuid(), x: 0, y: 0, label: "(0, 0)", color: "#D6C29F" },
                  ],
                })
              }
              className="inline-flex items-center gap-0.5 rounded border border-white/12 px-1.5 py-0.5 text-[10px] text-[#8FAF94]"
            >
              <Plus className="h-3 w-3" /> Point
            </button>
          </div>
          {(p.points ?? []).map((pt) => (
            <div key={pt.id} className="flex items-center gap-1">
              <input
                type="number"
                step="0.5"
                disabled={disabled}
                value={pt.x}
                onChange={(e) => {
                  const nx = Number(e.target.value);
                  onUpdatePayload({
                    points: p.points.map((x) =>
                      x.id === pt.id ? { ...x, x: nx, label: `(${nx}, ${x.y})` } : x,
                    ),
                  });
                }}
                className="w-12 rounded border border-white/12 bg-[#101411] px-1 py-0.5 text-xs"
              />
              <input
                type="number"
                step="0.5"
                disabled={disabled}
                value={pt.y}
                onChange={(e) => {
                  const ny = Number(e.target.value);
                  onUpdatePayload({
                    points: p.points.map((x) =>
                      x.id === pt.id ? { ...x, y: ny, label: `(${x.x}, ${ny})` } : x,
                    ),
                  });
                }}
                className="w-12 rounded border border-white/12 bg-[#101411] px-1 py-0.5 text-xs"
              />
              <input
                type="text"
                disabled={disabled}
                value={pt.label}
                onChange={(e) =>
                  onUpdatePayload({
                    points: p.points.map((x) =>
                      x.id === pt.id ? { ...x, label: e.target.value } : x,
                    ),
                  })
                }
                className="flex-1 rounded border border-white/12 bg-[#101411] px-1.5 py-0.5 text-xs"
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onUpdatePayload({
                    points: p.points.filter((x) => x.id !== pt.id),
                  })
                }
                className="p-1 text-[#D47A6A]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (obj.type === "geometry_tool") {
    const p = obj.payload as GeometryToolPayload;
    return (
      <div className="space-y-2.5 border-t border-white/10 pt-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#8FAF94]">
          Geometry Tool ({p.tool_kind.replace("_", " ")})
        </span>
        {p.tool_kind === "ruler" && (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              {(["cm", "in"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  disabled={disabled}
                  onClick={() => onUpdatePayload({ units: u })}
                  className={`rounded-md border py-1 text-xs uppercase ${
                    p.units === u
                      ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                      : "border-white/10 bg-[#101411]/60 text-[#A6B0A8]"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#A6B0A8]">Length</span>
              <input
                type="range"
                min={5}
                max={30}
                disabled={disabled}
                value={p.length_units || 15}
                onChange={(e) =>
                  onUpdatePayload({ length_units: Number(e.target.value) })
                }
                className="flex-1 accent-[#8FAF94]"
              />
              <span className="w-10 text-right text-xs tabular-nums">
                {p.length_units} {p.units}
              </span>
            </div>
          </>
        )}
        {p.tool_kind === "protractor" && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A6B0A8]">Angle Ray</span>
              <span className="font-semibold text-[#D6C29F]">
                {Math.round(p.angle_deg)}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={180}
              disabled={disabled}
              value={p.angle_deg}
              onChange={(e) => onUpdatePayload({ angle_deg: Number(e.target.value) })}
              className="w-full accent-[#8FAF94]"
            />
          </div>
        )}
        {p.tool_kind === "polygon" && (
          <div className="space-y-2">
            <p className="text-[11px] text-[#A6B0A8]">
              Drag golden corner handles directly on the canvas to explore live angles.
            </p>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onUpdatePayload({
                    vertices: [
                      [0.5, 0.1],
                      [0.9, 0.88],
                      [0.1, 0.88],
                    ],
                  })
                }
                className="rounded border border-white/10 bg-[#101411]/60 py-1 text-[11px]"
              >
                Triangle
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onUpdatePayload({
                    vertices: [
                      [0.15, 0.15],
                      [0.85, 0.15],
                      [0.85, 0.85],
                      [0.15, 0.85],
                    ],
                  })
                }
                className="rounded border border-white/10 bg-[#101411]/60 py-1 text-[11px]"
              >
                Quad
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onUpdatePayload({
                    vertices: [
                      [0.5, 0.08],
                      [0.92, 0.38],
                      [0.76, 0.88],
                      [0.24, 0.88],
                      [0.08, 0.38],
                    ],
                  })
                }
                className="rounded border border-white/10 bg-[#101411]/60 py-1 text-[11px]"
              >
                Pentagon
              </button>
            </div>
            <label className="flex items-center justify-between text-xs">
              <span>Show angles &amp; lengths</span>
              <input
                type="checkbox"
                disabled={disabled}
                checked={p.show_measurements}
                onChange={(e) =>
                  onUpdatePayload({ show_measurements: e.target.checked })
                }
                className="accent-[#8FAF94]"
              />
            </label>
          </div>
        )}
        {p.tool_kind === "fraction_bar" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#A6B0A8]">Shaded Parts</span>
              <input
                type="number"
                min={0}
                max={p.denominator}
                disabled={disabled}
                value={p.numerator}
                onChange={(e) => {
                  const n = Math.max(0, Math.min(p.denominator, Number(e.target.value) || 0));
                  onUpdatePayload({ numerator: n, label: `${n}/${p.denominator}` });
                }}
                className="w-full rounded border border-white/12 bg-[#101411] px-2 py-1 text-xs"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#A6B0A8]">Total Parts</span>
              <input
                type="number"
                min={1}
                max={24}
                disabled={disabled}
                value={p.denominator}
                onChange={(e) => {
                  const d = Math.max(1, Math.min(24, Number(e.target.value) || 1));
                  const n = Math.min(p.numerator, d);
                  onUpdatePayload({ denominator: d, numerator: n, label: `${n}/${d}` });
                }}
                className="w-full rounded border border-white/12 bg-[#101411] px-2 py-1 text-xs"
              />
            </label>
          </div>
        )}
      </div>
    );
  }

  if (obj.type === "diagram_node") {
    const p = obj.payload as DiagramNodePayload;
    return (
      <div className="space-y-2.5 border-t border-white/10 pt-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#8FAF94]">
          Diagram / Mind-Map Node
        </span>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              "start_end",
              "process",
              "decision",
              "mind_root",
              "mind_branch",
              "callout",
            ] as DiagramNodeKind[]
          ).map((k) => (
            <button
              key={k}
              type="button"
              disabled={disabled}
              onClick={() => onUpdatePayload({ node_kind: k })}
              className={`rounded border px-1 py-1 text-[10px] capitalize ${
                p.node_kind === k
                  ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                  : "border-white/10 bg-[#101411]/60 text-[#A6B0A8]"
              }`}
            >
              {k.replace("_", " ")}
            </button>
          ))}
        </div>
        <input
          type="text"
          disabled={disabled}
          value={p.title}
          onChange={(e) => onUpdatePayload({ title: e.target.value })}
          placeholder="Node title"
          className="w-full rounded-lg border border-white/12 bg-[#101411] px-2.5 py-1.5 text-xs"
        />
        <input
          type="text"
          disabled={disabled}
          value={p.subtitle || ""}
          onChange={(e) => onUpdatePayload({ subtitle: e.target.value })}
          placeholder="Subtitle / detail (optional)"
          className="w-full rounded-lg border border-white/12 bg-[#101411] px-2.5 py-1.5 text-xs"
        />
      </div>
    );
  }

  if (obj.type === "chart") {
    const p = obj.payload as ChartPayload;
    return (
      <div className="space-y-2.5 border-t border-white/10 pt-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#8FAF94]">
          Chart Data &amp; Type
        </span>
        <div className="grid grid-cols-3 gap-1">
          {(["bar", "line", "pie"] as ChartKind[]).map((k) => (
            <button
              key={k}
              type="button"
              disabled={disabled}
              onClick={() => onUpdatePayload({ chart_kind: k })}
              className={`rounded border py-1 text-xs capitalize ${
                p.chart_kind === k
                  ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                  : "border-white/10 bg-[#101411]/60 text-[#A6B0A8]"
              }`}
            >
              {k}
            </button>
          ))}
        </div>
        <input
          type="text"
          disabled={disabled}
          value={p.title}
          onChange={(e) => onUpdatePayload({ title: e.target.value })}
          placeholder="Chart title"
          className="w-full rounded-lg border border-white/12 bg-[#101411] px-2.5 py-1.5 text-xs"
        />
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[#A6B0A8]">Data Points</span>
            <button
              type="button"
              disabled={disabled || p.data.length >= 16}
              onClick={() =>
                onUpdatePayload({
                  data: [
                    ...p.data,
                    {
                      label: `Item ${p.data.length + 1}`,
                      value: 15,
                      color:
                        WHITEBOARD_COLOR_SWATCHES[
                          (p.data.length + 2) % WHITEBOARD_COLOR_SWATCHES.length
                        ].hex,
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-0.5 rounded border border-white/12 px-1.5 py-0.5 text-[10px] text-[#8FAF94]"
            >
              <Plus className="h-3 w-3" /> Row
            </button>
          </div>
          {p.data.map((dp, idx) => (
            <div key={`dp-${idx}`} className="flex items-center gap-1">
              <input
                type="text"
                disabled={disabled}
                value={dp.label}
                onChange={(e) =>
                  onUpdatePayload({
                    data: p.data.map((row, rIdx) =>
                      rIdx === idx ? { ...row, label: e.target.value } : row,
                    ),
                  })
                }
                className="flex-1 rounded border border-white/12 bg-[#101411] px-1.5 py-0.5 text-xs"
              />
              <input
                type="number"
                disabled={disabled}
                value={dp.value}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  const safeVal = p.chart_kind === "pie" ? Math.max(0, val) : val;
                  onUpdatePayload({
                    data: p.data.map((row, rIdx) =>
                      rIdx === idx ? { ...row, value: safeVal } : row,
                    ),
                  });
                }}
                className="w-16 rounded border border-white/12 bg-[#101411] px-1.5 py-0.5 text-xs"
              />
              {p.data.length > 1 && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onUpdatePayload({
                      data: p.data.filter((_, rIdx) => rIdx !== idx),
                    })
                  }
                  className="p-1 text-[#D47A6A]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (obj.type === "english_tiles") {
    const p = obj.payload as EnglishTilesPayload;
    return (
      <div className="space-y-2.5 border-t border-white/10 pt-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-[#8FAF94]">
            English Grammar &amp; Syllables
          </span>
          <button
            type="button"
            onClick={() => speakEducationalText(p.sentence, p.speech_rate || 0.95)}
            className="inline-flex items-center gap-1 rounded-full border border-[#8FAF94]/40 bg-[#8FAF94]/15 px-2 py-0.5 text-[10px] text-[#F3F0E8]"
          >
            <Volume2 className="h-3 w-3 text-[#8FAF94]" /> Speak
          </button>
        </div>
        <textarea
          rows={2}
          disabled={disabled}
          value={p.sentence}
          onChange={(e) => {
            const nextSentence = e.target.value;
            onUpdatePayload({
              sentence: nextSentence,
              tiles: analyzeEnglishSentence(nextSentence),
            });
          }}
          placeholder="Type any English sentence..."
          className="w-full rounded-lg border border-white/12 bg-[#101411] px-2.5 py-1.5 text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
        />
        <div className="grid grid-cols-3 gap-1">
          {(["grammar", "syllables", "both"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={disabled}
              onClick={() => onUpdatePayload({ mode: m })}
              className={`rounded border py-1 text-[11px] capitalize ${
                p.mode === m
                  ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                  : "border-white/10 bg-[#101411]/60 text-[#A6B0A8]"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#A6B0A8]">Speech Rate</span>
          <input
            type="range"
            min={0.6}
            max={1.3}
            step={0.05}
            disabled={disabled}
            value={p.speech_rate || 0.95}
            onChange={(e) =>
              onUpdatePayload({ speech_rate: Number(e.target.value) })
            }
            className="flex-1 accent-[#8FAF94]"
          />
          <span className="w-9 text-right text-xs tabular-nums">
            {(p.speech_rate || 0.95).toFixed(2)}x
          </span>
        </div>
      </div>
    );
  }

  if (obj.type === "sticker") {
    const p = obj.payload as StickerPayload;
    return (
      <div className="space-y-2.5 border-t border-white/10 pt-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-[#8FAF94]">
            Educational Sticker
          </span>
          {p.label && (
            <button
              type="button"
              onClick={() => speakEducationalText(p.label || "")}
              className="inline-flex items-center gap-1 rounded-full border border-[#8FAF94]/40 bg-[#8FAF94]/15 px-2 py-0.5 text-[10px]"
            >
              <Volume2 className="h-3 w-3 text-[#8FAF94]" /> Read
            </button>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {EDUCATIONAL_STICKER_CATALOG.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              onClick={() =>
                onUpdatePayload({
                  sticker_id: item.id,
                  accent_color: item.accent,
                  label: p.label || item.label,
                })
              }
              className={`rounded-lg border py-1 text-lg ${
                p.sticker_id === item.id
                  ? "border-[#D6C29F] bg-[#D6C29F]/15"
                  : "border-white/10 bg-[#101411]/60"
              }`}
            >
              {item.emoji}
            </button>
          ))}
        </div>
        <input
          type="text"
          disabled={disabled}
          value={p.label || ""}
          onChange={(e) => onUpdatePayload({ label: e.target.value })}
          placeholder="Sticker caption"
          className="w-full rounded-lg border border-white/12 bg-[#101411] px-2.5 py-1.5 text-xs"
        />
        <label className="flex items-center justify-between text-xs">
          <span>Show Caption</span>
          <input
            type="checkbox"
            disabled={disabled}
            checked={p.show_label}
            onChange={(e) => onUpdatePayload({ show_label: e.target.checked })}
            className="accent-[#8FAF94]"
          />
        </label>
      </div>
    );
  }

  if (obj.type === "resource_object") {
    const p = obj.payload as ResourceObjectPayload;
    return (
      <div className="space-y-2.5 border-t border-white/10 pt-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#D6C29F]">
          Reference Attachment (Read-Only)
        </span>
        <div className="rounded-lg border border-white/10 bg-[#101411]/70 px-2.5 py-2 text-xs text-[#F3F0E8]">
          <p className="truncate font-medium">{p.filename}</p>
          <p className="mt-0.5 text-[10px] text-[#A6B0A8]">
            {p.content_type || "Reference file"} · Preserved untouched per TutorGrid policy
          </p>
        </div>
        <input
          type="text"
          disabled={disabled}
          value={p.caption || ""}
          onChange={(e) => onUpdatePayload({ caption: e.target.value })}
          placeholder="Optional board caption..."
          className="w-full rounded-lg border border-white/12 bg-[#101411] px-2.5 py-1.5 text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
        />
        <input
          type="text"
          disabled={disabled}
          value={p.presentation_cue || ""}
          onChange={(e) => onUpdatePayload({ presentation_cue: e.target.value })}
          placeholder="Teaching cue (e.g. Open page 3)"
          className="w-full rounded-lg border border-white/12 bg-[#101411] px-2.5 py-1.5 text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
        />
      </div>
    );
  }

  if (obj.type === "activity_object") {
    const p = obj.payload as ActivityObjectPayload;
    const actObj = obj as WhiteboardObject<ActivityObjectPayload>;
    return (
      <div className="space-y-2.5 border-t border-white/10 pt-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#8FAF94]">
          Embedded Educational Activity
        </span>
        <div className="rounded-lg border border-white/10 bg-[#101411]/70 px-2.5 py-2 text-xs text-[#F3F0E8]">
          <p className="truncate font-medium">{p.title || "Activity"}</p>
          <p className="mt-0.5 text-[10px] text-[#A6B0A8]">
            {p.activity_type === "sort_match"
              ? "PixiJS Interactive Sort & Match"
              : "Quick Quiz Check"}
            {p.active_run_id
              ? ` · Run ${p.active_run_id.slice(0, 8)}`
              : " · Not launched yet"}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          {onConfigureActivity && !disabled && (
            <button
              type="button"
              onClick={() => onConfigureActivity(actObj)}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#F3F0E8] hover:border-[#8FAF94]/50 hover:bg-[#8FAF94]/12"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#D6C29F]" />
              Configure Questions &amp; Preview
            </button>
          )}
          {onMonitorActivityRun && !readOnly && (
            <button
              type="button"
              onClick={() => onMonitorActivityRun(actObj)}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#8FAF94] px-3 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#9ec0a3]"
            >
              Launch / Monitor Live Run
            </button>
          )}
        </div>
      </div>
    );
  }

  return null;
}
