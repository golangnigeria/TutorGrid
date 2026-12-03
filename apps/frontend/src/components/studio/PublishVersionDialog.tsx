import { type FormEvent, useState } from "react";
import { Lock, Send, X } from "lucide-react";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

interface PublishVersionDialogProps {
  open: boolean;
  nextVersionNumber: number;
  lessonTitle: string;
  publishing: boolean;
  onClose: () => void;
  onConfirmPublish: (changeSummary: string) => Promise<void>;
}

export function PublishVersionDialog({
  open,
  nextVersionNumber,
  lessonTitle,
  publishing,
  onClose,
  onConfirmPublish,
}: PublishVersionDialogProps) {
  const [summary, setSummary] = useState("");

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onConfirmPublish(summary.trim());
    setSummary("");
  };

  return (
    <OverlayPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-lesson-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-background p-4 backdrop-blur-sm"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-2xl border border-primary/35 bg-card p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2
                id="publish-lesson-title"
                className="font-display text-lg font-semibold text-foreground"
              >
                Publish Version v{nextVersionNumber}
              </h2>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Freezes an immutable snapshot of{" "}
              <span className="font-medium text-foreground">&ldquo;{lessonTitle}&rdquo;</span> for
              live classroom delivery and workspace peers.
            </p>
          </div>
          <button
            type="button"
            disabled={publishing}
            aria-label="Close publish dialog"
            onClick={onClose}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4">
          <label
            htmlFor="publish-change-summary"
            className="block text-xs font-medium text-foreground/90"
          >
            Release Notes (optional)
          </label>
          <textarea
            id="publish-change-summary"
            rows={3}
            maxLength={500}
            disabled={publishing}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="e.g., Added worked example steps and attached printable word cards."
            className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none disabled:opacity-60"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Unsaved draft changes will be saved automatically before publishing. Future edits create
            a new draft revision without mutating v{nextVersionNumber}.
          </p>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={publishing}
            onClick={onClose}
            className="min-h-9 cursor-pointer rounded-xl border border-border px-4 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={publishing}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {publishing ? "Publishing..." : `Publish v${nextVersionNumber}`}
          </button>
        </div>
      </form>
      </div>
    </OverlayPortal>
  );
}
