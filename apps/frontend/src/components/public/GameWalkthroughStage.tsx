import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  Flame,
  Gamepad2,
  KeyRound,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
} from "lucide-react";
interface GameWalkthroughStageProps {
  chapterIndex: number;
}

export function GameWalkthroughStage({ chapterIndex }: GameWalkthroughStageProps) {
  const [selectedChoice, setSelectedChoice] = useState<number>(1);

  return (
    <div className="flex flex-col bg-background">
      {/* Top Game Arena Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-foreground">
            <Gamepad2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {chapterIndex === 1
              ? "Team Battle · Algebra Showdown"
              : chapterIndex === 2
                ? "Session Report · Join Code K7M-4P2"
                : "Mastery Summit · Live Round 3 / 5"}
          </span>
          <span className="rounded-full bg-ochre/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ochre">
            5 Declarative Templates
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1 text-[11px] text-muted-foreground sm:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Server-Validated Scoring
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-1 font-mono text-[11px] font-semibold text-foreground">
            <Users className="h-3 w-3 text-primary" aria-hidden="true" />
            12 Learners
          </span>
        </div>
      </div>

      {/* Main Game Viewport */}
      <div className="min-h-[450px] p-5 sm:p-6">
        <AnimatePresence mode="wait">
          {/* CHAPTER 1: INTERACTIVE QUIZ + ANIMATED MASTERY SUMMIT */}
          {chapterIndex === 0 && (
            <motion.div
              key="game-ch1"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
              className="grid gap-5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)]"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-ochre/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ochre">
                    Quiz Arena · Try clicking an answer
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-primary">
                    <Flame className="h-3.5 w-3.5 text-ochre" />
                    3x Streak Bonus
                  </span>
                </div>

                <h3 className="font-display text-lg font-bold text-foreground">
                  Which pair gives the roots of x² − 2x − 3 = 0?
                </h3>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {[
                    { label: "x = 1 and x = -3", correct: false },
                    { label: "x = 3 and x = -1", correct: true },
                    { label: "x = 2 and x = -3", correct: false },
                    { label: "x = -3 and x = -1", correct: false },
                  ].map((option, idx) => {
                    const isPicked = selectedChoice === idx;
                    return (
                      <button
                        key={option.label}
                        type="button"
                        onClick={() => setSelectedChoice(idx)}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-3 text-left text-xs font-semibold transition-colors ${
                          isPicked && option.correct
                            ? "border-primary bg-accent text-accent-foreground"
                            : isPicked
                              ? "border-ochre bg-ochre/15 text-foreground"
                              : "border-border bg-card text-foreground hover:bg-muted"
                        }`}
                      >
                        <span className="font-mono">{option.label}</span>
                        {isPicked && option.correct && (
                          <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                  {[
                    "Quiz Arena",
                    "Memory Match",
                    "Bucket Sorting",
                    "Fill-in-the-Blank",
                    "Sequence Ordering",
                  ].map((tpl) => (
                    <span
                      key={tpl}
                      className="rounded-md border border-border bg-card px-2 py-1 font-medium"
                    >
                      {tpl}
                    </span>
                  ))}
                </div>
              </div>

              {/* Animated Mastery Summit Climb */}
              <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-foreground">
                    <Trophy className="h-4 w-4 text-ochre" aria-hidden="true" />
                    Mastery Summit Climb
                  </span>
                  <span className="font-mono text-[11px] text-primary">Live Sync</span>
                </div>

                <div className="my-4 space-y-3">
                  {[
                    { name: "Tomi A.", pct: 92, score: "920 pts", color: "bg-primary" },
                    { name: "Ada O.", pct: 84, score: "840 pts", color: "bg-ochre" },
                    { name: "Kofi M.", pct: 76, score: "760 pts", color: "bg-primary/70" },
                    { name: "Zara B.", pct: 68, score: "680 pts", color: "bg-sky-600" },
                  ].map((row, idx) => (
                    <div key={row.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground">
                          #{idx + 1} {row.name}
                        </span>
                        <span className="font-mono font-semibold text-primary">{row.score}</span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                        <motion.div
                          initial={{ width: "22%" }}
                          animate={{ width: `${row.pct}%` }}
                          transition={{ duration: 0.9, delay: idx * 0.12, ease: "easeOut" }}
                          className={`h-full rounded-full ${row.color}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-[11px] text-muted-foreground">
                  Redemption Rounds let learners retry missed items to climb back up.
                </p>
              </div>
            </motion.div>
          )}

          {/* CHAPTER 2: TEAM BATTLE & STREAK POWER-UPS */}
          {chapterIndex === 1 && (
            <motion.div
              key="game-ch2"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
              className="flex h-full flex-col justify-between gap-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-foreground">
                    <Swords className="h-3.5 w-3.5 text-primary" />
                    Team Battle Mode
                  </span>
                  <h3 className="mt-2 font-display text-lg font-bold text-foreground">
                    Collaborative team energy without chaotic browser plugins
                  </h3>
                </div>
                <span className="rounded-lg border border-ochre/30 bg-ochre/10 px-3 py-1.5 font-mono text-xs font-semibold text-ochre">
                  Redemption Round Unlocked
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-primary/35 bg-card p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-base font-bold text-primary">
                      Team Emerald
                    </span>
                    <span className="font-mono text-lg font-bold text-foreground">2,480 pts</span>
                  </div>
                  <div className="mt-3 h-3 overflow-hidden rounded-full bg-muted">
                    <motion.div
                      initial={{ width: "30%" }}
                      animate={{ width: "86%" }}
                      transition={{ duration: 1 }}
                      className="h-full rounded-full bg-primary"
                    />
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">
                    6 learners · 91% team accuracy · 4 active streaks
                  </p>
                </div>

                <div className="rounded-xl border border-ochre/40 bg-card p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-base font-bold text-ochre">
                      Team Ochre
                    </span>
                    <span className="font-mono text-lg font-bold text-foreground">2,310 pts</span>
                  </div>
                  <div className="mt-3 h-3 overflow-hidden rounded-full bg-muted">
                    <motion.div
                      initial={{ width: "28%" }}
                      animate={{ width: "79%" }}
                      transition={{ duration: 1, delay: 0.15 }}
                      className="h-full rounded-full bg-ochre"
                    />
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">
                    6 learners · 88% team accuracy · Double-Point Shield ready
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs text-muted-foreground">
                Launched straight from your Live Whiteboard or Lesson Studio with zero third-party
                student accounts needed.
              </div>
            </motion.div>
          )}

          {/* CHAPTER 3: 6-CHAR JOIN CODE & ACCURACY REVIEW */}
          {chapterIndex === 2 && (
            <motion.div
              key="game-ch3"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
              className="grid gap-5 md:grid-cols-[240px_minmax(0,1fr)]"
            >
              <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 text-center">
                <div>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-primary">
                    <KeyRound className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="mt-3 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    6-Character Join Code
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-foreground">
                    K7M-4P2
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Learners join from any tablet, laptop, or phone browser in seconds.
                  </p>
                </div>
                <span className="mt-4 rounded-lg bg-accent px-3 py-1.5 font-mono text-[11px] font-semibold text-accent-foreground">
                  Async &amp; Live Supported
                </span>
              </div>

              <div className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-foreground">
                    Per-Learner Mastery Breakdown
                  </h3>
                  <span className="font-mono text-xs font-semibold text-primary">
                    Class Avg: 89%
                  </span>
                </div>
                <div className="mt-3 divide-y divide-border text-xs">
                  {[
                    { name: "Tomi Adeyemi", correct: "5 / 5", acc: "100%", focus: "Mastered" },
                    { name: "Ada Okafor", correct: "4 / 5", acc: "80%", focus: "Review vertex sign" },
                    { name: "Kofi Mensah", correct: "5 / 5", acc: "100%", focus: "Mastered" },
                    { name: "Zara Bello", correct: "4 / 5", acc: "80%", focus: "Factoring negative c" },
                  ].map((r) => (
                    <div key={r.name} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        <p className="font-semibold text-foreground">{r.name}</p>
                        <p className="text-[11px] text-muted-foreground">{r.focus}</p>
                      </div>
                      <div className="flex items-center gap-3 font-mono">
                        <span className="text-muted-foreground">{r.correct}</span>
                        <span className="rounded bg-accent px-2 py-0.5 font-semibold text-accent-foreground">
                          {r.acc}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
