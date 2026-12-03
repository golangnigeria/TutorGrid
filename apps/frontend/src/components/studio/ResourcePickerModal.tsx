import { type ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { FileImage, FileSpreadsheet, FileText, Search, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";
import { AuthApiError } from "@/lib/auth";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  ALLOWED_RESOURCE_ACCEPT,
  completeResourceUpload,
  listResources,
  requestUploadURL,
  uploadFileDirectlyToB2,
  validateFilePreFlight,
  type ResourceCategory,
  type ResourceItem,
} from "@/lib/resources";

interface ResourcePickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (resource: ResourceItem) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function ResourceTypeIcon({ mime }: { mime: string }) {
  if (mime.startsWith("image/")) {
    return <FileImage className="h-4 w-4 text-primary" aria-hidden="true" />;
  }
  if (mime.includes("presentation") || mime.includes("powerpoint")) {
    return <FileSpreadsheet className="h-4 w-4 text-ochre" aria-hidden="true" />;
  }
  return <FileText className="h-4 w-4 text-primary" aria-hidden="true" />;
}

export function ResourcePickerModal({ open, onClose, onSelect }: ResourcePickerModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<ResourceCategory>("all");
  const [items, setItems] = useState<ResourceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listResources({ search, category, limit: 50 });
      setItems(res.resources);
    } catch (err) {
      setError(err instanceof AuthApiError ? err.message : "Unable to load Resource Library.");
    } finally {
      setLoading(false);
    }
  }, [search, category]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => void load(), 120);
    return () => window.clearTimeout(t);
  }, [open, load]);

  if (!open) return null;

  const handleQuickUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const preflight = validateFilePreFlight(file);
    if (preflight) {
      toast.error(preflight);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setUploading(true);
    try {
      const presigned = await requestUploadURL(file.name, file.type, file.size);
      await uploadFileDirectlyToB2(presigned.upload_url, file);
      const completed = await completeResourceUpload(presigned.resource.id);
      toast.success(`Uploaded & attached ${completed.resource.filename}`);
      onSelect(completed.resource);
      onClose();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <OverlayPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="resource-picker-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-background p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[82vh] w-full max-w-xl flex-col rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2
              id="resource-picker-title"
              className="font-display text-lg font-semibold text-foreground"
            >
              Attach Resource Library File
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Files remain reference attachments (downloads only · never auto-converted).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close resource picker"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search workspace files..."
              className="min-h-9 w-full rounded-xl border border-border bg-background py-1.5 pr-3 pl-9 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
            />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept={ALLOWED_RESOURCE_ACCEPT}
            onChange={(e) => void handleQuickUpload(e)}
            className="sr-only"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
            {uploading ? "Uploading..." : "Upload New"}
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1">
          {(["all", "documents", "slides", "images"] as ResourceCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                category === cat
                  ? "bg-primary/20 text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {cat === "documents" ? "PDFs" : cat}
            </button>
          ))}
        </div>

        <div className="mt-3 flex-1 overflow-y-auto rounded-xl border border-border bg-background">
          {loading && <p className="p-4 text-xs text-muted-foreground">Loading files...</p>}
          {error && <p className="p-4 text-xs text-destructive">{error}</p>}
          {!loading && !error && items.length === 0 && (
            <p className="p-6 text-center text-xs text-muted-foreground">
              No matching files in this workspace yet. Upload a PDF, PowerPoint, or image above.
            </p>
          )}
          {!loading && !error && items.length > 0 && (
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ResourceTypeIcon mime={item.content_type} />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{item.filename}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatBytes(item.size_bytes)} · Unscanned
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(item);
                      onClose();
                    }}
                    className="shrink-0 cursor-pointer rounded-lg border border-primary/40 bg-primary/14 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/24"
                  >
                    Attach
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      </div>
    </OverlayPortal>
  );
}
