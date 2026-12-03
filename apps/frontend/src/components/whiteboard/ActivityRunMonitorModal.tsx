import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity as ActivityIcon,
  CheckSquare,
  ExternalLink,
  Eye,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Rocket,
  Shield,
  Square,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { computeRunAnalyticsSummary } from "@/activity-runtime/contracts";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  GAMEPLAY_MODE_META,
  getActivityRun,
  launchActivityRun,
  listActivityRunResponses,
  listHostActivityRuns,
  transitionActivityRunState,
  updateActivityRunPermissions,
  type ActivityGameplayMode,
  type ActivityInteractionMode,
  type ActivityResponseRecord,
  type ActivityRunDetail,
  type ActivityRunState,
} from "@/lib/activities";
import { fetchCurrentMembers, type TenantMember } from "@/lib/auth";
import type { ActivityObjectPayload, WhiteboardObject } from "@/whiteboard/core/schema";

interface ActivityRunMonitorModalProps {
  open: boolean;
  boardId: string;
  object: WhiteboardObject<ActivityObjectPayload> | null;
  onClose: () => void;
  onSyncObjectRun: (objectId: string, runId: string | null) => void;
}

const MODE_LABELS: Record<ActivityInteractionMode, string> = {
  teacher_only: "Teacher Only",
  selected_learners: "Selected Learners",
  all_learners: "All Workspace Learners",
};

export function ActivityRunMonitorModal({
  open,
  boardId,
  object,
  onClose,
  onSyncObjectRun,
}: ActivityRunMonitorModalProps) {
  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState(false);

  const [runDetail, setRunDetail] = useState<ActivityRunDetail | null>(null);
  const [responses, setResponses] = useState<ActivityResponseRecord[]>([]);
  const [members, setMembers] = useState<TenantMember[]>([]);

  const [interactionMode, setInteractionMode] =
    useState<ActivityInteractionMode>("all_learners");
  const [gameplayMode, setGameplayMode] =
    useState<ActivityGameplayMode>("mastery_summit");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [startImmediately, setStartImmediately] = useState(true);

  const loadRunState = useCallback(
    async (silent = false) => {
      if (!open || !object || !boardId) return;
      if (!silent) setLoading(true);
      try {
        let targetRunId = object.payload.active_run_id ?? null;
        if (!targetRunId) {
          const hostRuns = await listHostActivityRuns({
            host_type: "whiteboard",
            host_id: boardId,
            host_object_id: object.id,
          });
          const latest =
            (hostRuns.runs ?? []).find((r) => r.state !== "ended") ??
            hostRuns.runs?.[0];
          if (latest) targetRunId = latest.id;
        }

        if (targetRunId) {
          const [detail, respData] = await Promise.all([
            getActivityRun(targetRunId),
            listActivityRunResponses(targetRunId).catch(() => ({
              responses: [] as ActivityResponseRecord[],
            })),
          ]);
          setRunDetail(detail);
          setResponses(respData.responses ?? []);
          setInteractionMode(detail.run.interaction_mode);
          setSelectedUserIds(detail.run.allowed_participant_ids ?? []);
        } else {
          setRunDetail(null);
          setResponses([]);
          setInteractionMode("all_learners");
          setSelectedUserIds([]);
        }
      } catch (err) {
        if (!silent) {
          toast.error(
            err instanceof Error ? err.message : "Failed to load activity run.",
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [boardId, object, open],
  );

  useEffect(() => {
    if (!open) return;
    void loadRunState(false);
    fetchCurrentMembers()
      .then((res) => setMembers(res.members ?? []))
      .catch(() => setMembers([]));
  }, [open, loadRunState]);

  useEffect(() => {
    if (!open || !runDetail) return;
    const timer = window.setInterval(() => {
      void loadRunState(true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [open, runDetail, loadRunState]);

  if (!open || !object) return null;

  const ap = object.payload;
  const analytics = computeRunAnalyticsSummary(responses);

  const handleLaunchRun = async () => {
    if (acting) return;
    if (interactionMode === "selected_learners" && selectedUserIds.length === 0) {
      toast.error("Select at least one learner or choose All Workspace Learners.");
      return;
    }
    setActing(true);
    try {
      const created = await launchActivityRun({
        activity_id: ap.activity_id,
        activity_version_id: ap.activity_version_id ?? null,
        host_type: "whiteboard",
        host_id: boardId,
        host_object_id: object.id,
        interaction_mode: interactionMode,
        allowed_participant_ids:
          interactionMode === "selected_learners" ? selectedUserIds : [],
        gameplay_mode: gameplayMode,
        powerups_enabled: gameplayMode !== "classic_focus",
        show_leaderboard: gameplayMode !== "classic_focus",
        start_immediately: startImmediately,
      });
      setRunDetail(created);
      setResponses([]);
      onSyncObjectRun(object.id, created.run.id);
      toast.success(
        startImmediately
          ? "Activity run launched live!"
          : "Activity run staged in Ready state.",
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to launch activity run.",
      );
    } finally {
      setActing(false);
    }
  };

  const handleTransitionState = async (nextState: ActivityRunState) => {
    if (!runDetail || acting) return;
    setActing(true);
    try {
      const updated = await transitionActivityRunState(runDetail.run.id, nextState);
      setRunDetail((prev) =>
        prev ? { ...prev, run: updated.run } : prev,
      );
      toast.success(`Run state updated to ${updated.run.state}`);
      void loadRunState(true);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update run state.",
      );
    } finally {
      setActing(false);
    }
  };

  const handleSavePermissions = async () => {
    if (!runDetail || acting) return;
    if (interactionMode === "selected_learners" && selectedUserIds.length === 0) {
      toast.error("Select at least one learner for selected_learners mode.");
      return;
    }
    setActing(true);
    try {
      const updated = await updateActivityRunPermissions(runDetail.run.id, {
        interaction_mode: interactionMode,
        allowed_participant_ids:
          interactionMode === "selected_learners" ? selectedUserIds : [],
      });
      setRunDetail((prev) =>
        prev ? { ...prev, run: updated.run } : prev,
      );
      toast.success(`Updated permissions: ${MODE_LABELS[interactionMode]}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update permissions.",
      );
    } finally {
      setActing(false);
    }
  };

  const toggleMemberSelection = (userId: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  };

  return (
    <OverlayPortal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <div
          className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/35 bg-primary/15 text-primary">
                <ActivityIcon className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-foreground">
                  {ap.title || "Activity Run Monitor"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Live Session Isolation · Authoritative Server Grading
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {runDetail && (
                <>
                  <Link
                    to={`/activities/runs/${runDetail.run.id}`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 rounded-full bg-ochre px-3 py-1 text-xs font-semibold text-ochre-foreground hover:bg-ochre/90"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Full-Screen Arena
                  </Link>
                  <button
                    type="button"
                    onClick={() => void loadRunState(false)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-muted/60 px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-full border border-border p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                aria-label="Close run monitor"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
            {loading ? (
              <div className="flex h-48 items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Loading activity run state…
              </div>
            ) : (
              <>
                {/* Run Lifecycle Controls */}
                {runDetail ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Run State:
                        </span>
                        <span className="rounded-full border border-primary/45 bg-primary/18 px-2.5 py-0.5 text-xs font-semibold uppercase text-primary">
                          {runDetail.run.state}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {runDetail.run.join_code ? (
                          <>
                            Join Code:{" "}
                            <span className="font-mono font-semibold text-ochre">
                              {runDetail.run.join_code}
                            </span>{" "}
                            ·{" "}
                          </>
                        ) : null}
                        {GAMEPLAY_MODE_META[runDetail.run.gameplay_mode]?.label ??
                          runDetail.run.gameplay_mode}{" "}
                        · {MODE_LABELS[runDetail.run.interaction_mode]}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {runDetail.run.state === "ready" && (
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => void handleTransitionState("active")}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Start Live
                        </button>
                      )}
                      {runDetail.run.state === "active" && (
                        <>
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => void handleTransitionState("paused")}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-ochre/45 bg-ochre/15 px-3 py-1.5 text-xs font-medium text-ochre hover:bg-ochre/25 disabled:opacity-50"
                          >
                            <Pause className="h-3.5 w-3.5" />
                            Pause
                          </button>
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => void handleTransitionState("ended")}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-destructive/45 bg-destructive/15 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/25 disabled:opacity-50"
                          >
                            <Square className="h-3.5 w-3.5" />
                            End Run
                          </button>
                        </>
                      )}
                      {runDetail.run.state === "paused" && (
                        <>
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => void handleTransitionState("active")}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                          >
                            <Play className="h-3.5 w-3.5" />
                            Resume
                          </button>
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => void handleTransitionState("ended")}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-destructive/45 bg-destructive/15 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/25 disabled:opacity-50"
                          >
                            <Square className="h-3.5 w-3.5" />
                            End Run
                          </button>
                        </>
                      )}
                      {runDetail.run.state === "ended" && (
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => void handleTransitionState("reviewing")}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-sky-600/35 dark:border-sky-400/40 bg-sky-500/12 px-3 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/12 disabled:opacity-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Enter Review
                        </button>
                      )}
                      {(runDetail.run.state === "ended" ||
                        runDetail.run.state === "reviewing") && (
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => void handleLaunchRun()}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                        >
                          <Rocket className="h-3.5 w-3.5" />
                          Launch Fresh Run
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-xl border border-primary/35 bg-primary/10 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-foreground">
                          Ready to Launch Live Run
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Choose a Wayground game mode and learner permissions below.
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-foreground">
                          <input
                            type="checkbox"
                            checked={startImmediately}
                            onChange={(e) => setStartImmediately(e.target.checked)}
                            className="accent-primary"
                          />
                          Start immediately
                        </label>
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => void handleLaunchRun()}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                        >
                          {acting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Rocket className="h-3.5 w-3.5" />
                          )}
                          Launch Run
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-3">
                      {(
                        ["mastery_summit", "live_arena", "classic_focus"] as const
                      ).map((gm) => (
                        <button
                          key={gm}
                          type="button"
                          onClick={() => setGameplayMode(gm)}
                          className={`cursor-pointer rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                            gameplayMode === gm
                              ? "border-ochre/65 bg-ochre/18 font-semibold text-foreground"
                              : "border-border bg-card text-muted-foreground hover:border-foreground/25"
                          }`}
                        >
                          <div>{GAMEPLAY_MODE_META[gm].label}</div>
                          <div className="mt-0.5 text-[10px] font-normal text-muted-foreground">
                            {GAMEPLAY_MODE_META[gm].badge}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Learner Permission Control */}
                <div className="space-y-3 rounded-xl border border-border bg-background p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-ochre">
                      <Shield className="h-4 w-4" />
                      Learner Control & Access Permissions
                    </div>
                    {runDetail && (
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() => void handleSavePermissions()}
                        className="cursor-pointer rounded-full border border-primary/45 bg-primary/15 px-3 py-1 text-[11px] font-medium text-primary hover:bg-primary/25 disabled:opacity-50"
                      >
                        Apply Permissions
                      </button>
                    )}
                  </div>

                  <div className="grid gap-2 sm:grid-cols-3">
                    {(
                      [
                        "teacher_only",
                        "selected_learners",
                        "all_learners",
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setInteractionMode(mode)}
                        className={`cursor-pointer rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          interactionMode === mode
                            ? "border-primary/60 bg-primary/18 font-semibold text-foreground"
                            : "border-border bg-card text-muted-foreground hover:border-foreground/25"
                        }`}
                      >
                        {MODE_LABELS[mode]}
                      </button>
                    ))}
                  </div>

                  {interactionMode === "selected_learners" && (
                    <div className="rounded-xl border border-border bg-card p-3">
                      <div className="mb-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Users className="h-3.5 w-3.5 text-primary" />
                        Allowed Workspace Participants ({selectedUserIds.length} selected)
                      </div>
                      {members.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          No additional workspace members found.
                        </p>
                      ) : (
                        <div className="grid max-h-36 gap-1.5 overflow-y-auto sm:grid-cols-2">
                          {members.map((m) => {
                            const checked = selectedUserIds.includes(m.user_id);
                            return (
                              <label
                                key={m.user_id}
                                className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/8 bg-background px-2.5 py-1.5 text-xs"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleMemberSelection(m.user_id)}
                                  className="accent-primary"
                                />
                                <span className="truncate text-foreground">
                                  {m.display_name || m.email}
                                </span>
                                <span className="ml-auto text-[10px] uppercase text-muted-foreground">
                                  {m.role}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Live Submissions & Analytics */}
                {runDetail && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div className="rounded-xl border border-border bg-background p-3">
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          Submissions
                        </div>
                        <div className="mt-1 font-display text-lg font-semibold text-foreground">
                          {analytics.totalSubmissions}
                        </div>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-3">
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          Participants
                        </div>
                        <div className="mt-1 font-display text-lg font-semibold text-foreground">
                          {analytics.uniqueParticipants}
                        </div>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-3">
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          Avg Score
                        </div>
                        <div className="mt-1 font-display text-lg font-semibold text-primary">
                          {analytics.averagePercent}%
                        </div>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-3">
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          Perfect Runs
                        </div>
                        <div className="mt-1 font-display text-lg font-semibold text-ochre">
                          {analytics.perfectCount}
                        </div>
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-xl border border-border bg-background">
                      <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5 text-xs font-semibold text-foreground">
                        <span className="flex items-center gap-1.5">
                          <CheckSquare className="h-3.5 w-3.5 text-primary" />
                          Submitted Learner Responses
                        </span>
                        <span className="text-[11px] font-normal text-muted-foreground">
                          Auto-refreshing every 4s
                        </span>
                      </div>

                      {responses.length === 0 ? (
                        <div className="p-5 text-center text-xs text-muted-foreground">
                          No submissions received for this run yet.
                        </div>
                      ) : (
                        <div className="max-h-56 overflow-y-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-white/8 text-[10px] uppercase tracking-wider text-muted-foreground">
                              <tr>
                                <th className="px-3.5 py-2">Participant</th>
                                <th className="px-3 py-2">Attempt</th>
                                <th className="px-3 py-2">Score</th>
                                <th className="px-3 py-2">Duration</th>
                                <th className="px-3 py-2">Submitted</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/8">
                              {responses.map((r) => (
                                <tr key={r.id}>
                                  <td className="px-3.5 py-2 font-medium text-foreground">
                                    {r.participant_name || r.participant_user_id.slice(0, 8)}
                                  </td>
                                  <td className="px-3.5 py-2 text-muted-foreground">
                                    #{r.attempt_number}
                                  </td>
                                  <td className="px-3.5 py-2">
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                        r.is_correct
                                          ? "bg-primary/20 text-primary"
                                          : "bg-ochre/15 text-ochre"
                                      }`}
                                    >
                                      {r.score}/{r.max_score}
                                    </span>
                                  </td>
                                  <td className="px-3.5 py-2 text-muted-foreground">
                                    {(r.duration_ms / 1000).toFixed(1)}s
                                  </td>
                                  <td className="px-3.5 py-2 text-muted-foreground">
                                    {new Date(r.submitted_at).toLocaleTimeString()}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </OverlayPortal>
  );
}
