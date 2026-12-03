import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  Copy,
  Layers,
  MoreHorizontal,
  PenTool,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { MeResponse } from "@/lib/auth";
import {
  archiveWhiteboard,
  createWhiteboard,
  deleteWhiteboard,
  duplicateWhiteboard,
  listWhiteboards,
  unarchiveWhiteboard,
  type WhiteboardListItem,
} from "@/lib/whiteboards";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  WHITEBOARD_PAGE_TEMPLATES,
  WHITEBOARD_SURFACE_THEMES,
  type WhiteboardDensityMode,
  type WhiteboardTemplate,
  type WhiteboardTheme,
} from "@/whiteboard/core/schema";
import { useTheme } from "@/lib/theme-context";

interface BoardsLibraryViewProps {
  me: MeResponse;
}

type StatusTab = "" | "draft" | "published" | "archived";

const STATUS_TABS: Array<{ id: StatusTab; label: string }> = [
  { id: "", label: "Active" },
  { id: "draft", label: "Drafts" },
  { id: "published", label: "Published" },
  { id: "archived", label: "Archived" },
];

export function BoardsLibraryView({ me }: BoardsLibraryViewProps) {
  const navigate = useNavigate();
  const { theme: appTheme } = useTheme();
  const activeMembership =
    me.memberships.find((m) => m.tenant_id === me.active_tenant_id) ?? null;
  const isLearner = activeMembership?.role === "learner";

  const [boards, setBoards] = useState<WhiteboardListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState<StatusTab>("");
  const [search, setSearch] = useState("");

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSubject, setNewSubject] = useState("");
  const [newGradeBand, setNewGradeBand] = useState("");
  const [newDensity, setNewDensity] =
    useState<WhiteboardDensityMode>("middle");
  const [newTheme, setNewTheme] = useState<WhiteboardTheme>(() =>
    appTheme === "light" ? "light_paper" : "dark_slate",
  );
  const [newTemplate, setNewTemplate] = useState<WhiteboardTemplate>("blank");
  const [creating, setCreating] = useState(false);

  // Delete confirm modal (never window.confirm)
  const [deleteTarget, setDeleteTarget] = useState<WhiteboardListItem | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  const loadBoards = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listWhiteboards({
        status: isLearner ? undefined : statusTab || undefined,
        search: search.trim() || undefined,
      });
      setBoards(list);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load whiteboards.",
      );
    } finally {
      setLoading(false);
    }
  }, [isLearner, statusTab, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadBoards();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadBoards]);

  const handleCreate = async () => {
    const trimmed = newTitle.trim();
    if (!trimmed) {
      toast.error("Please enter a whiteboard title.");
      return;
    }
    setCreating(true);
    try {
      const detail = await createWhiteboard({
        title: trimmed,
        subject: newSubject.trim(),
        grade_band: newGradeBand.trim(),
        density_mode: newDensity,
        theme: newTheme,
        template: newTemplate,
      });
      setCreateOpen(false);
      setNewTitle("");
      toast.success("Whiteboard created");
      navigate(`/boards/${detail.board.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create whiteboard.",
      );
    } finally {
      setCreating(false);
    }
  };

  const handleDuplicate = async (boardId: string) => {
    try {
      const copy = await duplicateWhiteboard(boardId);
      toast.success("Whiteboard duplicated");
      navigate(`/boards/${copy.board.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to duplicate whiteboard.",
      );
    }
  };

  const handleArchiveToggle = async (item: WhiteboardListItem) => {
    try {
      if (item.board.status === "archived") {
        await unarchiveWhiteboard(item.board.id);
        toast.success("Whiteboard restored");
      } else {
        await archiveWhiteboard(item.board.id);
        toast.success("Whiteboard archived");
      }
      void loadBoards();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update whiteboard.",
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteWhiteboard(deleteTarget.board.id);
      toast.success("Draft whiteboard deleted");
      setDeleteTarget(null);
      void loadBoards();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete whiteboard.",
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="space-y-5 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
            Whiteboards
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {isLearner
              ? "Open published whiteboards or join active live sessions directly."
              : "Multi-page educational canvases with real-time collaboration and LiveKit audio/video."}
          </p>
        </div>
        {!isLearner && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Whiteboard
          </button>
        )}
      </div>

      {/* Unified Linear-Style Frosted Table Card */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card backdrop-blur-md">
        {/* Status Tabs & Search Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          {!isLearner ? (
            <div className="flex items-center gap-1">
              {STATUS_TABS.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => setStatusTab(t.id)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    statusTab === t.id
                      ? "border border-primary/40 bg-primary/18 text-foreground"
                      : "border border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-xs font-medium text-muted-foreground">
              Available Boards
            </span>
          )}

          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search whiteboards..."
              className="h-8 w-full rounded-xl border border-border bg-background pl-8 pr-3 text-xs text-foreground outline-none focus:border-primary"
            />
          </div>
        </div>

        {/* Table Rows */}
        {loading ? (
          <div className="px-6 py-12 text-center text-xs text-muted-foreground">
            Loading workspace whiteboards...
          </div>
        ) : boards.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <PenTool className="mx-auto h-7 w-7 text-primary" />
            <p className="mt-3 font-display text-base font-medium text-foreground">
              No whiteboards yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {isLearner
                ? "When your teacher publishes a board or goes live, it will appear here."
                : "Create a multi-page teaching board with math grids, hand-drawn RoughJS shapes, and versioned snapshots."}
            </p>
            {!isLearner && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                <Plus className="h-3.5 w-3.5" />
                Create First Whiteboard
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {boards.map((item) => {
              const { board, can_edit } = item;
              return (
                <div
                  key={board.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-white/[0.02]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-background text-primary">
                      <PenTool className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/boards/${board.id}`}
                          className="truncate text-sm font-medium text-foreground hover:text-primary"
                        >
                          {board.title}
                        </Link>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            board.status === "published"
                              ? "border-primary/40 bg-primary/12 text-primary"
                              : board.status === "archived"
                                ? "border-ochre/35 bg-ochre/10 text-ochre"
                                : "border-border bg-muted/60 text-muted-foreground"
                          }`}
                        >
                          {board.latest_published_version_number > 0
                            ? `v${board.latest_published_version_number}`
                            : "Draft"}
                        </span>
                        {!can_edit && (
                          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">
                            Shared
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Layers className="h-3 w-3 text-ochre" />
                          {board.page_count}{" "}
                          {board.page_count === 1 ? "page" : "pages"}
                        </span>
                        <span>·</span>
                        <span>{board.object_count} objects</span>
                        {board.subject && (
                          <>
                            <span>·</span>
                            <span>{board.subject}</span>
                          </>
                        )}
                        {board.grade_band && (
                          <>
                            <span>·</span>
                            <span>{board.grade_band}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="hidden text-[11px] text-muted-foreground md:inline">
                      Updated {new Date(board.updated_at).toLocaleDateString()}
                    </span>

                    <Link
                      to={`/boards/${board.id}`}
                      className="inline-flex h-8 items-center rounded-lg border border-primary/35 bg-primary/15 px-3 text-xs font-medium text-foreground transition-colors hover:bg-primary/25"
                    >
                      {can_edit ? "Open Board" : "Open"}
                    </Link>

                    {!isLearner && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={`Actions for ${board.title}`}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          className="w-48 rounded-xl border border-border bg-card/95 p-1 text-foreground shadow-none backdrop-blur-md"
                        >
                          <DropdownMenuItem
                            onSelect={() => void handleDuplicate(board.id)}
                            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs focus:bg-secondary"
                          >
                            <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                            Duplicate
                          </DropdownMenuItem>
                          {can_edit && (
                            <DropdownMenuItem
                              onSelect={() => void handleArchiveToggle(item)}
                              className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-ochre focus:bg-secondary"
                            >
                              {board.status === "archived" ? (
                                <>
                                  <ArchiveRestore className="h-3.5 w-3.5" />
                                  Restore
                                </>
                              ) : (
                                <>
                                  <Archive className="h-3.5 w-3.5" />
                                  Archive
                                </>
                              )}
                            </DropdownMenuItem>
                          )}
                          {can_edit &&
                            board.latest_published_version_number === 0 && (
                              <>
                                <DropdownMenuSeparator className="my-1 bg-muted/60" />
                                <DropdownMenuItem
                                  onSelect={() => setDeleteTarget(item)}
                                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-destructive focus:bg-destructive/18"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete Draft
                                </DropdownMenuItem>
                              </>
                            )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Whiteboard Modal */}
      {createOpen && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-foreground">
                  New Educational Whiteboard
                </h2>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-foreground">
                    Title
                  </span>
                  <input
                    autoFocus
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Grade 7 Linear Graphing Lab"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs text-muted-foreground">Subject</span>
                    <input
                      type="text"
                      value={newSubject}
                      onChange={(e) => setNewSubject(e.target.value)}
                      placeholder="Mathematics"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-muted-foreground">Grade Band</span>
                    <input
                      type="text"
                      value={newGradeBand}
                      onChange={(e) => setNewGradeBand(e.target.value)}
                      placeholder="Grades 6-8"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs text-muted-foreground">Age Density</span>
                  <select
                    value={newDensity}
                    onChange={(e) =>
                      setNewDensity(e.target.value as WhiteboardDensityMode)
                    }
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                  >
                    <option value="early_learners">Early Learners (Pre-K – K)</option>
                    <option value="primary">Primary (Grades 1–5)</option>
                    <option value="middle">Middle School (Grades 6–8)</option>
                    <option value="high_school">High School (Grades 9–12)</option>
                  </select>
                </label>

                <div className="space-y-1.5">
                  <span className="text-xs text-muted-foreground">Canvas Surface</span>
                  <div className="grid grid-cols-3 gap-2">
                    {(Object.keys(WHITEBOARD_SURFACE_THEMES) as WhiteboardTheme[]).map(
                      (tk) => {
                        const t = WHITEBOARD_SURFACE_THEMES[tk];
                        return (
                          <button
                            key={tk}
                            type="button"
                            onClick={() => setNewTheme(tk)}
                            className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-xs ${
                              newTheme === tk
                                ? "border-primary bg-primary/15 text-foreground"
                                : "border-border bg-background text-muted-foreground"
                            }`}
                          >
                            <span
                              style={{ backgroundColor: t.canvasFill }}
                              className="h-5 w-full rounded border border-border"
                            />
                            <span>{t.label}</span>
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs text-muted-foreground">
                    Starter Page Template
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {WHITEBOARD_PAGE_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setNewTemplate(tpl.id)}
                        className={`rounded-xl border px-3 py-2 text-left text-xs ${
                          newTemplate === tpl.id
                            ? "border-primary/50 bg-primary/18 text-foreground"
                            : "border-border bg-background text-muted-foreground"
                        }`}
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleCreate()}
                  className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {creating ? "Creating..." : "Create & Open"}
                </button>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}

      {/* Delete Draft Confirmation Modal */}
      {deleteTarget && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-destructive/35 bg-card p-6">
              <h2 className="font-display text-lg font-semibold text-foreground">
                Delete Draft Whiteboard?
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                Permanently delete{" "}
                <strong className="text-foreground">
                  {deleteTarget.board.title}
                </strong>
                ? This unpublished draft cannot be recovered.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="rounded-xl border border-border px-3.5 py-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="rounded-xl border border-destructive/50 bg-destructive/20 px-3.5 py-2 text-xs font-semibold text-destructive hover:bg-destructive/30 disabled:opacity-50"
                >
                  {deleting ? "Deleting..." : "Delete Draft"}
                </button>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </section>
  );
}
