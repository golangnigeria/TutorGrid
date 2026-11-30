import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Clock,
  Globe,
  Layers,
  LayoutTemplate,
  Lock,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AuthApiError } from "@/lib/auth";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  createLessonFromTemplate,
  deleteReusableItem,
  densityModeLabel,
  listCuratedTemplates,
  listReusableItems,
  updateReusableItem,
  type CuratedStarterTemplate,
  type LessonDocument,
  type LessonSnapshot,
  type ReusableLibraryListItem,
} from "@/lib/lessons";

interface TemplateGalleryModalProps {
  open: boolean;
  onClose: () => void;
  onLessonCreated: (doc: LessonDocument) => void;
}

type GalleryTab = "curated" | "personal" | "workspace";

type SelectedTemplate =
  | { kind: "curated"; template: CuratedStarterTemplate }
  | { kind: "custom"; entry: ReusableLibraryListItem };

export function TemplateGalleryModal({
  open,
  onClose,
  onLessonCreated,
}: TemplateGalleryModalProps) {
  const [tab, setTab] = useState<GalleryTab>("curated");
  const [curated, setCurated] = useState<CuratedStarterTemplate[]>([]);
  const [customTemplates, setCustomTemplates] = useState<ReusableLibraryListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<SelectedTemplate | null>(null);
  const [customTitle, setCustomTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [curatedRes, customRes] = await Promise.all([
        listCuratedTemplates(),
        listReusableItems({ item_type: "lesson_template", limit: 100 }),
      ]);
      setCurated(curatedRes.templates);
      setCustomTemplates(customRes.items);
      setSelected((prev) => {
        if (prev) return prev;
        if (curatedRes.templates.length > 0) {
          setCustomTitle(curatedRes.templates[0].title);
          return { kind: "curated", template: curatedRes.templates[0] };
        }
        return null;
      });
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to load templates.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setConfirmDeleteId(null);
    void loadData();
  }, [open, loadData]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !creating) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, creating, onClose]);

  if (!open) return null;

  const q = search.trim().toLowerCase();

  const filteredCurated = curated.filter((tpl) => {
    if (!q) return true;
    return (
      tpl.title.toLowerCase().includes(q) ||
      tpl.description.toLowerCase().includes(q) ||
      tpl.subject.toLowerCase().includes(q) ||
      tpl.grade_band.toLowerCase().includes(q) ||
      tpl.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const filteredCustom = customTemplates.filter((entry) => {
    if (tab === "personal" && entry.item.scope !== "personal") return false;
    if (tab === "workspace" && entry.item.scope !== "workspace") return false;
    if (!q) return true;
    const it = entry.item;
    return (
      it.title.toLowerCase().includes(q) ||
      it.description.toLowerCase().includes(q) ||
      it.subject.toLowerCase().includes(q) ||
      it.grade_band.toLowerCase().includes(q) ||
      it.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const handleSelectCurated = (tpl: CuratedStarterTemplate) => {
    setSelected({ kind: "curated", template: tpl });
    setCustomTitle(tpl.title);
    setConfirmDeleteId(null);
  };

  const handleSelectCustom = (entry: ReusableLibraryListItem) => {
    setSelected({ kind: "custom", entry });
    setCustomTitle(entry.item.title);
    setConfirmDeleteId(null);
  };

  const handleCreate = async () => {
    if (!selected) return;
    setCreating(true);
    try {
      const created = await createLessonFromTemplate(
        selected.kind === "curated"
          ? { curated_slug: selected.template.slug, title: customTitle.trim() || undefined }
          : { reusable_item_id: selected.entry.item.id, title: customTitle.trim() || undefined },
      );
      toast.success(`Created "${created.lesson.title}" from template`);
      onClose();
      onLessonCreated(created);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to create lesson from template.");
    } finally {
      setCreating(false);
    }
  };

  const handleToggleScope = async (entry: ReusableLibraryListItem) => {
    const nextScope = entry.item.scope === "personal" ? "workspace" : "personal";
    setMutatingId(entry.item.id);
    try {
      const updated = await updateReusableItem(entry.item.id, { scope: nextScope });
      setCustomTemplates((prev) =>
        prev.map((x) => (x.item.id === updated.item.id ? updated : x)),
      );
      toast.success(
        nextScope === "workspace"
          ? "Shared template with workspace"
          : "Moved template to personal library",
      );
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to update template scope.");
    } finally {
      setMutatingId(null);
    }
  };

  const handleDeleteCustom = async (itemId: string) => {
    setMutatingId(itemId);
    try {
      await deleteReusableItem(itemId);
      setCustomTemplates((prev) => prev.filter((x) => x.item.id !== itemId));
      if (selected?.kind === "custom" && selected.entry.item.id === itemId) {
        setSelected(null);
        setCustomTitle("");
      }
      setConfirmDeleteId(null);
      toast.success("Template deleted from library");
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to delete template.");
    } finally {
      setMutatingId(null);
    }
  };

  const personalCount = customTemplates.filter((e) => e.item.scope === "personal").length;
  const workspaceCount = customTemplates.filter((e) => e.item.scope === "workspace").length;

  return (
    <OverlayPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="template-gallery-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#101411]/80 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !creating) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col rounded-2xl border border-[#F3F0E8]/16 bg-[#181F1A]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#F3F0E8]/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <LayoutTemplate className="h-5 w-5 text-[#8FAF94]" aria-hidden="true" />
            <div>
              <h2
                id="template-gallery-title"
                className="font-display text-lg font-semibold text-[#F3F0E8]"
              >
                Lesson Template Gallery
              </h2>
              <p className="text-xs text-[#A6B0A8]">
                Start with a Pre-K–12 instructional blueprint or deep-copy a saved workspace
                template.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={creating}
            aria-label="Close template gallery"
            onClick={onClose}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/14 text-[#A6B0A8] hover:bg-[#222B24] hover:text-[#F3F0E8]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs & Search */}
        <div className="flex flex-col gap-3 border-b border-[#F3F0E8]/10 px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/70 p-1">
            {(
              [
                { id: "curated", label: `Starter Blueprints (${curated.length})` },
                { id: "personal", label: `My Templates (${personalCount})` },
                { id: "workspace", label: `Workspace Shared (${workspaceCount})` },
              ] as Array<{ id: GalleryTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                  tab === t.id
                    ? "bg-[#8FAF94]/20 text-[#F3F0E8]"
                    : "text-[#A6B0A8] hover:text-[#F3F0E8]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-56">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#A6B0A8]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Filter templates"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subject, grade, tag..."
              className="min-h-8 w-full rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/85 py-1.5 pr-3 pl-9 text-xs text-[#F3F0E8] placeholder:text-[#7E8A80] focus-visible:border-[#8FAF94] focus-visible:outline-none"
            />
          </div>
        </div>

        {/* Template Grid */}
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {loading && <p className="text-sm text-[#A6B0A8]">Loading templates...</p>}

          {!loading && tab === "curated" && (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredCurated.length === 0 && (
                <p className="col-span-full py-8 text-center text-xs text-[#A6B0A8]">
                  No starter blueprints match your filter.
                </p>
              )}
              {filteredCurated.map((tpl) => {
                const isSelected =
                  selected?.kind === "curated" && selected.template.slug === tpl.slug;
                return (
                  <button
                    key={tpl.slug}
                    type="button"
                    onClick={() => handleSelectCurated(tpl)}
                    className={`flex cursor-pointer flex-col justify-between rounded-2xl border p-4 text-left transition-colors ${
                      isSelected
                        ? "border-[#8FAF94] bg-[#8FAF94]/14"
                        : "border-[#F3F0E8]/12 bg-[#101411]/65 hover:border-[#F3F0E8]/26"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-sm font-semibold text-[#F3F0E8]">
                          {tpl.title}
                        </h3>
                        {isSelected && (
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#8FAF94] text-[#101411]">
                            <Check className="h-3 w-3" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#A6B0A8]">
                        {tpl.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[10px] text-[#A6B0A8]">
                      {tpl.subject && (
                        <span className="rounded-full border border-[#8FAF94]/30 bg-[#8FAF94]/10 px-2 py-0.5 text-[#8FAF94]">
                          {tpl.subject}
                        </span>
                      )}
                      {tpl.grade_band && (
                        <span className="rounded-full border border-[#F3F0E8]/12 bg-[#181F1A] px-2 py-0.5 text-[#E3E1D8]">
                          {tpl.grade_band}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#F3F0E8]/10 px-2 py-0.5">
                        <Layers className="h-2.5 w-2.5" aria-hidden="true" />
                        {tpl.section_count} sections
                      </span>
                      {tpl.estimated_duration_minutes > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#F3F0E8]/10 px-2 py-0.5">
                          <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                          {tpl.estimated_duration_minutes} min
                        </span>
                      )}
                      <span className="text-[#7E8A80]">{densityModeLabel(tpl.density_mode)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {!loading && tab !== "curated" && (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredCustom.length === 0 && (
                <div className="col-span-full rounded-xl border border-dashed border-[#F3F0E8]/14 bg-[#101411]/45 px-4 py-10 text-center">
                  <p className="text-sm font-medium text-[#F3F0E8]">
                    No {tab === "personal" ? "personal" : "workspace-shared"} templates yet
                  </p>
                  <p className="mt-1 text-xs text-[#A6B0A8]">
                    Open any lesson in Lesson Studio and click{" "}
                    <strong className="text-[#E3E1D8]">Save as Template</strong> to build your
                    reusable catalog.
                  </p>
                </div>
              )}

              {filteredCustom.map((entry) => {
                const it = entry.item;
                const snap = it.payload as LessonSnapshot;
                const secCount = Array.isArray(snap?.sections) ? snap.sections.length : 0;
                const isSelected =
                  selected?.kind === "custom" && selected.entry.item.id === it.id;
                const confirming = confirmDeleteId === it.id;
                const busy = mutatingId === it.id;

                return (
                  <div
                    key={it.id}
                    onClick={() => handleSelectCustom(entry)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectCustom(entry);
                      }
                    }}
                    className={`flex cursor-pointer flex-col justify-between rounded-2xl border p-4 text-left transition-colors ${
                      isSelected
                        ? "border-[#8FAF94] bg-[#8FAF94]/14"
                        : "border-[#F3F0E8]/12 bg-[#101411]/65 hover:border-[#F3F0E8]/26"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-sm font-semibold text-[#F3F0E8]">
                          {it.title}
                        </h3>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            it.scope === "workspace"
                              ? "border-[#8FAF94]/35 bg-[#8FAF94]/12 text-[#8FAF94]"
                              : "border-[#D6C29F]/30 bg-[#D6C29F]/10 text-[#D6C29F]"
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
                      {it.description && (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#A6B0A8]">
                          {it.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-3 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#A6B0A8]">
                        {it.subject && (
                          <span className="rounded-full border border-[#8FAF94]/30 bg-[#8FAF94]/10 px-2 py-0.5 text-[#8FAF94]">
                            {it.subject}
                          </span>
                        )}
                        {it.grade_band && (
                          <span className="rounded-full border border-[#F3F0E8]/12 bg-[#181F1A] px-2 py-0.5 text-[#E3E1D8]">
                            {it.grade_band}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#F3F0E8]/10 px-2 py-0.5">
                          <Layers className="h-2.5 w-2.5" aria-hidden="true" />
                          {secCount} sections
                        </span>
                        {it.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-[#F3F0E8]/10 px-2 py-0.5 text-[#A6B0A8]"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>

                      {entry.can_manage && (
                        <div
                          className="flex items-center justify-end gap-1.5 border-t border-[#F3F0E8]/8 pt-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {confirming ? (
                            <>
                              <span className="mr-auto text-[11px] text-[#F4C2C2]">
                                Delete template?
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDeleteId(null)}
                                className="cursor-pointer rounded-md border border-[#F3F0E8]/14 px-2 py-0.5 text-[11px] text-[#A6B0A8] hover:text-[#F3F0E8]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteCustom(it.id)}
                                className="cursor-pointer rounded-md bg-[#D97373]/28 px-2 py-0.5 text-[11px] font-semibold text-[#F4C2C2] hover:bg-[#D97373]/40"
                              >
                                {busy ? "..." : "Confirm"}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleScope(entry)}
                                className="cursor-pointer rounded-md border border-[#F3F0E8]/12 px-2 py-0.5 text-[11px] text-[#A6B0A8] hover:border-[#8FAF94]/40 hover:text-[#F3F0E8]"
                              >
                                {it.scope === "personal" ? "Share to Workspace" : "Make Personal"}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Delete template ${it.title}`}
                                onClick={() => setConfirmDeleteId(it.id)}
                                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#F4C2C2] hover:bg-[#D97373]/18"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="flex flex-col gap-3 border-t border-[#F3F0E8]/10 bg-[#141A16] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="template-new-lesson-title"
              className="block text-[11px] font-medium text-[#A6B0A8]"
            >
              New Lesson Title (optional override)
            </label>
            <input
              id="template-new-lesson-title"
              type="text"
              disabled={!selected || creating}
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Select a template above..."
              className="mt-1 w-full rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/85 px-3 py-1.5 text-xs text-[#F3F0E8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none disabled:opacity-50"
            />
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2">
            <button
              type="button"
              disabled={creating}
              onClick={onClose}
              className="min-h-9 cursor-pointer rounded-xl border border-[#F3F0E8]/14 px-4 py-1.5 text-xs font-medium text-[#A6B0A8] hover:text-[#F3F0E8]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!selected || creating}
              onClick={() => void handleCreate()}
              className="min-h-9 cursor-pointer rounded-xl bg-[#8FAF94] px-4 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8] disabled:opacity-50"
            >
              {creating ? "Creating Lesson..." : "Create Lesson from Template"}
            </button>
          </div>
        </div>
      </div>
      </div>
    </OverlayPortal>
  );
}
