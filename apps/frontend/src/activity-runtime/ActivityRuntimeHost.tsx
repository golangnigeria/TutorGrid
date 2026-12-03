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
    classes: "border-white/15 bg-white/5 text-[#A6B0A8]",
  },
  active: {
    label: "Live",
    classes: "border-[#8FAF94]/50 bg-[#8FAF94]/18 text-[#8FAF94]",
  },
  paused: {
    label: "Paused",
    classes: "border-[#D6C29F]/45 bg-[#D6C29F]/15 text-[#D6C29F]",
  },
  ended: {
    label: "Ended",
    classes: "border-[#D47A6A]/45 bg-[#D47A6A]/15 text-[#D47A6A]",
  },
  reviewing: {
    label: "Reviewing",
    classes: "border-[#7AAED6]/45 bg-[#7AAED6]/15 text-[#7AAED6]",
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
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#181F1A]/95 text-[#F3F0E8]">
      {/* Runtime Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate font-display text-sm font-semibold text-[#F3F0E8]">
              {title}
            </span>
            <span
              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${pill.classes}`}
            >
              {pill.label}
            </span>
          </div>
          <p className="text-[10px] text-[#A6B0A8]">
            {meta.label} · {meta.engineTag}
            {mode === "preview" ? " · Teacher Preview" : ""}
          </p>
        </div>

        {state === "paused" && (
          <span className="rounded-lg border border-[#D6C29F]/35 bg-[#D6C29F]/10 px-2 py-0.5 text-[10px] text-[#D6C29F]">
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
