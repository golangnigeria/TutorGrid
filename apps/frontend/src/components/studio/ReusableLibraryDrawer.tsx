import { useCallback, useEffect, useState } from "react";
import {
  Bookmark,
  Globe,
  Layers,
  LayoutTemplate,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AuthApiError } from "@/lib/auth";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  blockTypeLabel,
  createLessonFromTemplate,
  deleteReusableItem,
  listReusableItems,
  updateReusableItem,
  type LessonDocument,
  type LessonSnapshot,
  type ReusableBlockPayload,
  type ReusableItemType,
  type ReusableLibraryListItem,
  type ReusableScope,
  type ReusableSectionPayload,
} from "@/lib/lessons";

interface ReusableLibraryDrawerProps {
  open: boolean;
  canEdit: boolean;
  hasActiveSection: boolean;
  refreshToken?: number;
  onClose: () => void;
  onInsertSection: (payload: ReusableSectionPayload, title: string) => void;
  onInsertBlock: (payload: ReusableBlockPayload, title: string) => void;
  onCreatedLessonFromTemplate: (doc: LessonDocument) => void;
}

type ScopeFilter = "" | ReusableScope;

export function ReusableLibraryDrawer({
  open,
  canEdit,
  hasActiveSection,
  refreshToken = 0,
  onClose,
  onInsertSection,
  onInsertBlock,
  onCreatedLessonFromTemplate,
}: ReusableLibraryDrawerProps) {
  const [itemType, setItemType] = useState<ReusableItemType>("section");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<ReusableLibraryListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listReusableItems({
        item_type: itemType,
        scope: scopeFilter,
        search,
        limit: 100,
      });
      setItems(res.items);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to load reusable library.");
    } finally {
      setLoading(false);
    }
  }, [itemType, scopeFilter, search]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => void load(), 120);
    return () => window.clearTimeout(t);
  }, [open, load, refreshToken]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleToggleScope = async (entry: ReusableLibraryListItem) => {
    const nextScope: ReusableScope = entry.item.scope === "personal" ? "workspace" : "personal";
    setBusyId(entry.item.id);
    try {
      const updated = await updateReusableItem(entry.item.id, { scope: nextScope });
      setItems((prev) =>
        scopeFilter && updated.item.scope !== scopeFilter
          ? prev.filter((x) => x.item.id !== updated.item.id)
          : prev.map((x) => (x.item.id === updated.item.id ? updated : x)),
      );
      toast.success(
        nextScope === "workspace"
          ? "Shared item with workspace"
          : "Moved item back to personal library",
      );
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to update visibility.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (itemId: string) => {
    setBusyId(itemId);
    try {
      await deleteReusableItem(itemId);
      setItems((prev) => prev.filter((x) => x.item.id !== itemId));
      setConfirmDeleteId(null);
      toast.success("Removed item from library");
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to delete library item.");
    } finally {
      setBusyId(null);
    }
  };

  const handleStartFromTemplate = async (entry: ReusableLibraryListItem) => {
    setBusyId(entry.item.id);
    try {
      const created = await createLessonFromTemplate({
        reusable_item_id: entry.item.id,
      });
      toast.success(`Created "${created.lesson.title}" from template`);
      onClose();
      onCreatedLessonFromTemplate(created);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to instantiate template.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <OverlayPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reusable-library-title"
        className="fixed inset-0 z-50 flex justify-end bg-background backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-border bg-card">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Bookmark className="h-4 w-4 text-primary" aria-hidden="true" />
            <div>
              <h2
                id="reusable-library-title"
                className="font-display text-lg font-semibold text-foreground"
              >
                Reusable Library
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Insert independent copies of personal or workspace-shared sections and blocks.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close reusable library"
            onClick={onClose}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Filters */}
        <div className="space-y-2.5 border-b border-border px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-background p-1">
            {(
              [
                { id: "section", label: "Sections" },
                { id: "block", label: "Blocks" },
                { id: "lesson_template", label: "Templates" },
              ] as Array<{ id: ReusableItemType; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setItemType(tab.id);
                  setConfirmDeleteId(null);
                }}
                className={`flex-1 cursor-pointer rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                  itemType === tab.id
                    ? "bg-primary/20 text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search reusable library"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search saved items..."
                className="min-h-8 w-full rounded-xl border border-border bg-background py-1.5 pr-3 pl-9 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-border bg-background p-0.5">
              {(
                [
                  { id: "", label: "All" },
                  { id: "personal", label: "Personal" },
                  { id: "workspace", label: "Workspace" },
                ] as Array<{ id: ScopeFilter; label: string }>
              ).map((sf) => (
                <button
                  key={sf.label}
                  type="button"
                  onClick={() => setScopeFilter(sf.id)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    scopeFilter === sf.id
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {sf.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Item List */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {loading && <p className="text-xs text-muted-foreground">Loading library items...</p>}

          {!loading && items.length === 0 && (
            <div className="rounded-xl border border-dashed border-border bg-background px-4 py-10 text-center">
              <p className="text-sm font-medium text-foreground">No saved items found</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Use the bookmark buttons on any lesson, section, or content block in the studio to
                save reusable copies here.
              </p>
            </div>
          )}

          <ul className="space-y-3">
            {items.map((entry) => {
              const it = entry.item;
              const busy = busyId === it.id;
              const confirming = confirmDeleteId === it.id;

              let detailPill = "";
              if (it.item_type === "block") {
                const bp = it.payload as ReusableBlockPayload;
                detailPill = bp?.block_type ? blockTypeLabel(bp.block_type) : "Block";
              } else if (it.item_type === "section") {
                const sp = it.payload as ReusableSectionPayload;
                const sc = Array.isArray(sp?.sections) ? sp.sections.length : 0;
                const bc = Array.isArray(sp?.blocks) ? sp.blocks.length : 0;
                detailPill = `${sc} ${sc === 1 ? "section" : "sections"} · ${bc} ${bc === 1 ? "block" : "blocks"}`;
              } else {
                const snap = it.payload as LessonSnapshot;
                const sc = Array.isArray(snap?.sections) ? snap.sections.length : 0;
                detailPill = `${sc} ${sc === 1 ? "section" : "sections"}`;
              }

              return (
                <li
                  key={it.id}
                  className="rounded-2xl border border-border bg-background p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-sm font-semibold text-foreground">
                        {it.title}
                      </h3>
                      {it.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{it.description}</p>
                      )}
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                        it.scope === "workspace"
                          ? "border-primary/35 bg-primary/12 text-primary"
                          : "border-ochre/30 bg-ochre/10 text-ochre"
                      }`}
                    >
                      {it.scope === "workspace" ? (
                        <Globe className="h-2.5 w-2.5" aria-hidden="true" />
                      ) : (
                        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                      )}
                      {it.scope === "workspace" ? "Workspace" : "Personal"}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-foreground/90">
                      <Layers className="h-2.5 w-2.5 text-primary" aria-hidden="true" />
                      {detailPill}
                    </span>
                    {it.subject && (
                      <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary">
                        {it.subject}
                      </span>
                    )}
                    {it.grade_band && (
                      <span className="rounded-full border border-border px-2 py-0.5">
                        {it.grade_band}
                      </span>
                    )}
                    {it.tags.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-border px-2 py-0.5 text-muted-foreground"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    {it.item_type === "section" && (
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() =>
                          onInsertSection(it.payload as ReusableSectionPayload, it.title)
                        }
                        className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/14 px-3 py-1 text-xs font-semibold text-primary hover:bg-primary/24 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Insert Section Copy
                      </button>
                    )}
                    {it.item_type === "block" && (
                      <button
                        type="button"
                        disabled={!canEdit || !hasActiveSection}
                        onClick={() => onInsertBlock(it.payload as ReusableBlockPayload, it.title)}
                        className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/14 px-3 py-1 text-xs font-semibold text-primary hover:bg-primary/24 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Insert Block Copy
                      </button>
                    )}
                    {it.item_type === "lesson_template" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStartFromTemplate(entry)}
                        className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/14 px-3 py-1 text-xs font-semibold text-primary hover:bg-primary/24 disabled:opacity-50"
                      >
                        <LayoutTemplate className="h-3.5 w-3.5" aria-hidden="true" />
                        {busy ? "Creating..." : "New Lesson from Template"}
                      </button>
                    )}

                    {entry.can_manage && (
                      <div className="flex items-center gap-1.5">
                        {confirming ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="cursor-pointer rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDelete(it.id)}
                              className="cursor-pointer rounded-md bg-destructive/28 px-2.5 py-1 text-[11px] font-semibold text-destructive hover:bg-destructive/40"
                            >
                              {busy ? "..." : "Delete"}
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleScope(entry)}
                              className="cursor-pointer rounded-md border border-border px-2.5 py-1 text-[11px] text-muted-foreground hover:border-primary/40 hover:text-foreground"
                            >
                              {it.scope === "personal" ? "Share" : "Make Private"}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Delete ${it.title}`}
                              onClick={() => setConfirmDeleteId(it.id)}
                              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-destructive hover:bg-destructive/18"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      </div>
    </OverlayPortal>
  );
}
