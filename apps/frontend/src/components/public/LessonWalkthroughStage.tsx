import { AnimatePresence, motion } from "motion/react";
import {
  BookOpen,
  CheckCircle2,
  EyeOff,
  FileText,
  Gamepad2,
  GitCommitHorizontal,
  History,
  Lock,
  PenTool,
  Radio,
  ShieldCheck,
} from "lucide-react";
interface LessonWalkthroughStageProps {
  chapterIndex: number;
}

export function LessonWalkthroughStage({ chapterIndex }: LessonWalkthroughStageProps) {
  return (
    <div className="flex flex-col bg-background">
      {/* Top Lesson Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-foreground">
            <BookOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Quadratic Functions · Grade 9 Algebra
          </span>
          <span className="rounded-full border border-primary/25 bg-accent px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent-foreground">
            {chapterIndex === 0 ? "Draft · Editing" : "Published v2 · Immutable"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-[11px] text-muted-foreground sm:inline-flex">
            <History className="h-3 w-3 text-primary" aria-hidden="true" />
            Restore-to-Draft Ready
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground">
            <Radio className="h-3 w-3" aria-hidden="true" />
            {chapterIndex === 2 ? "Live Class Pinned" : "Publish Snapshot"}
          </span>
        </div>
      </div>

      {/* Main 2-Pane Lesson Studio Layout */}
      <div className="grid min-h-[450px] divide-y divide-border md:grid-cols-[225px_minmax(0,1fr)] md:divide-x md:divide-y-0">
        {/* Left Outline Tree */}
        <div className="flex flex-col justify-between bg-muted/40 p-4">
          <div>
            <p className="font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
              2-Level Lesson Outline
            </p>
            <div className="mt-3 space-y-1.5 text-xs">
              {[
                { num: "1.", title: "Warm-Up Check", mins: "8m", active: chapterIndex === 0 },
                { num: "2.", title: "Guided Concept", mins: "15m", active: chapterIndex === 1 },
                { num: "2.1", title: "Worked Example", mins: "6m", active: false, sub: true },
                { num: "3.", title: "Whiteboard Lab", mins: "12m", active: chapterIndex === 2 },
                { num: "4.", title: "Mastery Summit", mins: "10m", active: false },
              ].map((sec) => (
                <div
                  key={sec.num}
                  className={`flex items-center justify-between rounded-lg px-2.5 py-2 transition-colors ${
                    sec.sub ? "ml-3 text-[11px]" : ""
                  } ${
                    sec.active
                      ? "border border-primary/30 bg-accent font-semibold text-accent-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  <span className="truncate">
                    <span className="mr-1.5 font-mono text-[10px]">{sec.num}</span>
                    {sec.title}
                  </span>
                  <span className="font-mono text-[10px] opacity-80">{sec.mins}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-border bg-card p-3 text-[11px]">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Source Protection
            </div>
            <p className="mt-1 leading-relaxed text-muted-foreground">
              Classrooms pin an immutable snapshot so live annotations never mutate your curriculum.
            </p>
          </div>
        </div>

        {/* Right Animated Lesson Canvas */}
        <div className="relative p-5 sm:p-6">
          <AnimatePresence mode="wait">
            {chapterIndex === 0 && (
              <motion.div
                key="lesson-ch1"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25 }}
                className="space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-foreground">
                      Section 1 · Typed Instructional Blocks
                    </span>
                    <h3 className="mt-2 font-display text-xl font-bold text-foreground">
                      Graphing Parabolas from Factored Form
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-muted-foreground">45 min pacing</span>
                </div>

                {/* KaTeX Math Block */}
                <motion.div
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.12 }}
                  className="rounded-xl border border-border bg-card p-4"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono font-semibold text-primary uppercase">
                      Math Equation &amp; Worked Example Block
                    </span>
                    <span className="text-muted-foreground">Visible to learners</span>
                  </div>
                  <p className="mt-2 font-mono text-base font-semibold text-foreground">
                    f(x) = a(x − r₁)(x − r₂)   →   x_vertex = (r₁ + r₂) / 2
                  </p>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Find both x-intercepts first, then locate the axis of symmetry halfway between them.
                  </p>
                </motion.div>

                {/* Private Teacher Note Block */}
                <motion.div
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.3 }}
                  className="rounded-xl border border-ochre/35 bg-ochre/10 p-4"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ochre">
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    Private Teacher Note (Hidden from Learners)
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-foreground">
                    Pause for 60 seconds after writing (x - 3)(x + 1) = 0. Ask learners why the
                    signs flip when solving for x-intercepts before revealing the plotted graph.
                  </p>
                </motion.div>

                {/* Attached Engine Chips */}
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-3 text-xs">
                    <PenTool className="h-4 w-4 text-primary" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-foreground">Linked Whiteboard</p>
                      <p className="text-[11px] text-muted-foreground">6 prepared graph pages</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-3 text-xs">
                    <Gamepad2 className="h-4 w-4 text-ochre" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-foreground">Linked Activity</p>
                      <p className="text-[11px] text-muted-foreground">Mastery Summit · 5 items</p>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {chapterIndex === 1 && (
              <motion.div
                key="lesson-ch2"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25 }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold text-foreground">
                    Immutable Version History &amp; Safe Reference Attachments
                  </h3>
                  <span className="font-mono text-xs font-semibold text-primary">v2 Active</span>
                </div>

                {/* Version Timeline */}
                <div className="space-y-2.5">
                  {[
                    {
                      ver: "v2 (Published)",
                      note: "Added worked factoring steps + linked Grade 9 practice board",
                      current: true,
                    },
                    {
                      ver: "v1 (Archived Snapshot)",
                      note: "Initial quadratic warm-up and reference sheet",
                      current: false,
                    },
                  ].map((snap) => (
                    <div
                      key={snap.ver}
                      className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-xs ${
                        snap.current
                          ? "border-primary/40 bg-accent/60"
                          : "border-border bg-card"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <GitCommitHorizontal className="mt-0.5 h-4 w-4 text-primary" />
                        <div>
                          <p className="font-mono font-bold text-foreground">{snap.ver}</p>
                          <p className="mt-0.5 text-muted-foreground">{snap.note}</p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 font-mono text-[10px] font-semibold text-foreground">
                        <Lock className="h-3 w-3 text-primary" />
                        Frozen
                      </span>
                    </div>
                  ))}
                </div>

                {/* Reference PDF Card */}
                <div className="rounded-xl border border-border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary">
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-xs font-semibold text-foreground">
                          Algebra_Unit4_Worksheet.pdf
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Private reference attachment · Preserved intact, never auto-mangled
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 font-mono text-[10px] font-semibold text-accent-foreground">
                      <CheckCircle2 className="h-3 w-3 text-primary" />
                      Malware Scanned · Clean
                    </span>
                  </div>
                </div>
              </motion.div>
            )}

            {chapterIndex === 2 && (
              <motion.div
                key="lesson-ch3"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25 }}
                className="flex h-full flex-col justify-between gap-4"
              >
                <div>
                  <span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent-foreground">
                    Live Delivery Isolation
                  </span>
                  <h3 className="mt-2 font-display text-lg font-bold text-foreground">
                    Teach the same prepared lesson to 5 classes without cleanup
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Starting a live session pins your published snapshot into a fresh classroom
                    instance. Scribble freely with Period 1, then open a spotless copy for Period 2.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    {
                      label: "Prepared Source",
                      badge: "v2 Immutable",
                      desc: "Clean master curriculum & private notes stay untouched.",
                    },
                    {
                      label: "Period 1 Live Board",
                      badge: "4 Learners Active",
                      desc: "Live ink, Q&A, and game scores isolated to this session.",
                    },
                    {
                      label: "Period 2 Live Board",
                      badge: "Fresh Copy Ready",
                      desc: "Zero erasing required between back-to-back tutoring hours.",
                    },
                  ].map((card, idx) => (
                    <motion.div
                      key={card.label}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.12 }}
                      className="rounded-xl border border-border bg-card p-3.5 text-xs"
                    >
                      <span className="font-mono text-[10px] font-semibold text-primary">
                        {card.badge}
                      </span>
                      <p className="mt-1 font-display text-sm font-bold text-foreground">
                        {card.label}
                      </p>
                      <p className="mt-1 leading-relaxed text-muted-foreground">{card.desc}</p>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
