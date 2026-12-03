import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  BookOpen,
  Compass,
  Eraser,
  Gamepad2,
  GitBranch,
  Hand,
  Layers,
  Mic,
  MousePointer2,
  PenTool,
  Radio,
  Ruler,
  Shapes,
  ShieldCheck,
  Sigma,
  Type,
  Users,
  Video,
  Volume2,
} from "lucide-react";

interface WhiteboardWalkthroughStageProps {
  chapterIndex: number;
  surfaceOverride: "auto" | "light_paper" | "dark_slate" | "chalkboard";
  onSurfaceChange: (surface: "light_paper" | "dark_slate" | "chalkboard") => void;
}

const RAIL_TOOLS = [
  { id: "select", label: "Select", icon: MousePointer2 },
  { id: "pan", label: "Pan", icon: Hand },
  { id: "pen", label: "Pen Ink", icon: PenTool },
  { id: "eraser", label: "Eraser", icon: Eraser },
  { id: "shapes", label: "Shapes", icon: Shapes },
  { id: "text", label: "Text", icon: Type },
  { id: "primitives", label: "Educational Primitives", icon: Sigma },
] as const;

export function WhiteboardWalkthroughStage({
  chapterIndex,
  surfaceOverride,
  onSurfaceChange,
}: WhiteboardWalkthroughStageProps) {
  // Chapter 4 automatically showcases Chalkboard unless the visitor manually picked a surface
  const activeSurface: "light_paper" | "dark_slate" | "chalkboard" =
    surfaceOverride !== "auto"
      ? surfaceOverride
      : chapterIndex === 3
        ? "chalkboard"
        : "light_paper";

  const isDarkSurface = activeSurface !== "light_paper";

  const surfaceStyles =
    activeSurface === "chalkboard"
      ? {
          bg: "#163024",
          gridLine: "rgba(247, 244, 234, 0.08)",
          cardBg: "rgba(15, 36, 27, 0.86)",
          cardBorder: "rgba(247, 244, 234, 0.16)",
          ink: "#F7F4EA",
          muted: "#BFD3C7",
          accent: "#4CD495",
          ochre: "#E7C178",
          axis: "rgba(247, 244, 234, 0.36)",
        }
      : activeSurface === "dark_slate"
        ? {
            bg: "#121815",
            gridLine: "rgba(243, 246, 244, 0.07)",
            cardBg: "rgba(20, 28, 24, 0.90)",
            cardBorder: "rgba(243, 246, 244, 0.14)",
            ink: "#F3F6F4",
            muted: "#9FB0A5",
            accent: "#3AC17E",
            ochre: "#E3B96A",
            axis: "rgba(243, 246, 244, 0.34)",
          }
        : {
            bg: "#FAF8F3",
            gridLine: "rgba(23, 32, 27, 0.065)",
            cardBg: "rgba(255, 255, 255, 0.92)",
            cardBorder: "rgba(23, 32, 27, 0.13)",
            ink: "#17201B",
            muted: "#536358",
            accent: "#17603E",
            ochre: "#B3741E",
            axis: "rgba(23, 32, 27, 0.34)",
          };

  const activeTool =
    chapterIndex === 1 ? "pen" : chapterIndex === 2 ? "primitives" : "select";

  const collabLabel =
    chapterIndex === 3 ? "Group Workspaces · 4 Live" : "Annotate Mode · Live";

  return (
    <div className="flex flex-col bg-background">
      {/* Authentic Top Whiteboard Studio Micro-Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/60 px-2 py-1 font-mono text-[11px] font-semibold text-foreground">
            <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Page {chapterIndex === 2 ? "3" : chapterIndex === 3 ? "4" : "2"} / 6
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            {collabLabel}
          </span>
          <span className="hidden items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground sm:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Prepared Copy Safe
          </span>
        </div>

        {/* LiveKit Audio/Video Strip + Action Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] text-foreground">
            <span className="flex -space-x-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground ring-1 ring-card">
                O
              </span>
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-ochre text-[9px] font-bold text-ochre-foreground ring-1 ring-card">
                T
              </span>
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-sky-700 text-[9px] font-bold text-white ring-1 ring-card">
                A
              </span>
            </span>
            <Video className="h-3 w-3 text-primary" aria-hidden="true" />
            <Mic className="h-3 w-3 text-primary" aria-hidden="true" />
            <span className="hidden font-medium md:inline">LiveKit A/V</span>
          </div>

          <span className="hidden items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground lg:inline-flex">
            <BookOpen className="h-3 w-3 text-primary" aria-hidden="true" />
            Lesson
          </span>
          <span className="hidden items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground lg:inline-flex">
            <Gamepad2 className="h-3 w-3 text-ochre" aria-hidden="true" />
            Games
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground">
            <Radio className="h-3 w-3" aria-hidden="true" />
            Live
          </span>
        </div>
      </div>

      {/* Main Studio Body: Left Tool Rail + Interactive Surface Canvas + Right Inspector */}
      <div className="grid min-h-[450px] grid-cols-1 lg:grid-cols-[54px_minmax(0,1fr)_218px]">
        {/* Left Floating Tool Rail */}
        <div className="hidden flex-col items-center justify-between border-r border-border bg-card/90 py-3 lg:flex">
          <div className="flex flex-col items-center gap-1.5">
            {RAIL_TOOLS.map((tool) => {
              const Icon = tool.icon;
              const isSelected = activeTool === tool.id;
              return (
                <div
                  key={tool.id}
                  title={tool.label}
                  className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                    isSelected
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {tool.id === "primitives" && (
                    <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-ochre ring-2 ring-card" />
                  )}
                </div>
              );
            })}
          </div>

          {/* Quick Pen Ink Swatches synced to active board surface */}
          <div className="flex flex-col items-center gap-1.5 border-t border-border pt-2.5">
            <span
              className="h-4 w-4 rounded-full ring-2 ring-primary/40"
              style={{ backgroundColor: isDarkSurface ? "#F7F4EA" : "#17201B" }}
              title="Surface-adapted Ink"
            />
            <span
              className="h-4 w-4 rounded-full"
              style={{ backgroundColor: surfaceStyles.accent }}
              title="Emerald Ink"
            />
            <span
              className="h-4 w-4 rounded-full"
              style={{ backgroundColor: surfaceStyles.ochre }}
              title="Ochre Highlighter"
            />
          </div>
        </div>

        {/* Center Isolated Whiteboard Canvas Surface */}
        <motion.div
          animate={{ backgroundColor: surfaceStyles.bg }}
          transition={{ duration: 0.45 }}
          className="relative overflow-hidden p-4 sm:p-5"
          style={{
            backgroundImage: `linear-gradient(to right, ${surfaceStyles.gridLine} 1px, transparent 1px), linear-gradient(to bottom, ${surfaceStyles.gridLine} 1px, transparent 1px)`,
            backgroundSize: "24px 24px",
          }}
        >
          <AnimatePresence mode="wait">
            {/* CHAPTER 1: FULL STUDIO OVERVIEW (ALL MAJOR CONTENT ON ONE CLEAN BOARD) */}
            {chapterIndex === 0 && (
              <motion.div
                key="wb-overview"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.28 }}
                className="relative grid h-full gap-3.5 md:grid-cols-[minmax(0,1.22fr)_minmax(0,0.92fr)]"
              >
                {/* Left Column: Math Coordinate Graph + KaTeX Equation Card */}
                <div className="flex flex-col gap-3">
                  {/* KaTeX Equation Card */}
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5"
                    style={{
                      backgroundColor: surfaceStyles.cardBg,
                      borderColor: surfaceStyles.cardBorder,
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase"
                        style={{
                          backgroundColor: isDarkSurface
                            ? "rgba(76, 212, 149, 0.16)"
                            : "rgba(23, 96, 62, 0.11)",
                          color: surfaceStyles.accent,
                        }}
                      >
                        KaTeX Equation
                      </span>
                      <span
                        className="font-mono text-sm font-semibold"
                        style={{ color: surfaceStyles.ink }}
                      >
                        f(x) = x² − 2x − 3 = (x − 3)(x + 1)
                      </span>
                    </div>
                    <span
                      className="font-mono text-[11px] font-medium"
                      style={{ color: surfaceStyles.ochre }}
                    >
                      Vertex (1, -4)
                    </span>
                  </div>

                  {/* Function Coordinate Plane + Animated Freehand Parabola */}
                  <div
                    className="relative flex-1 rounded-xl border p-3.5"
                    style={{
                      backgroundColor: surfaceStyles.cardBg,
                      borderColor: surfaceStyles.cardBorder,
                    }}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold" style={{ color: surfaceStyles.ink }}>
                        Coordinate Plane · Function Plotter
                      </span>
                      <span className="font-mono" style={{ color: surfaceStyles.muted }}>
                        x ∈ [-4, 6]
                      </span>
                    </div>

                    <svg
                      viewBox="0 0 360 190"
                      className="mt-2 h-44 w-full"
                      role="img"
                      aria-label="TutorGrid coordinate graph plotting quadratic function and teacher annotation"
                    >
                      {/* Subtle grid ticks */}
                      {[55, 110, 165, 220, 275, 330].map((gx) => (
                        <line
                          key={gx}
                          x1={gx}
                          y1="14"
                          x2={gx}
                          y2="176"
                          stroke={surfaceStyles.gridLine}
                          strokeWidth="1"
                        />
                      ))}
                      {[35, 70, 105, 140, 170].map((gy) => (
                        <line
                          key={gy}
                          x1="20"
                          y1={gy}
                          x2="340"
                          y2={gy}
                          stroke={surfaceStyles.gridLine}
                          strokeWidth="1"
                        />
                      ))}
                      {/* Axes */}
                      <line
                        x1="20"
                        y1="100"
                        x2="342"
                        y2="100"
                        stroke={surfaceStyles.axis}
                        strokeWidth="1.4"
                      />
                      <line
                        x1="150"
                        y1="12"
                        x2="150"
                        y2="180"
                        stroke={surfaceStyles.axis}
                        strokeWidth="1.4"
                      />
                      {/* Animated Parabola */}
                      <motion.path
                        d="M 88 22 Q 180 278 272 22"
                        fill="none"
                        stroke={surfaceStyles.accent}
                        strokeWidth="3.2"
                        strokeLinecap="round"
                        initial={{ pathLength: 0.15 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 1.4, ease: "easeOut" }}
                      />
                      {/* Roots & Vertex */}
                      <circle cx="122" cy="100" r="4.8" fill={surfaceStyles.ochre} />
                      <circle cx="238" cy="100" r="4.8" fill={surfaceStyles.ochre} />
                      <circle cx="180" cy="150" r="5.2" fill={surfaceStyles.accent} />
                      {/* Freehand pen circle around vertex */}
                      <motion.path
                        d="M 164 148 C 164 134, 198 134, 196 150 C 194 164, 166 164, 166 150"
                        fill="none"
                        stroke={surfaceStyles.ochre}
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ delay: 0.7, duration: 0.9, ease: "easeInOut" }}
                      />
                      <text
                        x="208"
                        y="156"
                        fill={surfaceStyles.ochre}
                        fontSize="11.5"
                        fontWeight="600"
                        fontFamily="var(--font-mono-family)"
                      >
                        min y = -4
                      </text>
                      <text
                        x="94"
                        y="90"
                        fill={surfaceStyles.muted}
                        fontSize="10"
                        fontFamily="var(--font-mono-family)"
                      >
                        (-1, 0)
                      </text>
                      <text
                        x="244"
                        y="90"
                        fill={surfaceStyles.muted}
                        fontSize="10"
                        fontFamily="var(--font-mono-family)"
                      >
                        (3, 0)
                      </text>
                    </svg>

                    {/* Animated Teacher Cursor */}
                    <motion.div
                      animate={{ x: [0, 26, 12], y: [0, 14, 4] }}
                      transition={{ duration: 3.4, repeat: Infinity, repeatType: "reverse" }}
                      className="pointer-events-none absolute top-14 left-24 inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground shadow"
                    >
                      <MousePointer2 className="h-3 w-3" />
                      Ms. Okafor
                    </motion.div>
                  </div>
                </div>

                {/* Right Column: Geometry Protractor + ELA Syllable Tiles + Mini Chart */}
                <div className="flex flex-col gap-3">
                  {/* Geometry Protractor & Angle Polygon */}
                  <div
                    className="rounded-xl border p-3"
                    style={{
                      backgroundColor: surfaceStyles.cardBg,
                      borderColor: surfaceStyles.cardBorder,
                    }}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span
                        className="inline-flex items-center gap-1.5 font-semibold"
                        style={{ color: surfaceStyles.ink }}
                      >
                        <Compass className="h-3.5 w-3.5" style={{ color: surfaceStyles.accent }} />
                        Geometry · Protractor &amp; Angles
                      </span>
                      <span className="font-mono text-[10px]" style={{ color: surfaceStyles.ochre }}>
                        60° · 60° · 60°
                      </span>
                    </div>
                    <svg
                      viewBox="0 0 240 104"
                      className="mt-1.5 h-24 w-full"
                      role="img"
                      aria-label="Equilateral triangle with protractor angle arc measuring 60 degrees"
                    >
                      {/* Protractor semicircle */}
                      <path
                        d="M 38 86 A 54 54 0 0 1 146 86 Z"
                        fill={isDarkSurface ? "rgba(76, 212, 149, 0.12)" : "rgba(23, 96, 62, 0.08)"}
                        stroke={surfaceStyles.accent}
                        strokeWidth="1.3"
                        strokeDasharray="3 2"
                      />
                      {/* Triangle */}
                      <polygon
                        points="92,20 46,86 138,86"
                        fill="none"
                        stroke={surfaceStyles.ink}
                        strokeWidth="2.2"
                        strokeLinejoin="round"
                      />
                      {/* Angle callout */}
                      <path
                        d="M 60 86 A 14 14 0 0 0 54 74"
                        fill="none"
                        stroke={surfaceStyles.ochre}
                        strokeWidth="2"
                      />
                      <text
                        x="156"
                        y="48"
                        fill={surfaceStyles.ink}
                        fontSize="11"
                        fontWeight="600"
                        fontFamily="var(--font-mono-family)"
                      >
                        ∠A = 60°
                      </text>
                      <text
                        x="156"
                        y="66"
                        fill={surfaceStyles.muted}
                        fontSize="10"
                        fontFamily="var(--font-mono-family)"
                      >
                        Ruler: 8.0 cm
                      </text>
                    </svg>
                  </div>

                  {/* ELA Grammar & Syllable Read-Aloud Card */}
                  <div
                    className="rounded-xl border p-3"
                    style={{
                      backgroundColor: surfaceStyles.cardBg,
                      borderColor: surfaceStyles.cardBorder,
                    }}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold" style={{ color: surfaceStyles.ink }}>
                        ELA · Grammar &amp; Syllables
                      </span>
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        style={{
                          backgroundColor: isDarkSurface
                            ? "rgba(76, 212, 149, 0.16)"
                            : "rgba(23, 96, 62, 0.10)",
                          color: surfaceStyles.accent,
                        }}
                      >
                        <Volume2 className="h-3 w-3" />
                        Read Aloud
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[
                        { word: "Bright", pos: "ADJ", tone: surfaceStyles.ochre },
                        { word: "plants", pos: "NOUN", tone: surfaceStyles.accent },
                        { word: "convert", pos: "VERB", tone: "#2E78B7" },
                        { word: "sun·light", pos: "SYLLABLE", tone: surfaceStyles.accent },
                      ].map((tile) => (
                        <span
                          key={tile.word}
                          className="inline-flex flex-col rounded-lg border px-2 py-1"
                          style={{
                            borderColor: surfaceStyles.cardBorder,
                            backgroundColor: isDarkSurface
                              ? "rgba(255,255,255,0.04)"
                              : "rgba(23,32,27,0.03)",
                          }}
                        >
                          <span className="text-xs font-semibold" style={{ color: surfaceStyles.ink }}>
                            {tile.word}
                          </span>
                          <span
                            className="font-mono text-[9px] font-semibold"
                            style={{ color: tile.tone }}
                          >
                            {tile.pos}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Mini Bar Chart / Fraction Strip */}
                  <div
                    className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5"
                    style={{
                      backgroundColor: surfaceStyles.cardBg,
                      borderColor: surfaceStyles.cardBorder,
                    }}
                  >
                    <div>
                      <p className="text-[11px] font-semibold" style={{ color: surfaceStyles.ink }}>
                        Fraction Bar · 3/4
                      </p>
                      <div className="mt-1.5 flex gap-1">
                        {[0, 1, 2, 3].map((idx) => (
                          <span
                            key={idx}
                            className="h-3.5 w-8 rounded-sm border"
                            style={{
                              borderColor: surfaceStyles.cardBorder,
                              backgroundColor:
                                idx < 3 ? surfaceStyles.accent : "transparent",
                            }}
                          />
                        ))}
                      </div>
                    </div>
                    <motion.div
                      animate={{ x: [0, -14, 0], y: [0, -6, 0] }}
                      transition={{ duration: 3, repeat: Infinity }}
                      className="inline-flex items-center gap-1 rounded-full bg-ochre px-2 py-0.5 text-[10px] font-semibold text-ochre-foreground shadow"
                    >
                      <MousePointer2 className="h-3 w-3" />
                      Tomi
                    </motion.div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* CHAPTER 2: LIVE MATH & PEN INK DRAWING ANIMATION */}
            {chapterIndex === 1 && (
              <motion.div
                key="wb-math"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.28 }}
                className="relative grid h-full gap-4 md:grid-cols-[minmax(0,1.28fr)_minmax(0,0.85fr)]"
              >
                <div
                  className="relative flex flex-col justify-between rounded-xl border p-4"
                  style={{
                    backgroundColor: surfaceStyles.cardBg,
                    borderColor: surfaceStyles.cardBorder,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="font-mono text-xs font-semibold"
                      style={{ color: surfaceStyles.ink }}
                    >
                      Live Pen Ink · Quadratic Factoring
                    </span>
                    <span
                      className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold"
                      style={{
                        backgroundColor: isDarkSurface
                          ? "rgba(231,193,120,0.18)"
                          : "rgba(179,116,30,0.12)",
                        color: surfaceStyles.ochre,
                      }}
                    >
                      Smooth Pen Active
                    </span>
                  </div>

                  <svg viewBox="0 0 380 210" className="my-2 h-52 w-full">
                    <line x1="22" y1="114" x2="360" y2="114" stroke={surfaceStyles.axis} strokeWidth="1.5" />
                    <line x1="158" y1="14" x2="158" y2="198" stroke={surfaceStyles.axis} strokeWidth="1.5" />
                    <motion.path
                      d="M 84 22 Q 190 302 296 22"
                      fill="none"
                      stroke={surfaceStyles.accent}
                      strokeWidth="3.6"
                      strokeLinecap="round"
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 1.8, ease: "easeInOut" }}
                    />
                    <motion.circle
                      cx="126"
                      cy="114"
                      r="5.5"
                      fill={surfaceStyles.ochre}
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 0.7 }}
                    />
                    <motion.circle
                      cx="254"
                      cy="114"
                      r="5.5"
                      fill={surfaceStyles.ochre}
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 1.0 }}
                    />
                    <motion.circle
                      cx="190"
                      cy="166"
                      r="6"
                      fill={surfaceStyles.accent}
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 1.3 }}
                    />
                    {/* Animated hand-drawn callout arrow */}
                    <motion.path
                      d="M 284 166 Q 238 176 202 168"
                      fill="none"
                      stroke={surfaceStyles.ochre}
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ delay: 1.5, duration: 0.8 }}
                    />
                    <text
                      x="290"
                      y="170"
                      fill={surfaceStyles.ochre}
                      fontSize="12"
                      fontWeight="700"
                      fontFamily="var(--font-mono-family)"
                    >
                      (1, -4)
                    </text>
                  </svg>

                  {/* Number Line Manipulative */}
                  <div
                    className="rounded-lg border px-3 py-2"
                    style={{ borderColor: surfaceStyles.cardBorder }}
                  >
                    <div className="flex items-center justify-between text-[10px] font-semibold">
                      <span style={{ color: surfaceStyles.muted }}>Integer Number Line</span>
                      <span className="font-mono" style={{ color: surfaceStyles.accent }}>
                        Roots: x = -1, x = 3
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between font-mono text-[10px]">
                      {[-2, -1, 0, 1, 2, 3, 4].map((num) => {
                        const isRoot = num === -1 || num === 3;
                        return (
                          <span
                            key={num}
                            className="flex h-6 w-6 items-center justify-center rounded-full font-semibold"
                            style={{
                              backgroundColor: isRoot ? surfaceStyles.ochre : "transparent",
                              color: isRoot ? "#FFFFFF" : surfaceStyles.muted,
                            }}
                          >
                            {num}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Live Step-by-Step KaTeX Board Cards */}
                <div className="flex flex-col justify-between gap-2.5">
                  {[
                    {
                      step: "STEP 01",
                      title: "Write Equation",
                      formula: "f(x) = x² − 2x − 3",
                      delay: 0.15,
                    },
                    {
                      step: "STEP 02",
                      title: "Factor Roots",
                      formula: "(x − 3)(x + 1) = 0",
                      delay: 0.55,
                    },
                    {
                      step: "STEP 03",
                      title: "Plot Vertex",
                      formula: "x = 1 → f(1) = -4",
                      delay: 0.95,
                    },
                  ].map((item) => (
                    <motion.div
                      key={item.step}
                      initial={{ opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: item.delay, duration: 0.35 }}
                      className="rounded-xl border p-3.5"
                      style={{
                        backgroundColor: surfaceStyles.cardBg,
                        borderColor: surfaceStyles.cardBorder,
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="font-mono text-[10px] font-bold"
                          style={{ color: surfaceStyles.accent }}
                        >
                          {item.step}
                        </span>
                        <span className="text-[11px]" style={{ color: surfaceStyles.muted }}>
                          {item.title}
                        </span>
                      </div>
                      <p
                        className="mt-1.5 font-mono text-sm font-semibold"
                        style={{ color: surfaceStyles.ink }}
                      >
                        {item.formula}
                      </p>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* CHAPTER 3: EDUCATIONAL PRIMITIVES - GEOMETRY, CHARTS & ELA */}
            {chapterIndex === 2 && (
              <motion.div
                key="wb-primitives"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.28 }}
                className="grid h-full gap-3.5 md:grid-cols-[205px_minmax(0,1fr)]"
              >
                {/* Authentic Educational Primitives Popover Preview */}
                <div
                  className="flex flex-col justify-between rounded-xl border p-3"
                  style={{
                    backgroundColor: surfaceStyles.cardBg,
                    borderColor: surfaceStyles.cardBorder,
                  }}
                >
                  <div>
                    <p className="font-display text-xs font-bold" style={{ color: surfaceStyles.ink }}>
                      Educational Primitives
                    </p>
                    <p className="mt-0.5 text-[10px]" style={{ color: surfaceStyles.muted }}>
                      Typed, editable objects
                    </p>
                    <div className="mt-2.5 space-y-1.5 text-[11px]">
                      {[
                        { icon: Compass, name: "Protractor & Angles", active: true },
                        { icon: Ruler, name: "Snap Ruler (cm/in)", active: false },
                        { icon: GitBranch, name: "Concept Flowchart", active: false },
                        { icon: BarChart3, name: "Live Bar & Pie Chart", active: false },
                        { icon: Volume2, name: "ELA Read-Aloud Tiles", active: false },
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <div
                            key={item.name}
                            className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 font-medium"
                            style={{
                              borderColor: item.active
                                ? surfaceStyles.accent
                                : surfaceStyles.cardBorder,
                              backgroundColor: item.active
                                ? isDarkSurface
                                  ? "rgba(76, 212, 149, 0.16)"
                                  : "rgba(23, 96, 62, 0.10)"
                                : "transparent",
                              color: surfaceStyles.ink,
                            }}
                          >
                            <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: surfaceStyles.accent }} />
                            <span className="truncate">{item.name}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <span className="font-mono text-[10px]" style={{ color: surfaceStyles.ochre }}>
                    6 subject toolkits built in
                  </span>
                </div>

                {/* Right Canvas Area: Rotating Protractor + Flowchart + Animated Read-Aloud */}
                <div className="grid gap-3 sm:grid-cols-2">
                  {/* Geometry Card */}
                  <div
                    className="rounded-xl border p-3.5"
                    style={{
                      backgroundColor: surfaceStyles.cardBg,
                      borderColor: surfaceStyles.cardBorder,
                    }}
                  >
                    <span className="text-xs font-semibold" style={{ color: surfaceStyles.ink }}>
                      Interactive Protractor &amp; Ruler
                    </span>
                    <svg viewBox="0 0 220 130" className="mt-2 h-28 w-full">
                      <motion.g
                        animate={{ rotate: [0, -8, 0] }}
                        transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
                        style={{ originX: "110px", originY: "105px" }}
                      >
                        <path
                          d="M 46 105 A 64 64 0 0 1 174 105 Z"
                          fill={isDarkSurface ? "rgba(76,212,149,0.14)" : "rgba(23,96,62,0.09)"}
                          stroke={surfaceStyles.accent}
                          strokeWidth="1.5"
                        />
                      </motion.g>
                      <polygon
                        points="110,24 54,105 166,105"
                        fill="none"
                        stroke={surfaceStyles.ink}
                        strokeWidth="2.4"
                      />
                      <rect
                        x="36"
                        y="112"
                        width="148"
                        height="12"
                        rx="3"
                        fill={isDarkSurface ? "rgba(231,193,120,0.22)" : "rgba(179,116,30,0.15)"}
                        stroke={surfaceStyles.ochre}
                        strokeWidth="1"
                      />
                    </svg>
                    <p className="font-mono text-[11px]" style={{ color: surfaceStyles.ochre }}>
                      Measured: 60.0° · Base 8.0 cm
                    </p>
                  </div>

                  {/* Concept Flowchart + Mini Bar Chart */}
                  <div
                    className="flex flex-col justify-between rounded-xl border p-3.5"
                    style={{
                      backgroundColor: surfaceStyles.cardBg,
                      borderColor: surfaceStyles.cardBorder,
                    }}
                  >
                    <span className="text-xs font-semibold" style={{ color: surfaceStyles.ink }}>
                      Snap Flowchart &amp; Data Chart
                    </span>
                    <div className="my-2 flex items-center justify-between gap-1.5 text-[10px] font-semibold">
                      <span
                        className="rounded-lg border px-2 py-1.5"
                        style={{ borderColor: surfaceStyles.accent, color: surfaceStyles.ink }}
                      >
                        Sunlight
                      </span>
                      <span style={{ color: surfaceStyles.ochre }}>→</span>
                      <span
                        className="rounded-lg border px-2 py-1.5"
                        style={{ borderColor: surfaceStyles.accent, color: surfaceStyles.ink }}
                      >
                        Chloroplast
                      </span>
                      <span style={{ color: surfaceStyles.ochre }}>→</span>
                      <span
                        className="rounded-lg px-2 py-1.5"
                        style={{
                          backgroundColor: surfaceStyles.accent,
                          color: "#FFFFFF",
                        }}
                      >
                        Glucose
                      </span>
                    </div>
                    <div className="flex h-12 items-end gap-2 pt-1">
                      {[42, 68, 92, 58, 84].map((h, i) => (
                        <motion.div
                          key={i}
                          initial={{ height: 0 }}
                          animate={{ height: `${h}%` }}
                          transition={{ delay: 0.2 + i * 0.1, duration: 0.5 }}
                          className="flex-1 rounded-t"
                          style={{
                            backgroundColor:
                              i === 2 ? surfaceStyles.ochre : surfaceStyles.accent,
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Full-width ELA Read-Aloud Bar */}
                  <div
                    className="rounded-xl border p-3.5 sm:col-span-2"
                    style={{
                      backgroundColor: surfaceStyles.cardBg,
                      borderColor: surfaceStyles.cardBorder,
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold" style={{ color: surfaceStyles.ink }}>
                        ELA Sentence &amp; Syllable Tiles · Web Speech Read-Aloud
                      </span>
                      <span
                        className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold"
                        style={{ color: surfaceStyles.accent }}
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        Speaking: &ldquo;Pho·to·syn·the·sis&rdquo;
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {[
                        { text: "Pho", active: true },
                        { text: "to", active: true },
                        { text: "syn", active: false },
                        { text: "the", active: false },
                        { text: "sis", active: false },
                      ].map((syl, idx) => (
                        <motion.span
                          key={syl.text}
                          animate={
                            idx < 2 ? { scale: [1, 1.07, 1] } : undefined
                          }
                          transition={{ duration: 1.2, repeat: Infinity, delay: idx * 0.3 }}
                          className="rounded-lg border px-3 py-1.5 font-display text-sm font-bold"
                          style={{
                            borderColor: syl.active
                              ? surfaceStyles.accent
                              : surfaceStyles.cardBorder,
                            backgroundColor: syl.active
                              ? isDarkSurface
                                ? "rgba(76,212,149,0.22)"
                                : "rgba(23,96,62,0.12)"
                              : "transparent",
                            color: surfaceStyles.ink,
                          }}
                        >
                          {syl.text}
                        </motion.span>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* CHAPTER 4: CHALKBOARD SURFACE SWITCH & LIVE LEARNER COLLABORATION */}
            {chapterIndex === 3 && (
              <motion.div
                key="wb-live"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.28 }}
                className="relative flex h-full flex-col justify-between gap-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold"
                    style={{
                      backgroundColor: surfaceStyles.cardBg,
                      borderColor: surfaceStyles.cardBorder,
                      color: surfaceStyles.ink,
                    }}
                  >
                    <Users className="h-3.5 w-3.5" style={{ color: surfaceStyles.accent }} />
                    Auto-Adapted Chalk Ink · 6 Collaboration Modes
                  </span>
                  <span
                    className="rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold"
                    style={{
                      backgroundColor: isDarkSurface
                        ? "rgba(231,193,120,0.2)"
                        : "rgba(179,116,30,0.12)",
                      color: surfaceStyles.ochre,
                    }}
                  >
                    Surface: {activeSurface === "chalkboard" ? "Chalkboard" : activeSurface === "dark_slate" ? "Dark Slate" : "Warm Paper"}
                  </span>
                </div>

                {/* Live Multi-Learner Group Workspaces */}
                <div className="grid flex-1 gap-3 md:grid-cols-2">
                  <div
                    className="relative rounded-xl border p-4"
                    style={{
                      backgroundColor: surfaceStyles.cardBg,
                      borderColor: surfaceStyles.cardBorder,
                    }}
                  >
                    <p className="font-mono text-[10px] font-bold uppercase" style={{ color: surfaceStyles.accent }}>
                      Group A Workspace · Solving Equation
                    </p>
                    <p className="mt-2 font-mono text-base font-semibold" style={{ color: surfaceStyles.ink }}>
                      2x + 5 = 17  →  x = 6
                    </p>
                    <p className="mt-1.5 text-xs" style={{ color: surfaceStyles.muted }}>
                      Learners annotate directly inside assigned boards while the teacher watches live.
                    </p>
                    <motion.div
                      animate={{ x: [0, 32, 8], y: [0, -10, 4] }}
                      transition={{ duration: 2.8, repeat: Infinity, repeatType: "reverse" }}
                      className="mt-4 inline-flex items-center gap-1 rounded-full bg-ochre px-2.5 py-0.5 text-[10px] font-semibold text-ochre-foreground shadow"
                    >
                      <MousePointer2 className="h-3 w-3" />
                      Tomi (Editing)
                    </motion.div>
                  </div>

                  <div
                    className="relative rounded-xl border p-4"
                    style={{
                      backgroundColor: surfaceStyles.cardBg,
                      borderColor: surfaceStyles.cardBorder,
                    }}
                  >
                    <p className="font-mono text-[10px] font-bold uppercase" style={{ color: surfaceStyles.ochre }}>
                      Group B Workspace · Live Check
                    </p>
                    <p className="mt-2 font-mono text-base font-semibold" style={{ color: surfaceStyles.ink }}>
                      Area = ½ × 8 × 6.9 = 27.6 cm²
                    </p>
                    <p className="mt-1.5 text-xs" style={{ color: surfaceStyles.muted }}>
                      One click revokes editing, switches to View-Only, or launches a live classroom game.
                    </p>
                    <motion.div
                      animate={{ x: [0, -24, 10], y: [0, 8, -4] }}
                      transition={{ duration: 3.1, repeat: Infinity, repeatType: "reverse" }}
                      className="mt-4 inline-flex items-center gap-1 rounded-full bg-sky-600 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow"
                    >
                      <MousePointer2 className="h-3 w-3" />
                      Ada (Annotating)
                    </motion.div>
                  </div>
                </div>

                {/* Bottom Live Classroom Handoff Banner */}
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5"
                  style={{
                    backgroundColor: surfaceStyles.cardBg,
                    borderColor: surfaceStyles.cardBorder,
                  }}
                >
                  <div className="flex items-center gap-2 text-xs">
                    <Gamepad2 className="h-4 w-4" style={{ color: surfaceStyles.ochre }} />
                    <span className="font-semibold" style={{ color: surfaceStyles.ink }}>
                      Ready to test mastery?
                    </span>
                    <span className="hidden sm:inline" style={{ color: surfaceStyles.muted }}>
                      Launch Quiz Arena or Mastery Summit without leaving the board.
                    </span>
                  </div>
                  <span className="rounded-lg bg-primary px-2.5 py-1 font-mono text-[10px] font-semibold text-primary-foreground">
                    Save Copy Back Available
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* Right Collapsible Studio Inspector (Interactive Surface Switcher) */}
        <div className="flex flex-col justify-between gap-3 border-t border-border bg-card/90 p-3.5 text-xs lg:border-t-0 lg:border-l">
          <div className="space-y-3.5">
            <div>
              <p className="font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                Canvas Surface
              </p>
              <div className="mt-2 grid grid-cols-3 gap-1.5 lg:grid-cols-1">
                {(
                  [
                    { id: "light_paper", label: "Warm Paper", swatch: "#FAF8F3" },
                    { id: "dark_slate", label: "Dark Slate", swatch: "#121815" },
                    { id: "chalkboard", label: "Chalkboard", swatch: "#163024" },
                  ] as const
                ).map((s) => {
                  const selected = activeSurface === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onSurfaceChange(s.id)}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                        selected
                          ? "border-primary bg-accent text-accent-foreground"
                          : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded border border-border"
                        style={{ backgroundColor: s.swatch }}
                      />
                      <span className="truncate">{s.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="hidden border-t border-border pt-3 lg:block">
              <p className="font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                Grid &amp; Isolation
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                <span className="rounded-md border border-primary/40 bg-accent px-2 py-1 text-center font-medium text-accent-foreground">
                  Square
                </span>
                <span className="rounded-md border border-border bg-background px-2 py-1 text-center text-muted-foreground">
                  Dot / Ruled
                </span>
              </div>
              <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground">
                Switching surfaces automatically adapts monochrome ink, equations, and labels for contrast.
              </p>
            </div>
          </div>

          <div className="hidden rounded-lg border border-border bg-muted/50 p-2.5 text-[11px] lg:block">
            <p className="font-semibold text-foreground">Try clicking a surface</p>
            <p className="mt-0.5 text-muted-foreground">
              Watch canvas ink and equation cards adapt instantly.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
