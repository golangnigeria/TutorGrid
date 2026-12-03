import { useCallback, useEffect, useState } from "react";
import { Gamepad2, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  ACTIVITY_TYPE_META,
  createActivity,
  createStarterConfigForType,
  listActivities,
  type ActivityDetail,
  type ActivityType,
} from "@/lib/activities";

interface ActivityPickerModalProps {
  open: boolean;
  lessonTitle?: string;
  lessonSubject?: string;
  lessonGradeBand?: string;
  onClose: () => void;
  onSelect: (detail: ActivityDetail) => void;
}

const ALL_TYPES: ActivityType[] = [
  "quick_quiz",
  "sort_match",
  "fill_blank",
  "memory_match",
  "diagram_label",
];

export function ActivityPickerModal({
  open,
  lessonTitle = "",
  lessonSubject = "",
  lessonGradeBand = "",
  onClose,
  onSelect,
}: ActivityPickerModalProps) {
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<ActivityDetail[]>([]);
  const [loading, setLoading] = useState(false);
  const [creatingType, setCreatingType] = useState<ActivityType | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listActivities({ search: search.trim() || undefined });
      setItems(res.activities ?? []);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to load activities.",
      );
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => void load(), 120);
    return () => window.clearTimeout(t);
  }, [open, load]);

  if (!open) return null;

  const handleQuickCreate = async (type: ActivityType) => {
    setCreatingType(type);
    try {
      const meta = ACTIVITY_TYPE_META[type];
      const baseTitle = lessonTitle.trim()
        ? `${lessonTitle.trim()} — ${meta.shortLabel}`
        : `New ${meta.label}`;
      const created = await createActivity({
        title: baseTitle,
        activity_type: type,
        subject: lessonSubject,
        grade_band: lessonGradeBand,
        config: createStarterConfigForType(type),
      });
      toast.success(`Created "${created.activity.title}"`);
      onSelect(created);
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to create activity.",
      );
    } finally {
      setCreatingType(null);
    }
  };

  return (
    <OverlayPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="activity-picker-heading"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#101411]/75 p-4 backdrop-blur-sm"
      >
        <div className="flex max-h-[85dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#F3F0E8]/16 bg-[#181F1A]/95 text-[#F3F0E8] backdrop-blur-md">
          <div className="flex items-center justify-between border-b border-[#F3F0E8]/10 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <Gamepad2 className="h-4.5 w-4.5 text-[#D6C29F]" aria-hidden="true" />
              <h2
                id="activity-picker-heading"
                className="font-display text-lg font-semibold text-[#F3F0E8]"
              >
                Insert Educational Activity / Game
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close activity picker"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/12 bg-[#101411]/70 text-[#A6B0A8] hover:text-[#F3F0E8]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-4 overflow-y-auto p-5">
            {/* Quick-create any of the 5 starter types */}
            <div>
              <p className="mb-2 text-[11px] font-semibold tracking-wider text-[#8FAF94] uppercase">
                Quick-Create &amp; Embed New Starter
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ALL_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={creatingType !== null}
                    onClick={() => void handleQuickCreate(t)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-2.5 py-1.5 text-xs font-medium text-[#8FAF94] hover:bg-[#8FAF94]/22 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {creatingType === t
                      ? "Creating..."
                      : ACTIVITY_TYPE_META[t].shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* Existing workspace activities */}
            <div className="space-y-2.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#A6B0A8]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search existing workspace activities..."
                  className="w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/80 py-2 pr-3 pl-8 text-xs text-[#F3F0E8] placeholder:text-[#7E8A80] focus:border-[#8FAF94]/50 focus:outline-none"
                />
              </div>

              {loading ? (
                <p className="py-6 text-center text-xs text-[#A6B0A8]">
                  Loading workspace activities...
                </p>
              ) : items.length === 0 ? (
                <p className="rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/55 py-6 text-center text-xs text-[#A6B0A8]">
                  No activities found. Click any starter button above to create one immediately.
                </p>
              ) : (
                <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                  {items.map((item) => {
                    const a = item.activity;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          onSelect(item);
                          onClose();
                        }}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#F3F0E8]/10 bg-[#101411]/65 px-3.5 py-2.5 text-left transition-colors hover:border-[#8FAF94]/50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#F3F0E8]">
                            {a.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#A6B0A8]">
                            {ACTIVITY_TYPE_META[a.activity_type].label} •{" "}
                            {a.status}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-lg bg-[#8FAF94]/16 px-2.5 py-1 text-[11px] font-semibold text-[#8FAF94]">
                          Embed
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </OverlayPortal>
  );
}
