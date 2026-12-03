import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  BookOpen,
  Gamepad2,
  Pause,
  PenTool,
  Play,
  RotateCcw,
} from "lucide-react";
import {
  GAME_CHAPTERS,
  LESSON_CHAPTERS,
  WHITEBOARD_CHAPTERS,
} from "@/components/public/walkthrough-chapters";
import { WhiteboardWalkthroughStage } from "@/components/public/WhiteboardWalkthroughStage";
import { LessonWalkthroughStage } from "@/components/public/LessonWalkthroughStage";
import { GameWalkthroughStage } from "@/components/public/GameWalkthroughStage";

export type EngineWalkthroughKind = "whiteboard" | "lesson" | "game";

interface EngineWalkthroughPlayerProps {
  engine: EngineWalkthroughKind;
}

const CHAPTER_DURATION_MS = 5200;

const ENGINE_META = {
  whiteboard: {
    badge: "Whiteboard Engine",
    title: "TutorGrid Whiteboard Studio · Interactive Walkthrough",
    icon: PenTool,
  },
  lesson: {
    badge: "Lesson Studio",
    title: "TutorGrid Lesson Studio · Interactive Walkthrough",
    icon: BookOpen,
  },
  game: {
    badge: "Activity & Game Engine",
    title: "TutorGrid Game Arena · Interactive Walkthrough",
    icon: Gamepad2,
  },
} as const;

export function EngineWalkthroughPlayer({ engine }: EngineWalkthroughPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [chapterIndex, setChapterIndex] = useState<number>(0);
  const [isInView, setIsInView] = useState<boolean>(engine === "whiteboard");
  const [isPlaying, setIsPlaying] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  const [surfaceOverride, setSurfaceOverride] = useState<
    "auto" | "light_paper" | "dark_slate" | "chalkboard"
  >("auto");

  const meta = ENGINE_META[engine];
  const BadgeIcon = meta.icon;

  const chapters =
    engine === "whiteboard"
      ? WHITEBOARD_CHAPTERS
      : engine === "lesson"
        ? LESSON_CHAPTERS
        : GAME_CHAPTERS;

  const safeChapterIndex = chapterIndex % chapters.length;
  const activeChapter = chapters[safeChapterIndex];
  const isActivelyTicking = isPlaying && isInView;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsInView(entry.isIntersecting);
      },
      { threshold: 0.25 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isActivelyTicking) return;
    const timer = window.setInterval(() => {
      setChapterIndex((prev) => (prev + 1) % chapters.length);
    }, CHAPTER_DURATION_MS);
    return () => window.clearInterval(timer);
  }, [isActivelyTicking, chapters.length]);

  const handleChapterClick = (idx: number) => {
    setChapterIndex(idx);
    if (engine === "whiteboard") {
      setSurfaceOverride("auto");
    }
  };

  const handleRestart = () => {
    setChapterIndex(0);
    setSurfaceOverride("auto");
    setIsPlaying(true);
  };

  return (
    <div ref={containerRef} className="tg-card overflow-hidden rounded-2xl shadow-sm">
      {/* Window Chrome (Dedicated to this Engine, no tabs) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/60 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-border" />
          <span className="h-2.5 w-2.5 rounded-full bg-border" />
          <span className="h-2.5 w-2.5 rounded-full bg-border" />
          <span className="ml-2 font-mono text-xs text-muted-foreground">{meta.title}</span>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">
          <BadgeIcon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {meta.badge}
        </span>
      </div>

      {/* Main Animated Engine Viewport */}
      {engine === "whiteboard" && (
        <WhiteboardWalkthroughStage
          chapterIndex={safeChapterIndex}
          surfaceOverride={surfaceOverride}
          onSurfaceChange={(surface) => setSurfaceOverride(surface)}
        />
      )}
      {engine === "lesson" && <LessonWalkthroughStage chapterIndex={safeChapterIndex} />}
      {engine === "game" && <GameWalkthroughStage chapterIndex={safeChapterIndex} />}

      {/* Video-Player-Style Transport Bar & Chapter Scrubber */}
      <div className="border-t border-border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              aria-label={isPlaying ? "Pause walkthrough" : "Play walkthrough"}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors hover:bg-muted"
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              aria-label="Restart walkthrough"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <p className="text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{activeChapter.label}:</span>{" "}
              {activeChapter.caption}
            </p>
          </div>

          <span className="font-mono text-[11px] text-muted-foreground">
            {isActivelyTicking ? "Auto-Playing Tour" : "Paused · Click any step"}
          </span>
        </div>

        {/* Clickable Chapter Progress Segments */}
        <div
          className={`mt-3 grid gap-2 ${
            chapters.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-1 sm:grid-cols-3"
          }`}
        >
          {chapters.map((ch, idx) => {
            const isCurrent = idx === safeChapterIndex;
            const isPast = idx < safeChapterIndex;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => handleChapterClick(idx)}
                className={`group cursor-pointer rounded-lg border px-2.5 py-2 text-left transition-colors ${
                  isCurrent
                    ? "border-primary/40 bg-accent/70"
                    : "border-border bg-background hover:bg-muted"
                }`}
              >
                <div className="h-1 w-full overflow-hidden rounded-full bg-border">
                  {isCurrent && isActivelyTicking ? (
                    <motion.div
                      key={`${engine}-${ch.id}-${safeChapterIndex}`}
                      initial={{ width: "0%" }}
                      animate={{ width: "100%" }}
                      transition={{ duration: CHAPTER_DURATION_MS / 1000, ease: "linear" }}
                      className="h-full rounded-full bg-primary"
                    />
                  ) : (
                    <div
                      className={`h-full rounded-full transition-all ${
                        isCurrent || isPast ? "w-full bg-primary" : "w-0 bg-primary"
                      }`}
                    />
                  )}
                </div>
                <span
                  className={`mt-1.5 block truncate text-[11px] font-semibold ${
                    isCurrent
                      ? "text-accent-foreground"
                      : "text-muted-foreground group-hover:text-foreground"
                  }`}
                >
                  {ch.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
