import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import katex from "katex";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Copy,
  Eye,
  Flame,
  Mountain,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  Square,
  Timer,
  Trophy,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import type { MeResponse } from "@/lib/auth";
import {
  GAMEPLAY_MODE_META,
  activateActivityPowerUp,
  advanceActivityRunStep,
  getActivityRun,
  submitActivityResponse,
  submitActivityStep,
  transitionActivityRunState,
  type ActivityPowerUpType,
  type ActivityRunDetail,
  type ActivityRunParticipant,
  type ActivityRunState,
  type QuickQuizConfig,
  type SubmitActivityStepResult,
} from "@/lib/activities";
import {
  ActivityRunClient,
  type ActivityRunConnState,
} from "@/activity-runtime/activityRunClient";
import { ActivityRuntimeHost } from "@/activity-runtime/ActivityRuntimeHost";
import {
  POWERUP_META,
  type ActivityRuntimeSubmission,
} from "@/activity-runtime/contracts";
import { PixiMasterySummitStage } from "@/activity-runtime/PixiMasterySummitStage";
import { createUuid } from "@/whiteboard/core/schema";

interface LiveActivityArenaViewProps {
  me: MeResponse;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInlineKatex(text: string): string {
  const parts = text.split(/(\$[^$]+\$)/g);
  return parts
    .map((part) => {
      if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
        try {
          return katex.renderToString(part.slice(1, -1), {
            displayMode: false,
            throwOnError: false,
            strict: "ignore",
            trust: false,
          });
        } catch {
          return escapeHtml(part);
        }
      }
      return escapeHtml(part);
    })
    .join("");
}

const MathSpan = memo(function MathSpan({ text }: { text: string }) {
  const html = useMemo(() => renderInlineKatex(text), [text]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
});

export function LiveActivityArenaView({ me }: LiveActivityArenaViewProps) {
  const { runId } = useParams<{ runId: string }>();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<ActivityRunDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connState, setConnState] = useState<ActivityRunConnState>("connecting");
  const [teacherTab, setTeacherTab] = useState<"command" | "play">("command");
  const [acting, setActing] = useState(false);

  // Learner Wayground step-by-step quiz state
  const [localStepIdx, setLocalStepIdx] = useState(0);
  const [inRedemptionMode, setInRedemptionMode] = useState(false);
  const [stepSubmitting, setStepSubmitting] = useState(false);
  const [lastStepFeedback, setLastStepFeedback] =
    useState<SubmitActivityStepResult | null>(null);
  const [eliminatedOptions, setEliminatedOptions] = useState<string[]>([]);
  const [timeFreezeBonus, setTimeFreezeBonus] = useState(0);
  const [wholeSubmitting, setWholeSubmitting] = useState(false);
  const stepStartRef = useRef(Date.now());

  const loadRun = useCallback(
    async (silent = false) => {
      if (!runId) return;
      if (!silent) setLoading(true);
      setLoadError(null);
      try {
        const res = await getActivityRun(runId);
        setDetail(res);
      } catch (err) {
        if (!silent) {
          setLoadError(
            err instanceof Error ? err.message : "Unable to load live activity run.",
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [runId],
  );

  useEffect(() => {
    void loadRun(false);
  }, [loadRun]);

  // Connect Centrifugo live activity run channel
  useEffect(() => {
    if (!runId) return;
    const client = new ActivityRunClient(runId, {
      onConnectionState: (st) => setConnState(st),
      onRunUpdated: (updatedRun) => {
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                run: {
                  ...prev.run,
                  state: updatedRun.state,
                  current_step_index: updatedRun.current_step_index,
                  interaction_mode: updatedRun.interaction_mode,
                },
              }
            : prev,
        );
        if (updatedRun.state === "reviewing" || updatedRun.state === "ended") {
          void loadRun(true);
        }
      },
      onStepAdvanced: (idx) => {
        setDetail((prev) =>
          prev ? { ...prev, run: { ...prev.run, current_step_index: idx } } : prev,
        );
        setLastStepFeedback(null);
        setEliminatedOptions([]);
        setTimeFreezeBonus(0);
        stepStartRef.current = Date.now();
      },
      onParticipantProgressed: (participant) => {
        setDetail((prev) => {
          if (!prev) return prev;
          const existing = prev.participants ?? [];
          const nextList = [
            ...existing.filter((p) => p.user_id !== participant.user_id),
            participant,
          ].sort(
            (a, b) =>
              b.game_points - a.game_points ||
              b.accuracy_percent - a.accuracy_percent,
          );
          const isMe = participant.user_id === me.user.id;
          return {
            ...prev,
            participants: nextList,
            my_participant: isMe ? participant : prev.my_participant,
          };
        });
      },
      onPowerUpActivated: (ev) => {
        if (ev.user_id !== me.user.id) {
          const meta = POWERUP_META[ev.powerup];
          toast.info(`${ev.display_name} activated ${meta?.label ?? ev.powerup}`);
        }
      },
      onResponseSubmitted: () => {
        void loadRun(true);
      },
    });
    void client.connect();
    return () => {
      client.disconnect();
    };
  }, [loadRun, me.user.id, runId]);

  const run = detail?.run ?? null;
  const participants = useMemo(
    () =>
      [...(detail?.participants ?? [])].sort(
        (a, b) =>
          b.game_points - a.game_points ||
          b.accuracy_percent - a.accuracy_percent,
      ),
    [detail?.participants],
  );
  const myParticipant: ActivityRunParticipant | null =
    detail?.my_participant ??
    participants.find((p) => p.user_id === me.user.id) ??
    null;

  const isQuizArenaStepMode = Boolean(
    run &&
      run.activity_type === "quick_quiz" &&
      (run.gameplay_mode === "live_arena" ||
        run.gameplay_mode === "mastery_summit"),
  );

  const quizQuestions = useMemo(() => {
    if (!run || run.activity_type !== "quick_quiz") return [];
    return ((run.config_snapshot as QuickQuizConfig).questions ?? []);
  }, [run]);

  // Determine current active question for Wayground step-by-step Quiz Arena / Summit
  const activeQuizQuestion = useMemo(() => {
    if (!isQuizArenaStepMode || quizQuestions.length === 0) return null;
    if (run?.pacing_mode === "teacher_paced") {
      return quizQuestions[run.current_step_index] ?? quizQuestions[0];
    }
    if (inRedemptionMode && (myParticipant?.redemption_queue?.length ?? 0) > 0) {
      const redeemId = myParticipant!.redemption_queue[0];
      return quizQuestions.find((q) => q.id === redeemId) ?? quizQuestions[0];
    }
    return quizQuestions[localStepIdx] ?? null;
  }, [
    inRedemptionMode,
    isQuizArenaStepMode,
    localStepIdx,
    myParticipant,
    quizQuestions,
    run?.current_step_index,
    run?.pacing_mode,
  ]);

  const handleTransitionState = async (target: ActivityRunState) => {
    if (!run) return;
    setActing(true);
    try {
      await transitionActivityRunState(run.id, target);
      toast.success(`Game state: ${target}`);
      await loadRun(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update state.");
    } finally {
      setActing(false);
    }
  };

  const handleTeacherAdvanceStep = async (nextIdx?: number) => {
    if (!run) return;
    setActing(true);
    try {
      await advanceActivityRunStep(run.id, nextIdx);
      await loadRun(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to advance step.");
    } finally {
      setActing(false);
    }
  };

  const handleSubmitQuizOption = async (optionId: string) => {
    if (!run || !activeQuizQuestion || stepSubmitting) return;
    setStepSubmitting(true);
    try {
      const res = await submitActivityStep(run.id, {
        idempotency_key: createUuid(),
        step_id: activeQuizQuestion.id,
        is_redemption: inRedemptionMode,
        duration_ms: Math.max(0, Date.now() - stepStartRef.current),
        answer: { option_id: optionId },
      });
      setLastStepFeedback(res);
      setDetail((prev) =>
        prev ? { ...prev, my_participant: res.participant } : prev,
      );
      if (res.shield_absorbed) {
        toast.info("Streak Shield absorbed that miss — try again!");
      } else if (res.earned_powerup) {
        const puMeta = POWERUP_META[res.earned_powerup];
        toast.success(`Power-Up Earned: ${puMeta?.label ?? res.earned_powerup}!`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit answer.");
    } finally {
      setStepSubmitting(false);
    }
  };

  const handleNextLocalQuestion = () => {
    setLastStepFeedback(null);
    setEliminatedOptions([]);
    setTimeFreezeBonus(0);
    stepStartRef.current = Date.now();

    if (inRedemptionMode) {
      if ((myParticipant?.redemption_queue?.length ?? 0) === 0) {
        setInRedemptionMode(false);
      }
      return;
    }

    if (localStepIdx + 1 < quizQuestions.length) {
      setLocalStepIdx((i) => i + 1);
    } else if (
      run?.gameplay_mode === "mastery_summit" &&
      (myParticipant?.redemption_queue?.length ?? 0) > 0
    ) {
      setInRedemptionMode(true);
      toast.info("Redemption Round — retry missed questions to climb to the Summit!");
    } else {
      setLocalStepIdx(quizQuestions.length);
    }
  };

  const handleActivatePowerUp = async (powerup: ActivityPowerUpType) => {
    if (!run) return;
    try {
      const res = await activateActivityPowerUp(run.id, {
        powerup,
        step_id: activeQuizQuestion?.id,
      });
      setDetail((prev) =>
        prev ? { ...prev, my_participant: res.participant } : prev,
      );
      if (res.eliminated_option_ids?.length) {
        setEliminatedOptions(res.eliminated_option_ids);
      }
      if (res.time_bonus_seconds) {
        setTimeFreezeBonus((b) => b + res.time_bonus_seconds!);
      }
      toast.success(`Activated ${POWERUP_META[powerup].label}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Power-up unavailable.");
    }
  };

  const handleWholeActivitySubmit = async (sub: ActivityRuntimeSubmission) => {
    if (!run || wholeSubmitting) return;
    setWholeSubmitting(true);
    try {
      const payload: Record<string, unknown> = {};
      if (sub.answers) payload.answers = sub.answers;
      if (sub.placements) payload.placements = sub.placements;
      if (sub.matchedPairs) {
        payload.matched_pairs = sub.matchedPairs;
        payload.moves = sub.moves ?? 0;
      }
      if (sub.labels) payload.labels = sub.labels;

      const res = await submitActivityResponse(run.id, {
        idempotency_key: createUuid(),
        duration_ms: sub.durationMs,
        response: payload as {
          answers?: Record<string, string>;
          placements?: Record<string, string>;
          matched_pairs?: [string, string][];
          moves?: number;
          labels?: Record<string, string>;
        },
      });
      toast.success(`Score: ${res.response.score} / ${res.response.max_score}`);
      await loadRun(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setWholeSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#101411] text-sm text-[#A6B0A8]">
        <div className="rounded-2xl border border-white/10 bg-[#181F1A]/85 px-6 py-4 backdrop-blur-md">
          Entering Live Game Arena...
        </div>
      </div>
    );
  }

  if (loadError || !detail || !run) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center bg-[#101411] px-4 text-center">
        <div className="max-w-md rounded-2xl border border-white/12 bg-[#181F1A]/90 p-6">
          <h1 className="font-display text-xl font-semibold text-[#F3F0E8]">
            Unable to open game run
          </h1>
          <p className="mt-2 text-xs text-[#A6B0A8]">
            {loadError ?? "Activity run not found."}
          </p>
          <button
            type="button"
            onClick={() => navigate("/activities")}
            className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Activities
          </button>
        </div>
      </div>
    );
  }

  const modeMeta = GAMEPLAY_MODE_META[run.gameplay_mode] ?? GAMEPLAY_MODE_META.classic_focus;
  const avgAccuracy =
    participants.length > 0
      ? Math.round(
          participants.reduce((acc, p) => acc + p.accuracy_percent, 0) /
            participants.length,
        )
      : 0;
  const atSummitCount = participants.filter((p) => p.summit_tier >= 100).length;
  const topStreak = participants.reduce((m, p) => Math.max(m, p.best_streak), 0);

  const isFinishedLocalQuiz =
    isQuizArenaStepMode &&
    run.pacing_mode === "self_paced" &&
    !inRedemptionMode &&
    localStepIdx >= quizQuestions.length;

  const showTeacherCommand = detail.can_manage && teacherTab === "command";

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#101411] text-[#F3F0E8]">
      {/* Pinned Compact Frosted Arena Top Bar */}
      <header className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#181F1A]/92 px-3.5 py-2 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate("/activities")}
            title="Back to Activities"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#101411]/75 text-[#A6B0A8] hover:border-[#8FAF94]/45 hover:text-[#F3F0E8]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-display text-base font-semibold text-[#F3F0E8]">
                {run.title}
              </h1>
              <span className="hidden rounded-full border border-[#8FAF94]/40 bg-[#8FAF94]/15 px-2 py-0.5 text-[10px] font-semibold text-[#8FAF94] sm:inline-flex">
                {modeMeta.label}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                  run.state === "active"
                    ? "border-[#8FAF94]/50 bg-[#8FAF94]/18 text-[#8FAF94]"
                    : run.state === "paused"
                      ? "border-[#D6C29F]/45 bg-[#D6C29F]/15 text-[#D6C29F]"
                      : run.state === "reviewing"
                        ? "border-[#7AAED6]/45 bg-[#7AAED6]/15 text-[#7AAED6]"
                        : "border-white/15 bg-white/5 text-[#A6B0A8]"
                }`}
              >
                {run.state}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 6-Char Workspace Join Code */}
          {run.join_code && run.state !== "ended" && (
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(run.join_code ?? "");
                toast.success(`Copied join code ${run.join_code}`);
              }}
              title="Click to copy workspace Join Code"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6C29F]/45 bg-[#D6C29F]/14 px-2.5 text-xs font-semibold tracking-widest text-[#D6C29F] hover:bg-[#D6C29F]/22"
            >
              <span>{run.join_code}</span>
              <Copy className="h-3 w-3" />
            </button>
          )}

          {/* Realtime status dot */}
          <span
            title={`Realtime sync: ${connState}`}
            className="hidden items-center gap-1.5 rounded-lg border border-white/10 bg-[#101411]/70 px-2.5 py-1 text-[11px] text-[#A6B0A8] md:inline-flex"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connState === "connected"
                  ? "bg-[#8FAF94]"
                  : "animate-pulse bg-[#D6C29F]"
              }`}
            />
            {participants.length} live
          </span>

          {/* Teacher Controls */}
          {detail.can_manage && (
            <>
              <div className="flex items-center rounded-lg border border-white/10 bg-[#101411]/75 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setTeacherTab("command")}
                  className={`cursor-pointer rounded-md px-2 py-1 font-medium ${
                    teacherTab === "command"
                      ? "bg-[#8FAF94]/22 text-[#F3F0E8]"
                      : "text-[#A6B0A8]"
                  }`}
                >
                  Command
                </button>
                <button
                  type="button"
                  onClick={() => setTeacherTab("play")}
                  className={`cursor-pointer rounded-md px-2 py-1 font-medium ${
                    teacherTab === "play"
                      ? "bg-[#8FAF94]/22 text-[#F3F0E8]"
                      : "text-[#A6B0A8]"
                  }`}
                >
                  Play View
                </button>
              </div>

              {run.state === "ready" || run.state === "paused" ? (
                <button
                  type="button"
                  disabled={acting}
                  onClick={() => void handleTransitionState("active")}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-[#8FAF94] px-3 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8] disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {run.state === "paused" ? "Resume" : "Start"}
                </button>
              ) : run.state === "active" ? (
                <button
                  type="button"
                  disabled={acting}
                  onClick={() => void handleTransitionState("paused")}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#D6C29F]/45 bg-[#D6C29F]/15 px-2.5 text-xs font-medium text-[#D6C29F]"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </button>
              ) : null}

              {run.state === "active" &&
                run.pacing_mode === "teacher_paced" &&
                detail.total_steps > 1 && (
                  <button
                    type="button"
                    disabled={acting || run.current_step_index + 1 >= detail.total_steps}
                    onClick={() => void handleTeacherAdvanceStep()}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#8FAF94]/45 bg-[#8FAF94]/18 px-2.5 text-xs font-medium text-[#F3F0E8] disabled:opacity-40"
                  >
                    <span>
                      Next ({run.current_step_index + 1}/{detail.total_steps})
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}

              {run.state !== "reviewing" && (
                <button
                  type="button"
                  disabled={acting}
                  onClick={() => void handleTransitionState("reviewing")}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#7AAED6]/45 bg-[#7AAED6]/15 px-2.5 text-xs font-medium text-[#B8D7F0]"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Review
                </button>
              )}

              {run.state !== "ended" && (
                <button
                  type="button"
                  disabled={acting}
                  onClick={() => void handleTransitionState("ended")}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#D97373]/45 bg-[#D97373]/16 px-2.5 text-xs font-medium text-[#F4C2C2]"
                >
                  <Square className="h-3 w-3" />
                  End
                </button>
              )}
            </>
          )}
        </div>
      </header>

      {/* Main Arena Viewport */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-6xl space-y-5">
          {showTeacherCommand ? (
            /* ================= TEACHER LIVE COMMAND DASHBOARD ================= */
            <>
              {/* Top Stats Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-white/10 bg-[#181F1A]/85 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-[#A6B0A8]">
                    <span>Active Players</span>
                    <Users className="h-3.5 w-3.5 text-[#8FAF94]" />
                  </div>
                  <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#F3F0E8]">
                    {participants.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#181F1A]/85 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-[#A6B0A8]">
                    <span>Class True Accuracy</span>
                    <BarChart3 className="h-3.5 w-3.5 text-[#8FAF94]" />
                  </div>
                  <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#8FAF94]">
                    {avgAccuracy}%
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#181F1A]/85 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-[#A6B0A8]">
                    <span>At Mastery Goal ({run.mastery_goal_percent}%)</span>
                    <Mountain className="h-3.5 w-3.5 text-[#D6C29F]" />
                  </div>
                  <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#D6C29F]">
                    {atSummitCount} / {participants.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#181F1A]/85 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-[#A6B0A8]">
                    <span>Top Streak</span>
                    <Flame className="h-3.5 w-3.5 text-[#D6C29F]" />
                  </div>
                  <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#F3F0E8]">
                    {topStreak}
                  </p>
                </div>
              </div>

              {/* PixiJS Mastery Summit Mountain Stage (when mastery_summit mode) */}
              {run.gameplay_mode === "mastery_summit" && (
                <PixiMasterySummitStage
                  participants={participants}
                  masteryGoalPercent={run.mastery_goal_percent}
                  currentUserId={me.user.id}
                />
              )}

              {/* End-of-Game Podium (when ended/reviewing and leaderboard enabled) */}
              {(run.state === "ended" || run.state === "reviewing") &&
                run.show_leaderboard &&
                participants.length > 0 && (
                  <div className="rounded-2xl border border-[#D6C29F]/30 bg-[#181F1A]/90 p-5">
                    <div className="flex items-center gap-2 font-display text-base font-semibold text-[#D6C29F]">
                      <Trophy className="h-4.5 w-4.5" />
                      <span>Final Podium</span>
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                      {participants.slice(0, 3).map((p, idx) => (
                        <div
                          key={p.user_id}
                          className={`rounded-xl border p-4 text-center ${
                            idx === 0
                              ? "border-[#D6C29F]/60 bg-[#D6C29F]/12"
                              : "border-white/12 bg-[#101411]/75"
                          }`}
                        >
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6B0A8]">
                            #{idx + 1} Place
                          </p>
                          <p className="mt-1 truncate font-display text-base font-semibold text-[#F3F0E8]">
                            {p.display_name || "Learner"}
                          </p>
                          <p className="mt-1 text-sm font-semibold tabular-nums text-[#D6C29F]">
                            {p.game_points} pts
                          </p>
                          <p className="text-[11px] text-[#8FAF94]">
                            True Accuracy: {p.accuracy_percent}% · Best Streak {p.best_streak}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Split Live Roster & Class Accuracy Heatmap */}
              <div className="grid gap-4 lg:grid-cols-2">
                {/* Live Leaderboard / Mastery Roster */}
                <div className="rounded-2xl border border-white/12 bg-[#181F1A]/85 p-4">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                    <h2 className="font-display text-sm font-semibold text-[#F3F0E8]">
                      {run.show_leaderboard ? "Live Leaderboard & Mastery" : "Participant Mastery"}
                    </h2>
                    <button
                      type="button"
                      onClick={() => void loadRun(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-[#A6B0A8] hover:text-[#F3F0E8]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Sync
                    </button>
                  </div>

                  {participants.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#A6B0A8]">
                      Waiting for learners to join via{" "}
                      <strong className="text-[#D6C29F]">{run.join_code}</strong> or{" "}
                      <span className="text-[#F3F0E8]">/activities</span>.
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {participants.map((p, idx) => (
                        <div
                          key={p.user_id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#101411]/75 px-3 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/12 bg-[#181F1A] text-[11px] font-semibold tabular-nums text-[#D6C29F]">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-[#F3F0E8]">
                                {p.display_name || "Learner"}
                              </p>
                              <div className="mt-0.5 flex items-center gap-2 text-[10px] text-[#A6B0A8]">
                                <span className="text-[#8FAF94]">
                                  Accuracy {p.accuracy_percent}%
                                </span>
                                {p.current_streak > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-[#D6C29F]">
                                    <Flame className="h-2.5 w-2.5" />
                                    {p.current_streak}
                                  </span>
                                )}
                                {run.gameplay_mode === "mastery_summit" && (
                                  <span>Summit {p.summit_tier}%</span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right">
                            {run.gameplay_mode !== "classic_focus" && (
                              <p className="text-xs font-semibold tabular-nums text-[#F3F0E8]">
                                {p.game_points} pts
                              </p>
                            )}
                            <p className="text-[10px] tabular-nums text-[#7E8A80]">
                              {p.raw_score}/{p.max_raw_score || "?"} raw
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Live Class Comprehension Heatmap */}
                <div className="rounded-2xl border border-white/12 bg-[#181F1A]/85 p-4">
                  <div className="border-b border-white/10 pb-2.5">
                    <h2 className="font-display text-sm font-semibold text-[#F3F0E8]">
                      Comprehension Heatmap
                    </h2>
                    <p className="text-[11px] text-[#A6B0A8]">
                      True academic accuracy per item (unaffected by game Power-Ups)
                    </p>
                  </div>

                  <div className="mt-3 space-y-2.5">
                    {(detail.heatmap ?? []).map((item) => {
                      const barColor =
                        item.attempts === 0
                          ? "bg-white/15"
                          : item.accuracy_percent >= 80
                            ? "bg-[#8FAF94]"
                            : item.accuracy_percent >= 50
                              ? "bg-[#D6C29F]"
                              : "bg-[#D47A6A]";
                      return (
                        <div key={item.step_id} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate text-[#E3E1D8]">{item.label}</span>
                            <span className="shrink-0 tabular-nums text-[11px] text-[#A6B0A8]">
                              {item.attempts > 0
                                ? `${item.accuracy_percent}% (${item.correct_count}/${item.attempts})`
                                : "No attempts yet"}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#101411]">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                              style={{ width: `${item.attempts > 0 ? item.accuracy_percent : 0}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* ================= LEARNER FULL-SCREEN GAME ARENA ================= */
            <div className="mx-auto max-w-4xl space-y-4">
              {/* Game HUD Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[#181F1A]/90 px-4 py-3 backdrop-blur-md">
                <div className="flex flex-wrap items-center gap-4">
                  {run.gameplay_mode !== "classic_focus" && (
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-[#7E8A80]">
                        Points
                      </p>
                      <p className="font-display text-lg font-semibold tabular-nums text-[#D6C29F]">
                        {myParticipant?.game_points ?? 0}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-[#7E8A80]">
                      True Accuracy
                    </p>
                    <p className="font-display text-lg font-semibold tabular-nums text-[#8FAF94]">
                      {myParticipant?.accuracy_percent ?? 0}%
                    </p>
                  </div>
                  {run.gameplay_mode !== "classic_focus" && (
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-[#7E8A80]">
                        Streak
                      </p>
                      <p className="inline-flex items-center gap-1 font-display text-lg font-semibold tabular-nums text-[#F3F0E8]">
                        <Flame className="h-4 w-4 text-[#D6C29F]" />
                        {myParticipant?.current_streak ?? 0}
                      </p>
                    </div>
                  )}
                </div>

                {/* Power-Up Deck (Server-Validated) */}
                {run.powerups_enabled && run.state === "active" && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["fifty_fifty", "double_points", "streak_shield", "time_freeze"] as ActivityPowerUpType[]).map(
                      (puType) => {
                        const owned =
                          myParticipant?.powerups.find((p) => p.type === puType)?.quantity ?? 0;
                        const isActive = myParticipant?.active_powerup === puType;
                        const meta = POWERUP_META[puType];
                        const disabled =
                          owned <= 0 ||
                          isActive ||
                          (puType === "fifty_fifty" &&
                            (run.activity_type !== "quick_quiz" || !activeQuizQuestion));

                        return (
                          <button
                            key={puType}
                            type="button"
                            disabled={disabled}
                            onClick={() => void handleActivatePowerUp(puType)}
                            title={`${meta.label}: ${meta.description}`}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                              isActive
                                ? "border-[#D6C29F] bg-[#D6C29F]/25 text-[#F3F0E8]"
                                : owned > 0
                                  ? "border-[#8FAF94]/50 bg-[#8FAF94]/16 text-[#F3F0E8] hover:bg-[#8FAF94]/28"
                                  : "border-white/10 bg-[#101411]/70 text-[#7E8A80]"
                            }`}
                          >
                            {puType === "streak_shield" ? (
                              <Shield className="h-3 w-3 text-[#8FAF94]" />
                            ) : puType === "time_freeze" ? (
                              <Timer className="h-3 w-3 text-[#7AAED6]" />
                            ) : (
                              <Zap className="h-3 w-3 text-[#D6C29F]" />
                            )}
                            <span>{meta.shortLabel}</span>
                            {owned > 0 && (
                              <span className="rounded-full bg-[#101411] px-1.5 text-[10px] tabular-nums text-[#D6C29F]">
                                {owned}
                              </span>
                            )}
                          </button>
                        );
                      },
                    )}
                  </div>
                )}
              </div>

              {/* Compact PixiJS Mountain Climb Strip for Learners in Mastery Summit */}
              {run.gameplay_mode === "mastery_summit" && (
                <PixiMasterySummitStage
                  participants={
                    participants.length > 0
                      ? participants
                      : myParticipant
                        ? [myParticipant]
                        : []
                  }
                  masteryGoalPercent={run.mastery_goal_percent}
                  currentUserId={me.user.id}
                  compact
                />
              )}

              {/* Step-by-Step Wayground Quiz Arena / Summit Player */}
              {isQuizArenaStepMode ? (
                isFinishedLocalQuiz || run.state === "ended" ? (
                  <div className="rounded-2xl border border-[#8FAF94]/35 bg-[#181F1A]/90 p-7 text-center">
                    <Mountain className="mx-auto h-9 w-9 text-[#D6C29F]" />
                    <h2 className="mt-3 font-display text-2xl font-semibold text-[#F3F0E8]">
                      {myParticipant && myParticipant.summit_tier >= 100
                        ? "Summit Reached!"
                        : "Round Complete"}
                    </h2>
                    <p className="mt-1.5 text-sm text-[#A6B0A8]">
                      True Accuracy:{" "}
                      <strong className="text-[#8FAF94]">
                        {myParticipant?.accuracy_percent ?? 0}%
                      </strong>{" "}
                      · Game Points:{" "}
                      <strong className="text-[#D6C29F]">
                        {myParticipant?.game_points ?? 0}
                      </strong>{" "}
                      · Best Streak:{" "}
                      <strong className="text-[#F3F0E8]">
                        {myParticipant?.best_streak ?? 0}
                      </strong>
                    </p>
                    {run.gameplay_mode === "mastery_summit" &&
                      (myParticipant?.redemption_queue?.length ?? 0) > 0 &&
                      run.state === "active" && (
                        <button
                          type="button"
                          onClick={() => setInRedemptionMode(true)}
                          className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#D6C29F] px-4 py-2 text-xs font-semibold text-[#101411]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Start Redemption Round ({myParticipant!.redemption_queue.length} missed)
                        </button>
                      )}
                  </div>
                ) : activeQuizQuestion ? (
                  <div className="rounded-2xl border border-white/12 bg-[#181F1A]/92 p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A6B0A8]">
                      <span className="font-medium text-[#8FAF94]">
                        {inRedemptionMode
                          ? "Redemption Round · Climb Back Up"
                          : `Question ${
                              (run.pacing_mode === "teacher_paced"
                                ? run.current_step_index
                                : localStepIdx) + 1
                            } of ${quizQuestions.length}`}
                      </span>
                      <div className="flex items-center gap-2">
                        {timeFreezeBonus > 0 && (
                          <span className="rounded-full border border-[#7AAED6]/45 bg-[#7AAED6]/15 px-2 py-0.5 text-[10px] text-[#B8D7F0]">
                            +{timeFreezeBonus}s Buffer Active
                          </span>
                        )}
                        {myParticipant?.active_powerup && (
                          <span className="rounded-full border border-[#D6C29F]/50 bg-[#D6C29F]/15 px-2 py-0.5 text-[10px] font-semibold text-[#D6C29F]">
                            {POWERUP_META[myParticipant.active_powerup as ActivityPowerUpType]?.label ??
                              myParticipant.active_powerup}{" "}
                            Armed
                          </span>
                        )}
                      </div>
                    </div>

                    <h2 className="mt-3 font-display text-xl font-semibold leading-snug text-[#F3F0E8]">
                      <MathSpan text={activeQuizQuestion.prompt} />
                    </h2>

                    <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                      {activeQuizQuestion.options.map((opt, idx) => {
                        const eliminated = eliminatedOptions.includes(opt.id);
                        const isLocked =
                          run.state !== "active" ||
                          !detail.can_submit ||
                          stepSubmitting ||
                          eliminated ||
                          Boolean(lastStepFeedback && !lastStepFeedback.shield_absorbed);
                        const isCorrectReveal =
                          lastStepFeedback &&
                          !lastStepFeedback.shield_absorbed &&
                          lastStepFeedback.correct_answer === opt.id;

                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={isLocked}
                            onClick={() => void handleSubmitQuizOption(opt.id)}
                            className={`flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors disabled:cursor-default ${
                              eliminated
                                ? "border-white/5 bg-[#101411]/35 text-[#7E8A80] line-through opacity-35"
                                : isCorrectReveal
                                  ? "border-[#8FAF94] bg-[#8FAF94]/22 text-[#F3F0E8]"
                                  : "border-white/14 bg-[#101411]/80 text-[#F3F0E8] hover:border-[#8FAF94]/60 hover:bg-[#222B24]"
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-white/12 bg-[#181F1A] text-xs font-semibold text-[#D6C29F]">
                                {String.fromCharCode(65 + idx)}
                              </span>
                              <MathSpan text={opt.label} />
                            </span>
                            {isCorrectReveal && (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#8FAF94]" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Immediate Step Feedback Banner */}
                    {lastStepFeedback && (
                      <div
                        className={`mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 ${
                          lastStepFeedback.is_correct
                            ? "border-[#8FAF94]/45 bg-[#8FAF94]/14"
                            : lastStepFeedback.shield_absorbed
                              ? "border-[#D6C29F]/45 bg-[#D6C29F]/14"
                              : "border-[#D47A6A]/45 bg-[#D47A6A]/14"
                        }`}
                      >
                        <div className="space-y-0.5 text-xs">
                          <p className="flex items-center gap-1.5 font-semibold text-[#F3F0E8]">
                            {lastStepFeedback.is_correct ? (
                              <>
                                <CheckCircle2 className="h-4 w-4 text-[#8FAF94]" />
                                Correct! +{lastStepFeedback.points_earned} pts
                              </>
                            ) : lastStepFeedback.shield_absorbed ? (
                              <>
                                <Shield className="h-4 w-4 text-[#D6C29F]" />
                                Streak Shield protected you — pick another answer!
                              </>
                            ) : (
                              <>
                                <XCircle className="h-4 w-4 text-[#D47A6A]" />
                                Not quite — queued for redemption!
                              </>
                            )}
                          </p>
                          {lastStepFeedback.explanation && !lastStepFeedback.shield_absorbed && (
                            <p className="text-[#D8DDD8]">
                              <MathSpan text={lastStepFeedback.explanation} />
                            </p>
                          )}
                        </div>

                        {!lastStepFeedback.shield_absorbed &&
                          run.pacing_mode === "self_paced" && (
                            <button
                              type="button"
                              onClick={handleNextLocalQuestion}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8]"
                            >
                              <span>Continue</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                      </div>
                    )}
                  </div>
                ) : null
              ) : (
                /* Unified 5-Type Runtime Host for Classic Focus & Interactive Canvas Types */
                <div className="min-h-[460px]">
                  <ActivityRuntimeHost
                    activityType={run.activity_type}
                    title={run.title}
                    densityMode={run.density_mode}
                    config={run.config_snapshot}
                    state={run.state}
                    mode="live"
                    canSubmit={detail.can_submit}
                    submitting={wholeSubmitting}
                    latestResponse={detail.my_responses?.[0] ?? null}
                    onSubmit={(sub) => void handleWholeActivitySubmit(sub)}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

