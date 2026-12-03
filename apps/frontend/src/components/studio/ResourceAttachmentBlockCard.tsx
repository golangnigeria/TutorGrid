import { useState } from "react";
import {
  AlertTriangle,
  Download,
  FileImage,
  FileSpreadsheet,
  FileText,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { AuthApiError } from "@/lib/auth";
import { getResourceDownloadURL } from "@/lib/resources";
import type { ResourceAttachmentPayload, ResourceRefInfo } from "@/lib/lessons";

interface ResourceAttachmentBlockCardProps {
  payload: ResourceAttachmentPayload;
  availability?: ResourceRefInfo;
  editable: boolean;
  audience?: "teacher" | "learner";
  onChange: (next: ResourceAttachmentPayload) => void;
  onReplaceFile: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function FileIcon({ mime }: { mime: string }) {
  if (mime.startsWith("image/")) {
    return <FileImage className="h-4 w-4 text-primary" aria-hidden="true" />;
  }
  if (mime.includes("presentation") || mime.includes("powerpoint")) {
    return <FileSpreadsheet className="h-4 w-4 text-ochre" aria-hidden="true" />;
  }
  return <FileText className="h-4 w-4 text-primary" aria-hidden="true" />;
}

export function ResourceAttachmentBlockCard({
  payload,
  availability,
  editable,
  audience = "teacher",
  onChange,
  onReplaceFile,
}: ResourceAttachmentBlockCardProps) {
  const [downloading, setDownloading] = useState(false);

  const isAvailable = availability ? availability.available : true;
  const displayFilename = availability?.filename || payload.filename || "Attached resource";
  const displayMime = availability?.content_type || payload.content_type || "";
  const displaySize = availability?.size_bytes || payload.size_bytes || 0;
  const scanStatus = availability?.malware_scan_status ?? "pending";

  // Strictly download via Content-Disposition: attachment: ZERO inline rendering of unscanned files.
  const handleDownload = async () => {
    if (!isAvailable) return;
    setDownloading(true);
    try {
      const res = await getResourceDownloadURL(payload.resource_id);
      const link = document.createElement("a");
      link.href = res.download_url;
      link.download = res.filename;
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to prepare download link.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-background p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card">
            {isAvailable ? (
              <FileIcon mime={displayMime} />
            ) : (
              <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">{displayFilename}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              {displaySize > 0 && <span>{formatBytes(displaySize)}</span>}
              {!isAvailable ? (
                <span className="rounded-full border border-destructive/40 bg-destructive/12 px-2 py-0.5 font-medium text-destructive">
                  Resource Unavailable
                </span>
              ) : scanStatus === "infected" ? (
                <span className="rounded-full border border-destructive/60 bg-destructive/20 px-2 py-0.5 font-semibold text-destructive">
                  Quarantined (Blocked)
                </span>
              ) : scanStatus === "clean" ? (
                <span className="rounded-full border border-primary/35 bg-primary/14 px-2 py-0.5 font-medium text-primary">
                  Verified Clean
                </span>
              ) : scanStatus === "skipped" ? (
                <span className="rounded-full border border-ochre/40 bg-ochre/12 px-2 py-0.5 font-medium text-ochre">
                  Scan Skipped · Attachment only
                </span>
              ) : (
                <span className="rounded-full border border-ochre/30 bg-ochre/10 px-2 py-0.5 font-medium text-ochre">
                  Scanning… · Attachment only
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {editable && (
            <button
              type="button"
              onClick={onReplaceFile}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground/90 hover:border-primary/45"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Replace
            </button>
          )}
          <button
            type="button"
            disabled={!isAvailable || downloading || scanStatus === "infected"}
            onClick={() => void handleDownload()}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary/35 bg-primary/14 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/24 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {downloading ? "Preparing..." : "Download"}
          </button>
        </div>
      </div>

      {editable ? (
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-medium text-muted-foreground">
              Learner Caption (optional)
            </label>
            <input
              type="text"
              value={payload.caption}
              onChange={(e) => onChange({ ...payload, caption: e.target.value })}
              placeholder="e.g., Reference diagram for activity 2"
              className="mt-1 w-full rounded-lg border border-border bg-card/90 px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ochre">
              Teacher Presentation Cue (optional)
            </label>
            <input
              type="text"
              value={payload.presentation_cue}
              onChange={(e) => onChange({ ...payload, presentation_cue: e.target.value })}
              placeholder="e.g., Open page 3 during demonstration"
              className="mt-1 w-full rounded-lg border border-ochre/22 bg-card/90 px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-ochre focus-visible:outline-none"
            />
          </div>
        </div>
      ) : (
        (payload.caption.trim() ||
          (audience !== "learner" && payload.presentation_cue.trim())) && (
          <div className="mt-3 space-y-1.5 border-t border-border pt-2.5 text-xs">
            {payload.caption.trim() && (
              <p className="text-foreground/90">{payload.caption}</p>
            )}
            {audience !== "learner" && payload.presentation_cue.trim() && (
              <p className="rounded-lg border border-ochre/25 bg-ochre/10 px-2.5 py-1.5 text-[11px] text-ochre">
                <span className="font-semibold">Teacher Cue:</span> {payload.presentation_cue}
              </p>
            )}
          </div>
        )
      )}
    </div>
  );
}
