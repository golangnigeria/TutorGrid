import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ExternalLink, Gamepad2, Play, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import type { ActivityRefPayload } from "@/lib/lessons";
import {
  ACTIVITY_TYPE_META,
  GAMEPLAY_MODE_META,
  getActivity,
  type ActivityDetail,
  type ActivityGameplayMode,
} from "@/lib/activities";
import { LaunchActivityRunModal } from "@/components/activities/LaunchActivityRunModal";

interface ActivityRefBlockCardProps {
  payload: ActivityRefPayload;
  lessonId?: string;
  editable: boolean;
  audience?: "teacher" | "learner";
  onChange: (next: ActivityRefPayload) => void;
  onReplaceActivity?: () => void;
}

export function ActivityRefBlockCard({
  payload,
  lessonId,
  editable,
  audience = "teacher",
  onChange,
  onReplaceActivity,
}: ActivityRefBlockCardProps) {
  const navigate = useNavigate();
  const [launchActivity, setLaunchActivity] = useState<ActivityDetail | null>(
    null,
  );
  const [loadingLaunch, setLoadingLaunch] = useState(false);

  const typeMeta = ACTIVITY_TYPE_META[payload.activity_type] ?? {
    label: "Interactive Activity",
    shortLabel: "Activity",
  };
  const modeMeta =
    GAMEPLAY_MODE_META[payload.default_gameplay_mode ?? "mastery_summit"];

  const handleOpenLaunch = async () => {
    setLoadingLaunch(true);
    try {
      const detail = await getActivity(payload.activity_id);
      setLaunchActivity(detail);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to load activity details.",
      );
    } finally {
      setLoadingLaunch(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-[#D6C29F]/28 bg-[#101411]/75 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D6C29F]/35 bg-[#D6C29F]/14 text-[#D6C29F]">
            <Gamepad2 className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-display text-sm font-semibold text-[#F3F0E8]">
                {payload.title || "Linked Educational Activity"}
              </p>
              <span className="rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/14 px-2 py-0.5 text-[10px] font-semibold text-[#8FAF94]">
                {typeMeta.shortLabel}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#A6B0A8]">
              Default mode: {modeMeta?.label ?? "Mastery Summit"} · Declarative
              runtime (safe, isolated live runs)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editable && onReplaceActivity && (
            <button
              type="button"
              onClick={onReplaceActivity}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#F3F0E8]/15 bg-[#181F1A] px-2.5 text-xs font-medium text-[#A6B0A8] transition-colors hover:border-[#8FAF94]/40 hover:text-[#F3F0E8]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Switch
            </button>
          )}

          {audience === "teacher" && (
            <>
              <button
                type="button"
                disabled={loadingLaunch}
                onClick={() => void handleOpenLaunch()}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#8FAF94] px-3 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8] disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {loadingLaunch ? "Loading..." : "Launch Live Game"}
              </button>
              <Link
                to={`/activities/${payload.activity_id}`}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#F3F0E8]/14 bg-[#181F1A] px-2.5 text-xs font-medium text-[#F3F0E8] hover:border-[#D6C29F]/45"
              >
                <span>Edit</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
            </>
          )}
        </div>
      </div>

      {editable ? (
        <div className="grid gap-2.5 border-t border-[#F3F0E8]/10 pt-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[#A6B0A8]">
              Default Live Mode
            </span>
            <select
              value={payload.default_gameplay_mode ?? "mastery_summit"}
              onChange={(e) =>
                onChange({
                  ...payload,
                  default_gameplay_mode: e.target.value as ActivityGameplayMode,
                })
              }
              className="w-full rounded-lg border border-[#F3F0E8]/12 bg-[#181F1A] px-2.5 py-1.5 text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
            >
              <option value="mastery_summit">Mastery Summit (Mountain + Power-Ups)</option>
              <option value="live_arena">Live Arena (Streaks &amp; Leaderboard)</option>
              <option value="classic_focus">Classic Focus (Calm Practice)</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[#A6B0A8]">
              Activity Caption
            </span>
            <input
              type="text"
              value={payload.caption ?? ""}
              onChange={(e) => onChange({ ...payload, caption: e.target.value })}
              placeholder="e.g. Check understanding before moving to independent practice"
              className="w-full rounded-lg border border-[#F3F0E8]/12 bg-[#181F1A] px-2.5 py-1.5 text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
            />
          </label>
        </div>
      ) : (
        payload.caption && (
          <p className="border-t border-[#F3F0E8]/10 pt-2.5 text-xs text-[#E3E1D8]">
            {payload.caption}
          </p>
        )
      )}

      <LaunchActivityRunModal
        open={launchActivity !== null}
        activity={launchActivity}
        hostType="standalone"
        hostId={lessonId ?? null}
        onClose={() => setLaunchActivity(null)}
        onLaunched={(runDetail) =>
          navigate(`/activities/runs/${runDetail.run.id}`)
        }
      />
    </div>
  );
}
