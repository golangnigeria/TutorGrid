import { useEffect, useState } from "react";
import { Layers, PenTool, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  createWhiteboard,
  listWhiteboards,
  type WhiteboardBoard,
  type WhiteboardListItem,
} from "@/lib/whiteboards";
import {
  WHITEBOARD_PAGE_TEMPLATES,
  WHITEBOARD_SURFACE_THEMES,
  type WhiteboardTemplate,
  type WhiteboardTheme,
} from "@/whiteboard/core/schema";

interface WhiteboardPickerModalProps {
  open: boolean;
  lessonId: string;
  lessonTitle: string;
  lessonSubject: string;
  lessonGradeBand: string;
  onClose: () => void;
  onSelect: (board: WhiteboardBoard) => void;
}

export function WhiteboardPickerModal({
  open,
  lessonId,
  lessonTitle,
  lessonSubject,
  lessonGradeBand,
  onClose,
  onSelect,
}: WhiteboardPickerModalProps) {
  const [tab, setTab] = useState<"existing" | "create">("existing");
  const [boards, setBoards] = useState<WhiteboardListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  const [newTitle, setNewTitle] = useState("");
  const [newTheme, setNewTheme] = useState<WhiteboardTheme>("dark_slate");
  const [newTemplate, setNewTemplate] =
    useState<WhiteboardTemplate>("math_grid");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNewTitle(lessonTitle ? `${lessonTitle} Board` : "Lesson Whiteboard");
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const list = await listWhiteboards({ limit: 50 });
        if (!cancelled) {
          setBoards(list);
          if (list.length === 0) setTab("create");
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(
            err instanceof Error ? err.message : "Unable to load whiteboards.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, lessonTitle]);

  if (!open) return null;

  const filtered = boards.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.board.title.toLowerCase().includes(q) ||
      item.board.subject.toLowerCase().includes(q)
    );
  });

  const handleCreateAndLink = async () => {
    const trimmed = newTitle.trim();
    if (!trimmed) {
      toast.error("Please enter a whiteboard title.");
      return;
    }
    setCreating(true);
    try {
      const detail = await createWhiteboard({
        title: trimmed,
        subject: lessonSubject,
        grade_band: lessonGradeBand,
        lesson_id: lessonId,
        theme: newTheme,
        template: newTemplate,
      });
      toast.success("Created and linked whiteboard");
      onSelect(detail.board);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create whiteboard.",
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <OverlayPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
        <div className="flex max-h-[82vh] w-full max-w-lg flex-col rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-foreground">
                Insert Educational Whiteboard
              </h2>
              <p className="text-xs text-muted-foreground">
                Link an existing workspace board or spin up a fresh multi-page canvas
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-background p-1">
            <button
              type="button"
              onClick={() => setTab("existing")}
              className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                tab === "existing"
                  ? "bg-primary/20 text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Existing Boards ({boards.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("create")}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                tab === "create"
                  ? "bg-primary/20 text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              Create New Board
            </button>
          </div>

          {tab === "existing" ? (
            <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search workspace whiteboards..."
                  className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-3 text-xs text-foreground outline-none focus:border-primary"
                />
              </div>

              <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
                {loading ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    Loading workspace whiteboards...
                  </p>
                ) : filtered.length === 0 ? (
                  <div className="rounded-xl border border-border bg-background p-6 text-center text-xs text-muted-foreground">
                    No matching boards found. Switch to Create New Board to start fresh.
                  </div>
                ) : (
                  filtered.map(({ board }) => (
                    <button
                      key={board.id}
                      type="button"
                      onClick={() => onSelect(board)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5 text-left transition-colors hover:border-primary/45 hover:bg-secondary"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PenTool className="h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {board.title}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                            <Layers className="h-3 w-3 text-ochre" />
                            <span>
                              {board.page_count} {board.page_count === 1 ? "page" : "pages"}
                            </span>
                            {board.subject && (
                              <>
                                <span>·</span>
                                <span>{board.subject}</span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full border border-primary/35 bg-primary/12 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                        Attach
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-3.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-foreground">
                  Board Title
                </span>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-foreground">
                  Canvas Surface
                </span>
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
                <span className="text-xs font-medium text-foreground">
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
                      <p className="font-medium">{tpl.label}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-border px-4 py-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleCreateAndLink()}
                  className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {creating ? "Creating..." : "Create & Attach Board"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </OverlayPortal>
  );
}
