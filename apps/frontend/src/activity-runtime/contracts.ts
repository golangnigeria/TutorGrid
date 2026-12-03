import type {
  ActivityConfig,
  ActivityPowerUpType,
  ActivityResponseRecord,
  ActivityRunState,
  ActivityType,
  DiagramLabelConfig,
  FillBlankConfig,
  MemoryMatchConfig,
  QuickQuizConfig,
  SortMatchConfig,
} from "@/lib/activities";
import type { DensityMode } from "@/lib/lessons";

export interface ActivityRuntimeSubmission {
  answers?: Record<string, string>;
  placements?: Record<string, string>;
  matchedPairs?: [string, string][];
  moves?: number;
  labels?: Record<string, string>;
  durationMs: number;
}

export interface ActivityRuntimeHostProps {
  activityType: ActivityType;
  title: string;
  densityMode: DensityMode;
  config: ActivityConfig;
  state: ActivityRunState;
  mode: "preview" | "live";
  canSubmit: boolean;
  submitting?: boolean;
  latestResponse?: ActivityResponseRecord | null;
  eliminatedOptionIds?: string[];
  extraTimeSeconds?: number;
  activeStepIndex?: number;
  isTeacherPaced?: boolean;
  onSubmit?: (submission: ActivityRuntimeSubmission) => void;
  onStepSubmit?: (stepId: string, answer: Record<string, unknown>, durationMs: number) => void;
}

export interface PreviewGradeResult {
  score: number;
  maxScore: number;
  isCorrect: boolean;
  correctCount: number;
  totalCount: number;
}

export const POWERUP_META: Record<
  ActivityPowerUpType,
  { label: string; shortLabel: string; description: string }
> = {
  fifty_fifty: {
    label: "50-50 Cut",
    shortLabel: "50-50",
    description: "Eliminates half of the incorrect options on the current question.",
  },
  double_points: {
    label: "2x Multiplier",
    shortLabel: "2x Pts",
    description: "Doubles competitive game points on your next correct answer.",
  },
  streak_shield: {
    label: "Streak Shield",
    shortLabel: "Shield",
    description: "Absorbs one wrong answer without resetting your streak.",
  },
  time_freeze: {
    label: "Time Freeze",
    shortLabel: "+15s",
    description: "Grants a +15 second speed-bonus buffer on this question.",
  },
};

export function evaluatePreviewQuickQuiz(
  cfg: QuickQuizConfig,
  answers: Record<string, string>,
): PreviewGradeResult {
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  for (const q of cfg.questions ?? []) {
    const pts = Math.max(1, q.points || 10);
    maxScore += pts;
    if (answers[q.id] && answers[q.id] === q.correct_option_id) {
      score += pts;
      correctCount++;
    }
  }
  return {
    score,
    maxScore,
    isCorrect: maxScore > 0 && score === maxScore,
    correctCount,
    totalCount: cfg.questions?.length ?? 0,
  };
}

export function evaluatePreviewSortMatch(
  cfg: SortMatchConfig,
  placements: Record<string, string>,
): PreviewGradeResult {
  const pts = Math.max(1, cfg.points_per_item || 10);
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  for (const item of cfg.items ?? []) {
    maxScore += pts;
    if (placements[item.id] && placements[item.id] === item.target_category_id) {
      score += pts;
      correctCount++;
    }
  }
  return {
    score,
    maxScore,
    isCorrect: maxScore > 0 && score === maxScore,
    correctCount,
    totalCount: cfg.items?.length ?? 0,
  };
}

export function evaluatePreviewFillBlank(
  cfg: FillBlankConfig,
  answers: Record<string, string>,
): PreviewGradeResult {
  const pts = Math.max(1, cfg.points_per_blank || 10);
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  for (const blank of cfg.blanks ?? []) {
    maxScore += pts;
    const raw = (answers[blank.id] ?? "").trim();
    if (!raw) continue;
    const matched = (blank.accepted_answers ?? []).some((acc) => {
      const a = acc.trim();
      if (blank.case_sensitive ? raw === a : raw.toLowerCase() === a.toLowerCase()) {
        return true;
      }
      if (blank.numeric_tolerance !== undefined && blank.numeric_tolerance !== null) {
        const n1 = Number(raw);
        const n2 = Number(a);
        if (!Number.isNaN(n1) && !Number.isNaN(n2) && Math.abs(n1 - n2) <= blank.numeric_tolerance) {
          return true;
        }
      }
      return false;
    });
    if (matched) {
      score += pts;
      correctCount++;
    }
  }
  return {
    score,
    maxScore,
    isCorrect: maxScore > 0 && score === maxScore,
    correctCount,
    totalCount: cfg.blanks?.length ?? 0,
  };
}

export function evaluatePreviewMemoryMatch(
  cfg: MemoryMatchConfig,
  matchedPairCount: number,
): PreviewGradeResult {
  const pts = Math.max(1, cfg.points_per_pair || 15);
  const total = cfg.pairs?.length ?? Math.floor((cfg.cards?.length ?? 0) / 2);
  const capped = Math.max(0, Math.min(total, matchedPairCount));
  const maxScore = total * pts;
  const score = capped * pts;
  return {
    score,
    maxScore,
    isCorrect: maxScore > 0 && score === maxScore,
    correctCount: capped,
    totalCount: total,
  };
}

export function evaluatePreviewDiagramLabel(
  cfg: DiagramLabelConfig,
  labels: Record<string, string>,
): PreviewGradeResult {
  const pts = Math.max(1, cfg.points_per_pin || 15);
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  for (const pin of cfg.pins ?? []) {
    maxScore += pts;
    const chosen = (labels[pin.id] ?? "").trim();
    if (chosen && pin.correct_label && chosen.toLowerCase() === pin.correct_label.toLowerCase()) {
      score += pts;
      correctCount++;
    }
  }
  return {
    score,
    maxScore,
    isCorrect: maxScore > 0 && score === maxScore,
    correctCount,
    totalCount: cfg.pins?.length ?? 0,
  };
}

export function computeSummitTierPreview(
  correctCount: number,
  totalSteps: number,
  masteryGoalPercent: number,
): number {
  if (totalSteps <= 0) return 0;
  const goal = Math.max(50, Math.min(100, masteryGoalPercent || 80));
  const target = Math.max(1, Math.ceil((totalSteps * goal) / 100));
  return Math.max(0, Math.min(100, Math.round((correctCount * 100) / target)));
}

export interface RunAnalyticsSummary {
  totalSubmissions: number;
  uniqueParticipants: number;
  perfectCount: number;
  averagePercent: number;
}

export function computeRunAnalyticsSummary(
  responses: readonly ActivityResponseRecord[],
): RunAnalyticsSummary {
  if (responses.length === 0) {
    return {
      totalSubmissions: 0,
      uniqueParticipants: 0,
      perfectCount: 0,
      averagePercent: 0,
    };
  }
  const latestByUser = new Map<string, ActivityResponseRecord>();
  for (const r of responses) {
    const prev = latestByUser.get(r.participant_user_id);
    if (!prev || r.attempt_number > prev.attempt_number) {
      latestByUser.set(r.participant_user_id, r);
    }
  }
  const latest = Array.from(latestByUser.values());
  const perfectCount = latest.filter((r) => r.is_correct).length;
  const avgPct = Math.round(
    latest.reduce(
      (acc, r) => acc + (r.max_score > 0 ? (r.score / r.max_score) * 100 : 0),
      0,
    ) / latest.length,
  );
  return {
    totalSubmissions: responses.length,
    uniqueParticipants: latestByUser.size,
    perfectCount,
    averagePercent: avgPct,
  };
}
