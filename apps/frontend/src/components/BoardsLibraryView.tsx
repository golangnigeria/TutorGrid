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
  const [newTheme, setNewTheme] = useState<WhiteboardTheme>("dark_slate");
  const [newTemplate, setNewTemplate] = useState<WhiteboardTemplate>("blank");
  const [creating, setCreating] = useState(false);

  // Delete confirm modal (never window.confirm)
  const [deleteTarget, setDeleteTarget] = useState<WhiteboardListItem | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  const loadBoards = useCallback(async () => {
    if (isLearner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await listWhiteboards({
        status: statusTab || undefined,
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

  if (isLearner) {
    return (
      <section className="mx-auto my-8 max-w-xl rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/85 p-8 text-center backdrop-blur-md">
        <PenTool className="mx-auto h-8 w-8 text-[#8FAF94]" />
        <h1 className="mt-3 font-display text-2xl font-semibold text-[#F3F0E8]">
          Prepared Whiteboards
        </h1>
        <p className="mt-2 text-sm text-[#A6B0A8]">
          Prepared board authoring is available to teachers and workspace
          administrators. Interactive learner boards will launch directly inside
          Live Classroom sessions.
        </p>
        <Link
          to="/dashboard"
          className="mt-5 inline-flex items-center rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411]"
        >
          Back to Dashboard
        </Link>
      </section>
    );
  }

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
      {/* Slim Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F3F0E8]">
            Whiteboards
          </h1>
          <p className="mt-0.5 text-xs text-[#A6B0A8]">
            Multi-page educational canvases built on TutorGrid&apos;s canonical
            whiteboard-core engine.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#8FAF94] px-4 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Whiteboard
        </button>
      </div>

      {/* Unified Linear-Style Frosted Table Card */}
      <div className="overflow-hidden rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/85 backdrop-blur-md">
        {/* Status Tabs & Search Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F3F0E8]/10 px-4 py-3">
          <div className="flex items-center gap-1">
            {STATUS_TABS.map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={() => setStatusTab(t.id)}
                className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  statusTab === t.id
                    ? "border border-[#8FAF94]/40 bg-[#8FAF94]/18 text-[#F3F0E8]"
                    : "border border-transparent text-[#A6B0A8] hover:text-[#F3F0E8]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A6B0A8]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search whiteboards..."
              className="h-8 w-full rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 pl-8 pr-3 text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]/60"
            />
          </div>
        </div>

        {/* Table Rows */}
        {loading ? (
          <div className="px-6 py-12 text-center text-xs text-[#A6B0A8]">
            Loading workspace whiteboards...
          </div>
        ) : boards.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <PenTool className="mx-auto h-7 w-7 text-[#8FAF94]/70" />
            <p className="mt-3 font-display text-base font-medium text-[#F3F0E8]">
              No whiteboards yet
            </p>
            <p className="mt-1 text-xs text-[#A6B0A8]">
              Create a multi-page teaching board with math grids, hand-drawn
              RoughJS shapes, and versioned snapshots.
            </p>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8]"
            >
              <Plus className="h-3.5 w-3.5" />
              Create First Whiteboard
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#F3F0E8]/8">
            {boards.map((item) => {
              const { board, can_edit } = item;
              return (
                <div
                  key={board.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-white/[0.02]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#8FAF94]/25 bg-[#101411]/80 text-[#8FAF94]">
                      <PenTool className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/boards/${board.id}`}
                          className="truncate text-sm font-medium text-[#F3F0E8] hover:text-[#8FAF94]"
                        >
                          {board.title}
                        </Link>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            board.status === "published"
                              ? "border-[#8FAF94]/40 bg-[#8FAF94]/12 text-[#8FAF94]"
                              : board.status === "archived"
                                ? "border-[#D6C29F]/35 bg-[#D6C29F]/10 text-[#D6C29F]"
                                : "border-white/15 bg-white/5 text-[#A6B0A8]"
                          }`}
                        >
                          {board.latest_published_version_number > 0
                            ? `v${board.latest_published_version_number}`
                            : "Draft"}
                        </span>
                        {!can_edit && (
                          <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-[#A6B0A8]">
                            Shared
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#A6B0A8]">
                        <span className="inline-flex items-center gap-1">
                          <Layers className="h-3 w-3 text-[#D6C29F]" />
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
                    <span className="hidden text-[11px] text-[#7E8A80] md:inline">
                      Updated {new Date(board.updated_at).toLocaleDateString()}
                    </span>

                    <Link
                      to={`/boards/${board.id}`}
                      className="inline-flex h-8 items-center rounded-lg border border-[#8FAF94]/35 bg-[#8FAF94]/15 px-3 text-xs font-medium text-[#F3F0E8] transition-colors hover:bg-[#8FAF94]/25"
                    >
                      Open
                    </Link>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`Actions for ${board.title}`}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#101411]/70 text-[#A6B0A8] hover:text-[#F3F0E8]"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="w-48 rounded-xl border border-[#F3F0E8]/15 bg-[#181F1A]/95 p-1 text-[#F3F0E8] shadow-none backdrop-blur-md"
                      >
                        <DropdownMenuItem
                          onSelect={() => void handleDuplicate(board.id)}
                          className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs focus:bg-[#222B24]"
                        >
                          <Copy className="h-3.5 w-3.5 text-[#A6B0A8]" />
                          Duplicate
                        </DropdownMenuItem>
                        {can_edit && (
                          <DropdownMenuItem
                            onSelect={() => void handleArchiveToggle(item)}
                            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[#D6C29F] focus:bg-[#222B24]"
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
                              <DropdownMenuSeparator className="my-1 bg-white/10" />
                              <DropdownMenuItem
                                onSelect={() => setDeleteTarget(item)}
                                className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[#F4C2C2] focus:bg-[#D97373]/18"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete Draft
                              </DropdownMenuItem>
                            </>
                          )}
                      </DropdownMenuContent>
                    </DropdownMenu>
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
            <div className="w-full max-w-lg rounded-2xl border border-[#F3F0E8]/15 bg-[#181F1A] p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-[#F3F0E8]">
                  New Educational Whiteboard
                </h2>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg p-1 text-[#A6B0A8] hover:bg-white/10 hover:text-[#F3F0E8]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#F3F0E8]">
                    Title
                  </span>
                  <input
                    autoFocus
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Grade 7 Linear Graphing Lab"
                    className="w-full rounded-xl border border-white/12 bg-[#101411] px-3 py-2 text-sm text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs text-[#A6B0A8]">Subject</span>
                    <input
                      type="text"
                      value={newSubject}
                      onChange={(e) => setNewSubject(e.target.value)}
                      placeholder="Mathematics"
                      className="w-full rounded-xl border border-white/12 bg-[#101411] px-3 py-2 text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#A6B0A8]">Grade Band</span>
                    <input
                      type="text"
                      value={newGradeBand}
                      onChange={(e) => setNewGradeBand(e.target.value)}
                      placeholder="Grades 6-8"
                      className="w-full rounded-xl border border-white/12 bg-[#101411] px-3 py-2 text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs text-[#A6B0A8]">Age Density</span>
                  <select
                    value={newDensity}
                    onChange={(e) =>
                      setNewDensity(e.target.value as WhiteboardDensityMode)
                    }
                    className="w-full rounded-xl border border-white/12 bg-[#101411] px-3 py-2 text-xs text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
                  >
                    <option value="early_learners">Early Learners (Pre-K – K)</option>
                    <option value="primary">Primary (Grades 1–5)</option>
                    <option value="middle">Middle School (Grades 6–8)</option>
                    <option value="high_school">High School (Grades 9–12)</option>
                  </select>
                </label>

                <div className="space-y-1.5">
                  <span className="text-xs text-[#A6B0A8]">Canvas Surface</span>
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
                                ? "border-[#8FAF94] bg-[#8FAF94]/15 text-[#F3F0E8]"
                                : "border-white/10 bg-[#101411]/60 text-[#A6B0A8]"
                            }`}
                          >
                            <span
                              style={{ backgroundColor: t.canvasFill }}
                              className="h-5 w-full rounded border border-white/20"
                            />
                            <span>{t.label}</span>
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs text-[#A6B0A8]">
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
                            ? "border-[#8FAF94]/50 bg-[#8FAF94]/18 text-[#F3F0E8]"
                            : "border-white/10 bg-[#101411]/60 text-[#A6B0A8]"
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
                  className="rounded-xl border border-white/12 px-4 py-2 text-xs text-[#A6B0A8] hover:text-[#F3F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleCreate()}
                  className="rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8] disabled:opacity-50"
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
            <div className="w-full max-w-sm rounded-2xl border border-[#D97373]/35 bg-[#181F1A] p-6">
              <h2 className="font-display text-lg font-semibold text-[#F3F0E8]">
                Delete Draft Whiteboard?
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#A6B0A8]">
                Permanently delete{" "}
                <strong className="text-[#F3F0E8]">
                  {deleteTarget.board.title}
                </strong>
                ? This unpublished draft cannot be recovered.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="rounded-xl border border-white/12 px-3.5 py-2 text-xs text-[#A6B0A8] hover:text-[#F3F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="rounded-xl border border-[#D97373]/50 bg-[#D97373]/20 px-3.5 py-2 text-xs font-semibold text-[#F4C2C2] hover:bg-[#D97373]/30 disabled:opacity-50"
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
