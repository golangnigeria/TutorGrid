import { Link } from "react-router-dom";
import { ExternalLink, Layers, PenTool, RefreshCw } from "lucide-react";
import type { WhiteboardRefPayload } from "@/lib/lessons";

interface WhiteboardRefBlockCardProps {
  payload: WhiteboardRefPayload;
  lessonId?: string;
  editable: boolean;
  audience?: "teacher" | "learner";
  onChange: (next: WhiteboardRefPayload) => void;
  onReplaceBoard?: () => void;
}

export function WhiteboardRefBlockCard({
  payload,
  lessonId,
  editable,
  audience = "teacher",
  onChange,
  onReplaceBoard,
}: WhiteboardRefBlockCardProps) {
  const boardHref = lessonId
    ? `/boards/${payload.board_id}?lessonId=${encodeURIComponent(lessonId)}`
    : `/boards/${payload.board_id}`;

  return (
    <div className="space-y-3 rounded-xl border border-primary/28 bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/35 bg-primary/15 text-primary">
            <PenTool className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-semibold text-foreground">
              {payload.title || "Linked Educational Whiteboard"}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Layers className="h-3 w-3 text-ochre" aria-hidden="true" />
                {payload.page_count > 0
                  ? `${payload.page_count} ${payload.page_count === 1 ? "page" : "pages"}`
                  : "Multi-page prepared board"}
              </span>
              <span>·</span>
              <span>Prepared board (isolated from live sessions)</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {editable && onReplaceBoard && (
            <button
              type="button"
              onClick={onReplaceBoard}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Switch
            </button>
          )}

          {audience === "teacher" && (
            <Link
              to={boardHref}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <span>Open in Whiteboard Studio</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      {editable ? (
        <div className="grid gap-2.5 border-t border-border pt-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-muted-foreground">
              Board Caption
            </span>
            <input
              type="text"
              value={payload.caption}
              onChange={(e) => onChange({ ...payload, caption: e.target.value })}
              placeholder="e.g. Guided slope & intercept visual practice"
              className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-muted-foreground">
              Presentation Cue
            </span>
            <input
              type="text"
              value={payload.presentation_cue}
              onChange={(e) =>
                onChange({ ...payload, presentation_cue: e.target.value })
              }
              placeholder="e.g. Launch on Page 2 during guided practice"
              className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
            />
          </label>
        </div>
      ) : (
        (payload.caption || (audience === "teacher" && payload.presentation_cue)) && (
          <div className="space-y-1 border-t border-border pt-2.5 text-xs">
            {payload.caption && <p className="text-foreground/90">{payload.caption}</p>}
            {audience === "teacher" && payload.presentation_cue && (
              <p className="text-ochre">Cue: {payload.presentation_cue}</p>
            )}
          </div>
        )
      )}
    </div>
  );
}
