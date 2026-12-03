import { useState } from "react";
import {
  BarChart3,
  BookOpen,
  Compass,
  GitBranch,
  LineChart,
  Paperclip,
  PieChart,
  Ruler,
  Sigma,
  TrendingUp,
  X,
} from "lucide-react";
import type { WhiteboardObject, WhiteboardPage } from "@/whiteboard/core/schema";
import {
  createChartObject,
  createCoordinatePlaneObject,
  createDiagramNodeObject,
  createEnglishTilesObject,
  createGeometryToolObject,
  createMathEquationObject,
  createNumberLineObject,
  createSnapBoundConnector,
  createStickerObject,
  EDUCATIONAL_STICKER_CATALOG,
} from "@/whiteboard/education/factories";

interface EducationalPalettePopoverProps {
  open: boolean;
  page: WhiteboardPage;
  insertCenter?: { x: number; y: number };
  onClose: () => void;
  onInsertObjects: (objects: WhiteboardObject[]) => void;
  onOpenResourcePicker?: () => void;
}

type PaletteTab =
  | "math"
  | "geometry"
  | "diagrams"
  | "english"
  | "stickers"
  | "files";

export function EducationalPalettePopover({
  open,
  page,
  insertCenter,
  onClose,
  onInsertObjects,
  onOpenResourcePicker,
}: EducationalPalettePopoverProps) {
  const [tab, setTab] = useState<PaletteTab>("math");

  if (!open) return null;

  // Stagger newly inserted primitives cleanly near the current viewport center
  const offset = (page.objects.length % 6) * 24;
  const cx = Math.round((insertCenter ? insertCenter.x - 160 : page.width * 0.24) + offset);
  const cy = Math.round((insertCenter ? insertCenter.y - 110 : page.height * 0.22) + offset);

  const insertAndClose = (objs: WhiteboardObject[]) => {
    onInsertObjects(objs);
    onClose();
  };

  return (
    <div className="pointer-events-auto absolute left-16 top-1/2 z-30 w-[340px] -translate-y-1/2 rounded-2xl border border-border bg-card/96 p-3.5 shadow-xl backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-border pb-2.5">
        <div>
          <h3 className="font-display text-sm font-semibold text-foreground">
            Educational Primitives
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Typed, editable objects, never flattened drawings
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Category Tabs */}
      <div className="mt-2.5 grid grid-cols-6 gap-1">
        {(
          [
            { id: "math", label: "Math" },
            { id: "geometry", label: "Geom" },
            { id: "diagrams", label: "Charts" },
            { id: "english", label: "ELA" },
            { id: "stickers", label: "Stickers" },
            { id: "files", label: "Files" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg border py-1 text-[11px] font-medium transition-colors ${
              tab === t.id
                ? "border-primary/50 bg-primary/20 text-foreground"
                : "border-border bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Contents */}
      <div className="mt-3 max-h-[340px] space-y-2 overflow-y-auto pr-0.5">
        {tab === "math" && (
          <>
            <button
              type="button"
              onClick={() =>
                insertAndClose([
                  createMathEquationObject(page, cx, cy, "y = mx + b"),
                ])
              }
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-2.5 text-left hover:border-primary/45"
            >
              <Sigma className="h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Math Equation
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Crisp LaTeX formula editable inline or in Inspector
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                insertAndClose([createNumberLineObject(page, cx, cy, "integers")])
              }
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-2.5 text-left hover:border-primary/45"
            >
              <TrendingUp className="h-4 w-4 shrink-0 text-ochre" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Integer Number Line
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Plotted points &amp; directional jump arcs (-5 to 5)
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                insertAndClose([createNumberLineObject(page, cx, cy, "fractions")])
              }
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-2.5 text-left hover:border-primary/45"
            >
              <TrendingUp className="h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Fraction Number Line
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Quarters/eighths ticks with fraction jump arcs
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                insertAndClose([createCoordinatePlaneObject(page, cx, cy)])
              }
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-2.5 text-left hover:border-primary/45"
            >
              <LineChart className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-300" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Coordinate Plane &amp; Function Graph
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Plot points &amp; graph safe math expressions like 2x + 1
                </p>
              </div>
            </button>
          </>
        )}

        {tab === "geometry" && (
          <>
            <button
              type="button"
              onClick={() =>
                insertAndClose([createGeometryToolObject(page, cx, cy, "ruler")])
              }
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-2.5 text-left hover:border-primary/45"
            >
              <Ruler className="h-4 w-4 shrink-0 text-ochre" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Measuring Ruler (cm / in)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Translucent, rotatable straightedge overlay
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                insertAndClose([
                  createGeometryToolObject(page, cx, cy, "protractor"),
                ])
              }
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-2.5 text-left hover:border-primary/45"
            >
              <Compass className="h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  180° Protractor
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Rotatable angle gauge with live degree ray readout
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                insertAndClose([
                  createGeometryToolObject(page, cx, cy, "polygon"),
                ])
              }
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-2.5 text-left hover:border-primary/45"
            >
              <Compass className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-300" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Interactive Angle Polygon
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Drag vertices on canvas for live angles &amp; side lengths
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                insertAndClose([
                  createGeometryToolObject(page, cx, cy, "fraction_bar"),
                ])
              }
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-2.5 text-left hover:border-primary/45"
            >
              <BarChart3 className="h-4 w-4 shrink-0 text-ochre" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Fraction Bar Manipulative
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Click segments directly on canvas to shade parts
                </p>
              </div>
            </button>
          </>
        )}

        {tab === "diagrams" && (
          <>
            <button
              type="button"
              onClick={() => {
                const a = createDiagramNodeObject(page, cx, cy, "start_end");
                const b = createDiagramNodeObject(page, cx + 300, cy, "process");
                const conn = createSnapBoundConnector(page, a, b);
                insertAndClose([a, b, conn]);
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-primary/35 bg-primary/12 p-2.5 text-left hover:bg-primary/20"
            >
              <GitBranch className="h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Connected Flowchart Pair
                </p>
                <p className="text-[11px] text-muted-foreground">
                  2 diagram nodes with snap-bound auto-following arrow
                </p>
              </div>
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { kind: "process", label: "Process Node" },
                  { kind: "decision", label: "Decision" },
                  { kind: "mind_root", label: "Mind-Map Root" },
                  { kind: "mind_branch", label: "Mind Branch" },
                ] as const
              ).map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() =>
                    insertAndClose([
                      createDiagramNodeObject(page, cx, cy, item.kind),
                    ])
                  }
                  className="rounded-xl border border-border bg-background px-2.5 py-2 text-left text-xs font-medium text-foreground hover:border-primary/45"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  insertAndClose([createChartObject(page, cx, cy, "bar")])
                }
                className="flex flex-col items-center gap-1 rounded-xl border border-border bg-background py-2 text-[11px] font-medium text-foreground hover:border-primary/45"
              >
                <BarChart3 className="h-4 w-4 text-primary" />
                Bar Chart
              </button>
              <button
                type="button"
                onClick={() =>
                  insertAndClose([createChartObject(page, cx, cy, "line")])
                }
                className="flex flex-col items-center gap-1 rounded-xl border border-border bg-background py-2 text-[11px] font-medium text-foreground hover:border-primary/45"
              >
                <LineChart className="h-4 w-4 text-sky-700 dark:text-sky-300" />
                Line Chart
              </button>
              <button
                type="button"
                onClick={() =>
                  insertAndClose([createChartObject(page, cx, cy, "pie")])
                }
                className="flex flex-col items-center gap-1 rounded-xl border border-border bg-background py-2 text-[11px] font-medium text-foreground hover:border-primary/45"
              >
                <PieChart className="h-4 w-4 text-ochre" />
                Pie Chart
              </button>
            </div>
          </>
        )}

        {tab === "english" && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() =>
                insertAndClose([
                  createEnglishTilesObject(
                    page,
                    cx,
                    cy,
                    "The curious owl reads quickly.",
                  ),
                ])
              }
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-3 text-left hover:border-primary/45"
            >
              <BookOpen className="h-4 w-4 shrink-0 text-ochre" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Grammar &amp; Syllable Tiles
                </p>
                <p className="text-[11px] text-muted-foreground">
                  NLP part-of-speech badges, syllable splits &amp; Audio Read-Aloud
                  read-aloud
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                insertAndClose([
                  createEnglishTilesObject(
                    page,
                    cx,
                    cy,
                    "Photosynthesis creates wonderful energy.",
                  ),
                ])
              }
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-3 text-left hover:border-primary/45"
            >
              <BookOpen className="h-4 w-4 shrink-0 text-primary" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Science Vocabulary Breakdown
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Multi-syllable decoding with audio pronunciation
                </p>
              </div>
            </button>
          </div>
        )}

        {tab === "stickers" && (
          <div className="grid grid-cols-4 gap-1.5">
            {EDUCATIONAL_STICKER_CATALOG.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() =>
                  insertAndClose([createStickerObject(page, cx, cy, item.id)])
                }
                className="flex flex-col items-center gap-1 rounded-xl border border-border bg-background p-2 transition-colors hover:border-ochre/55 hover:bg-muted/60"
              >
                <span className="text-2xl leading-none">{item.emoji}</span>
                <span className="w-full truncate text-center text-[10px] text-muted-foreground">
                  {item.label}
                </span>
              </button>
            ))}
          </div>
        )}

        {tab === "files" && (
          <div className="space-y-2">
            {onOpenResourcePicker && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenResourcePicker();
                }}
                className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-ochre/25 bg-background p-3 text-left hover:border-ochre/60"
              >
                <Paperclip className="h-4 w-4 shrink-0 text-ochre" />
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Attach Reference File (Private Storage)
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Embed PDF, PPTX, or image from Resource Library (read-only)
                  </p>
                </div>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
