import { useState } from "react";
import { Mountain, Play, Shield, Trophy, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  GAMEPLAY_MODE_META,
  launchActivityRun,
  publishActivity,
  type ActivityDetail,
  type ActivityGameplayMode,
  type ActivityHostType,
  type ActivityPacingMode,
  type ActivityRunDetail,
} from "@/lib/activities";

interface LaunchActivityRunModalProps {
  open: boolean;
  activity: ActivityDetail | null;
  hostType?: ActivityHostType;
  hostId?: string | null;
  hostObjectId?: string | null;
  onClose: () => void;
  onLaunched: (runDetail: ActivityRunDetail) => void;
}

const MODES: ActivityGameplayMode[] = [
  "mastery_summit",
  "live_arena",
  "classic_focus",
];

const TIMER_PRESETS = [
  { label: "Untimed", seconds: 0 },
  { label: "15s", seconds: 15 },
  { label: "20s", seconds: 20 },
  { label: "30s", seconds: 30 },
  { label: "45s", seconds: 45 },
  { label: "60s", seconds: 60 },
];

export function LaunchActivityRunModal({
  open,
  activity,
  hostType = "standalone",
  hostId = null,
  hostObjectId = null,
  onClose,
  onLaunched,
}: LaunchActivityRunModalProps) {
  const [gameplayMode, setGameplayMode] =
    useState<ActivityGameplayMode>("mastery_summit");
  const [pacingMode, setPacingMode] =
    useState<ActivityPacingMode>("self_paced");
  const [masteryGoal, setMasteryGoal] = useState(80);
  const [timeLimitSeconds, setTimeLimitSeconds] = useState(0);
  const [powerupsEnabled, setPowerupsEnabled] = useState(true);
  const [showLeaderboard, setShowLeaderboard] = useState(true);
  const [startImmediately, setStartImmediately] = useState(true);
  const [launching, setLaunching] = useState(false);

  if (!open || !activity) return null;

  const isClassic = gameplayMode === "classic_focus";

  const handleSelectMode = (mode: ActivityGameplayMode) => {
    setGameplayMode(mode);
    if (mode === "classic_focus") {
      setPowerupsEnabled(false);
      setShowLeaderboard(false);
      setTimeLimitSeconds(0);
      setPacingMode("self_paced");
    } else if (mode === "mastery_summit") {
      setPowerupsEnabled(true);
      setShowLeaderboard(true);
    } else {
      setShowLeaderboard(true);
    }
  };

  const handleLaunch = async () => {
    setLaunching(true);
    try {
      let versionId = activity.activity.latest_published_version_id;
      if (!versionId) {
        const pub = await publishActivity(activity.activity.id, {
          expected_draft_revision: activity.activity.draft_revision,
          change_summary: "Published automatically before live launch",
        });
        versionId = pub.version.id;
      }

      const detail = await launchActivityRun({
        activity_id: activity.activity.id,
        activity_version_id: versionId,
        host_type: hostType,
        host_id: hostId,
        host_object_id: hostObjectId,
        gameplay_mode: gameplayMode,
        pacing_mode: pacingMode,
        mastery_goal_percent: masteryGoal,
        powerups_enabled: isClassic ? false : powerupsEnabled,
        show_leaderboard: isClassic ? false : showLeaderboard,
        time_limit_seconds: isClassic ? 0 : timeLimitSeconds,
        start_immediately: startImmediately,
      });

      toast.success("Live Game Arena launched", {
        description: detail.run.join_code
          ? `Join Code: ${detail.run.join_code}`
          : undefined,
      });
      onLaunched(detail);
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to launch activity run.",
      );
    } finally {
      setLaunching(false);
    }
  };

  return (
    <OverlayPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="launch-activity-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#101411]/75 p-4 backdrop-blur-sm"
      >
        <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#F3F0E8]/16 bg-[#181F1A]/95 text-[#F3F0E8] backdrop-blur-md">
          <div className="flex items-center justify-between border-b border-[#F3F0E8]/10 px-5 py-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wider text-[#8FAF94] uppercase">
                Host Live Game
              </p>
              <h2
                id="launch-activity-title"
                className="truncate font-display text-lg font-semibold text-[#F3F0E8]"
              >
                {activity.activity.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close launch dialog"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/12 bg-[#101411]/70 text-[#A6B0A8] hover:text-[#F3F0E8]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-5 overflow-y-auto px-5 py-4">
            {!activity.activity.latest_published_version_id && (
              <div className="rounded-xl border border-[#D6C29F]/30 bg-[#D6C29F]/10 px-3.5 py-2.5 text-xs text-[#F3F0E8]">
                This activity is currently a draft. Launching will publish Version 1 automatically so learners get an immutable pinned snapshot.
              </div>
            )}

            {/* Mode Selector */}
            <div>
              <p className="mb-2 text-xs font-semibold text-[#A6B0A8]">
                Select Game Mode
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {MODES.map((mode) => {
                  const meta = GAMEPLAY_MODE_META[mode];
                  const selected = gameplayMode === mode;
                  const ModeIcon =
                    mode === "mastery_summit"
                      ? Mountain
                      : mode === "live_arena"
                        ? Trophy
                        : Shield;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => handleSelectMode(mode)}
                      className={`flex cursor-pointer flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                        selected
                          ? "border-[#8FAF94]/60 bg-[#8FAF94]/16 text-[#F3F0E8]"
                          : "border-[#F3F0E8]/12 bg-[#101411]/60 text-[#A6B0A8] hover:border-[#F3F0E8]/25 hover:text-[#F3F0E8]"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <ModeIcon
                          className={`h-4 w-4 ${selected ? "text-[#D6C29F]" : "text-[#8FAF94]"}`}
                          aria-hidden="true"
                        />
                        <span className="rounded-full border border-[#F3F0E8]/12 bg-[#181F1A] px-2 py-0.5 text-[10px] text-[#D6C29F]">
                          {meta.badge}
                        </span>
                      </div>
                      <p className="mt-2 text-sm font-semibold text-[#F3F0E8]">
                        {meta.label}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#A6B0A8]">
                        {meta.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Pacing */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#A6B0A8]">
                  Pacing Control
                </label>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/70 p-1">
                  <button
                    type="button"
                    onClick={() => setPacingMode("self_paced")}
                    className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      pacingMode === "self_paced"
                        ? "bg-[#8FAF94] text-[#101411]"
                        : "text-[#A6B0A8] hover:text-[#F3F0E8]"
                    }`}
                  >
                    Self-Paced
                  </button>
                  <button
                    type="button"
                    disabled={isClassic}
                    onClick={() => setPacingMode("teacher_paced")}
                    className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      pacingMode === "teacher_paced"
                        ? "bg-[#8FAF94] text-[#101411]"
                        : "text-[#A6B0A8] hover:text-[#F3F0E8]"
                    }`}
                  >
                    Teacher-Paced
                  </button>
                </div>
              </div>

              {!isClassic && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#A6B0A8]">
                    Per-Question Timer
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {TIMER_PRESETS.map((preset) => (
                      <button
                        key={preset.seconds}
                        type="button"
                        onClick={() => setTimeLimitSeconds(preset.seconds)}
                        className={`cursor-pointer rounded-lg border px-2 py-1 text-xs font-medium ${
                          timeLimitSeconds === preset.seconds
                            ? "border-[#D6C29F]/60 bg-[#D6C29F]/18 text-[#F3F0E8]"
                            : "border-[#F3F0E8]/12 bg-[#101411]/60 text-[#A6B0A8] hover:text-[#F3F0E8]"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Mastery Goal Slider */}
            {gameplayMode === "mastery_summit" && (
              <div className="rounded-xl border border-[#8FAF94]/28 bg-[#101411]/65 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#F3F0E8]">
                    Mastery Summit Goal
                  </span>
                  <span className="font-semibold text-[#D6C29F]">
                    {masteryGoal}% accuracy to summit
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={100}
                  step={5}
                  value={masteryGoal}
                  onChange={(e) => setMasteryGoal(Number(e.target.value))}
                  className="mt-2 w-full accent-[#8FAF94]"
                />
                <p className="mt-1 text-[11px] text-[#A6B0A8]">
                  Missed questions automatically enter each learner&apos;s Spaced Redemption Queue so they can earn mastery and summit the mountain.
                </p>
              </div>
            )}

            {/* Toggles */}
            <div className="space-y-2 rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/55 p-3.5">
              {!isClassic && (
                <>
                  <label className="flex cursor-pointer items-center justify-between gap-3 text-xs">
                    <span className="flex items-center gap-2 text-[#F3F0E8]">
                      <Zap className="h-3.5 w-3.5 text-[#D6C29F]" aria-hidden="true" />
                      Server-validated Power-Ups (50-50, 2x, Shield, +15s)
                    </span>
                    <input
                      type="checkbox"
                      checked={powerupsEnabled}
                      onChange={(e) => setPowerupsEnabled(e.target.checked)}
                      className="h-4 w-4 accent-[#8FAF94]"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between gap-3 text-xs">
                    <span className="text-[#F3F0E8]">
                      Show live leaderboard &amp; podium
                    </span>
                    <input
                      type="checkbox"
                      checked={showLeaderboard}
                      onChange={(e) => setShowLeaderboard(e.target.checked)}
                      className="h-4 w-4 accent-[#8FAF94]"
                    />
                  </label>
                </>
              )}
              <label className="flex cursor-pointer items-center justify-between gap-3 text-xs">
                <span className="text-[#F3F0E8]">
                  Start immediately (skip waiting lobby)
                </span>
                <input
                  type="checkbox"
                  checked={startImmediately}
                  onChange={(e) => setStartImmediately(e.target.checked)}
                  className="h-4 w-4 accent-[#8FAF94]"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#F3F0E8]/10 px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-9 cursor-pointer items-center rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/70 px-3.5 py-1.5 text-xs font-medium text-[#A6B0A8] hover:text-[#F3F0E8]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={launching}
              onClick={() => void handleLaunch()}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#8FAF94] px-4 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8] disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {launching ? "Launching..." : "Launch Live Arena"}
            </button>
          </div>
        </div>
      </div>
    </OverlayPortal>
  );
}
