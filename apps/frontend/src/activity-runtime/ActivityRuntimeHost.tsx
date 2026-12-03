import {
  ACTIVITY_TYPE_META,
  type DiagramLabelConfig,
  type FillBlankConfig,
  type MemoryMatchConfig,
  type QuickQuizConfig,
  type SortMatchConfig,
} from "@/lib/activities";
import type { ActivityRuntimeHostProps } from "./contracts";
import { DiagramLabelPlayer } from "./DiagramLabelPlayer";
import { FillBlankPlayer } from "./FillBlankPlayer";
import { PixiMemoryMatchPlayer } from "./PixiMemoryMatchPlayer";
import { PixiSortMatchPlayer } from "./PixiSortMatchPlayer";
import { QuickQuizPlayer } from "./QuickQuizPlayer";

const STATE_PILL: Record<
  ActivityRuntimeHostProps["state"],
  { label: string; classes: string }
> = {
  ready: {
    label: "Ready",
    classes: "border-border bg-muted/60 text-muted-foreground",
  },
  active: {
    label: "Live",
    classes: "border-primary/50 bg-primary/18 text-primary",
  },
  paused: {
    label: "Paused",
    classes: "border-ochre/45 bg-ochre/15 text-ochre",
  },
  ended: {
    label: "Ended",
    classes: "border-destructive/45 bg-destructive/15 text-destructive",
  },
  reviewing: {
    label: "Reviewing",
    classes: "border-sky-600/35 dark:border-sky-400/40 bg-sky-500/12 text-sky-700 dark:text-sky-300",
  },
};

export function ActivityRuntimeHost({
  activityType,
  title,
  densityMode,
  config,
  state,
  mode,
  canSubmit,
  submitting,
  latestResponse,
  onSubmit,
}: ActivityRuntimeHostProps) {
  const pill = STATE_PILL[state] ?? STATE_PILL.ready;
  const meta = ACTIVITY_TYPE_META[activityType] ?? ACTIVITY_TYPE_META.quick_quiz;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card/95 text-foreground">
      {/* Runtime Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate font-display text-sm font-semibold text-foreground">
              {title}
            </span>
            <span
              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${pill.classes}`}
            >
              {pill.label}
            </span>
          </div>
          <p className="text-[10px] text-muted-foreground">
            {meta.label} · {meta.engineTag}
            {mode === "preview" ? " · Teacher Preview" : ""}
          </p>
        </div>

        {state === "paused" && (
          <span className="rounded-lg border border-ochre/35 bg-ochre/10 px-2 py-0.5 text-[10px] text-ochre">
            Paused by teacher
          </span>
        )}
      </div>

      {/* Sandboxed Declarative Activity Body (All 5 Types) */}
      <div className="min-h-0 flex-1">
        {activityType === "quick_quiz" && (
          <QuickQuizPlayer
            config={config as QuickQuizConfig}
            densityMode={densityMode}
            state={state}
            mode={mode}
            canSubmit={canSubmit}
            submitting={submitting}
            latestResponse={latestResponse}
            onSubmit={(answers, durationMs) =>
              onSubmit?.({ answers, durationMs })
            }
          />
        )}

        {activityType === "sort_match" && (
          <PixiSortMatchPlayer
            config={config as SortMatchConfig}
            densityMode={densityMode}
            state={state}
            mode={mode}
            canSubmit={canSubmit}
            submitting={submitting}
            latestResponse={latestResponse}
            onSubmit={(placements, durationMs) =>
              onSubmit?.({ placements, durationMs })
            }
          />
        )}

        {activityType === "fill_blank" && (
          <FillBlankPlayer
            config={config as FillBlankConfig}
            densityMode={densityMode}
            state={state}
            mode={mode}
            canSubmit={canSubmit}
            submitting={submitting}
            latestResponse={latestResponse}
            onSubmit={(answers, durationMs) =>
              onSubmit?.({ answers, durationMs })
            }
          />
        )}

        {activityType === "memory_match" && (
          <PixiMemoryMatchPlayer
            config={config as MemoryMatchConfig}
            densityMode={densityMode}
            state={state}
            mode={mode}
            canSubmit={canSubmit}
            submitting={submitting}
            latestResponse={latestResponse}
            onSubmit={(matchedPairs, moves, durationMs) =>
              onSubmit?.({ matchedPairs, moves, durationMs })
            }
          />
        )}

        {activityType === "diagram_label" && (
          <DiagramLabelPlayer
            config={config as DiagramLabelConfig}
            densityMode={densityMode}
            state={state}
            mode={mode}
            canSubmit={canSubmit}
            submitting={submitting}
            latestResponse={latestResponse}
            onSubmit={(labels, durationMs) =>
              onSubmit?.({ labels, durationMs })
            }
          />
        )}
      </div>
    </div>
  );
}
