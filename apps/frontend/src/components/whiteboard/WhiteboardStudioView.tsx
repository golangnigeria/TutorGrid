import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eraser,
  Hand,
  Highlighter,
  History,
  Maximize2,
  Minus,
  MoreHorizontal,
  MousePointer2,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Settings2,
  Shapes,
  SlidersHorizontal,
  Trash2,
  Type,
  Undo2,
  UploadCloud,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { AuthApiError } from "@/lib/auth";
import {
  archiveWhiteboard,
  duplicateWhiteboard,
  getWhiteboard,
  listWhiteboardVersions,
  publishWhiteboard,
  restoreWhiteboardVersion,
  saveWhiteboardDraft,
  unarchiveWhiteboard,
  type WhiteboardBoard,
  type WhiteboardVersionSummary,
} from "@/lib/whiteboards";
import type { WhiteboardToolId } from "@/whiteboard/core/adapter";
import {
  applyWhiteboardCommand,
  createHistoryState,
  pushHistory,
  redoHistory,
  undoHistory,
  type WhiteboardCommand,
  type WhiteboardHistoryState,
} from "@/whiteboard/core/commands";
import { sortByOrderKey } from "@/whiteboard/core/fractionalIndex";
import {
  cloneObjectsWithOffset,
  createDefaultWhiteboardDocument,
  WHITEBOARD_PAGE_TEMPLATES,
  type WhiteboardDensityMode,
  type WhiteboardDocument,
  type WhiteboardObject,
  type WhiteboardTemplate,
} from "@/whiteboard/core/schema";
import {
  KonvaBoardCanvas,
  type KonvaBoardHandle,
  type KonvaToolSettings,
} from "@/whiteboard/konva/KonvaBoardCanvas";
import { WhiteboardInspector } from "./WhiteboardInspector";

type SaveStatus = "saved" | "dirty" | "saving" | "conflict" | "error";

export function WhiteboardStudioView() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const linkedLessonId = searchParams.get("lessonId");

  const canvasRef = useRef<KonvaBoardHandle | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [board, setBoard] = useState<WhiteboardBoard | null>(null);
  const [canEdit, setCanEdit] = useState(false);

  // Editable metadata synced with draft save
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState("");
  const [gradeBand, setGradeBand] = useState("");
  const [densityMode, setDensityMode] =
    useState<WhiteboardDensityMode>("middle");

  // Canonical whiteboard-core history state
  const [history, setHistory] = useState<WhiteboardHistoryState>(() =>
    createHistoryState(createDefaultWhiteboardDocument()),
  );
  const [activePageId, setActivePageId] = useState<string>("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [clipboard, setClipboard] = useState<WhiteboardObject[]>([]);

  // Tooling & studio UI chrome
  const [tool, setTool] = useState<WhiteboardToolId>("select");
  const [toolSettings, setToolSettings] = useState<KonvaToolSettings>({
    strokeColor: "#F3F0E8",
    fillColor: "rgba(143, 175, 148, 0.16)",
    strokeWidth: 3,
    penSize: 5,
    highlighterSize: 22,
    shapeKind: "rounded_rect",
    lineKind: "arrow",
    styleMode: "clean",
    fontSize: 24,
    fontFamily: "Inter",
  });
  const [zoomPercent, setZoomPercent] = useState(72);
  const [showInspector, setShowInspector] = useState(true);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");

  // Menus, modals & drawers
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [addPageMenuOpen, setAddPageMenuOpen] = useState(false);
  const [renamingPageId, setRenamingPageId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const [publishOpen, setPublishOpen] = useState(false);
  const [changeSummary, setChangeSummary] = useState("");
  const [publishing, setPublishing] = useState(false);

  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<WhiteboardVersionSummary[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [restoringVersionNum, setRestoringVersionNum] = useState<number | null>(
    null,
  );

  const [settingsOpen, setSettingsOpen] = useState(false);

  const doc = history.present;
  const sortedPages = useMemo(() => sortByOrderKey(doc.pages), [doc.pages]);
  const activePage = useMemo(
    () =>
      sortedPages.find((p) => p.id === activePageId) ??
      sortedPages[0] ??
      createDefaultWhiteboardDocument().pages[0],
    [sortedPages, activePageId],
  );

  // Refs for stable autosave access
  const boardRef = useRef<WhiteboardBoard | null>(null);
  boardRef.current = board;
  const latestPayloadRef = useRef({
    title,
    description,
    subject,
    gradeBand,
    densityMode,
    doc,
  });
  latestPayloadRef.current = {
    title,
    description,
    subject,
    gradeBand,
    densityMode,
    doc,
  };
  const savingInFlightRef = useRef(false);

  const loadBoard = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const detail = await getWhiteboard(id);
      setBoard(detail.board);
      setCanEdit(detail.can_edit);
      setTitle(detail.board.title);
      setDescription(detail.board.description);
      setSubject(detail.board.subject);
      setGradeBand(detail.board.grade_band);
      setDensityMode(detail.board.density_mode);
      const validDoc: WhiteboardDocument =
        detail.document && detail.document.pages?.length > 0
          ? detail.document
          : createDefaultWhiteboardDocument();
      setHistory(createHistoryState(validDoc));
      setActivePageId(sortByOrderKey(validDoc.pages)[0]?.id ?? "");
      setSelectedIds([]);
      setSaveStatus("saved");
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load whiteboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const persistDraftNow = useCallback(async () => {
    const currentBoard = boardRef.current;
    if (!currentBoard || !canEdit || savingInFlightRef.current) return;
    const snap = latestPayloadRef.current;
    const safeTitle = snap.title.trim() || "Untitled Whiteboard";
    savingInFlightRef.current = true;
    setSaveStatus("saving");
    try {
      const saved = await saveWhiteboardDraft(currentBoard.id, {
        expected_draft_revision: currentBoard.draft_revision,
        title: safeTitle,
        description: snap.description,
        subject: snap.subject,
        grade_band: snap.gradeBand,
        density_mode: snap.densityMode,
        lesson_id: currentBoard.lesson_id ?? null,
        document: snap.doc,
      });
      setBoard(saved.board);
      setSaveStatus("saved");
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 409) {
        setSaveStatus("conflict");
        toast.error(
          "This whiteboard was updated elsewhere. Reload to get the latest revision.",
        );
      } else {
        setSaveStatus("error");
        toast.error(
          err instanceof Error ? err.message : "Failed to save whiteboard draft.",
        );
      }
    } finally {
      savingInFlightRef.current = false;
    }
  }, [canEdit]);

  // Debounced autosave when dirty
  useEffect(() => {
    if (!canEdit || saveStatus !== "dirty") return;
    const timer = window.setTimeout(() => {
      void persistDraftNow();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [canEdit, saveStatus, persistDraftNow, title, description, subject, gradeBand, densityMode, doc]);

  const handleCommitCommand = useCallback(
    (cmd: WhiteboardCommand) => {
      if (!canEdit) return;
      setHistory((prev) => {
        const nextDoc = applyWhiteboardCommand(prev.present, cmd);
        if (nextDoc === prev.present) return prev;
        // Auto-switch to newly added or duplicated page
        if (
          (cmd.type === "page.add" || cmd.type === "page.duplicate") &&
          nextDoc.pages.length > prev.present.pages.length
        ) {
          const added = nextDoc.pages[nextDoc.pages.length - 1];
          if (added) {
            setActivePageId(added.id);
            setSelectedIds([]);
          }
        }
        return pushHistory(prev, nextDoc);
      });
      setSaveStatus("dirty");
    },
    [canEdit],
  );

  const handleUndo = useCallback(() => {
    if (!canEdit || history.past.length === 0) return;
    setHistory((prev) => undoHistory(prev));
    setSelectedIds([]);
    setSaveStatus("dirty");
  }, [canEdit, history.past.length]);

  const handleRedo = useCallback(() => {
    if (!canEdit || history.future.length === 0) return;
    setHistory((prev) => redoHistory(prev));
    setSelectedIds([]);
    setSaveStatus("dirty");
  }, [canEdit, history.future.length]);

  const handleDuplicateSelected = useCallback(() => {
    if (!canEdit || selectedIds.length === 0) return;
    const sources = activePage.objects.filter((o) =>
      selectedIds.includes(o.id),
    );
    if (sources.length === 0) return;
    const clones = cloneObjectsWithOffset(activePage, sources, 28, 28);
    handleCommitCommand({
      type: "object.upsert_many",
      page_id: activePage.id,
      objects: clones,
    });
    setSelectedIds(clones.map((c) => c.id));
  }, [activePage, canEdit, handleCommitCommand, selectedIds]);

  // Global Studio Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isEditableInput =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable;

      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (canEdit) void persistDraftNow();
        return;
      }

      if (isEditableInput) return;

      if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (
        (mod && e.key.toLowerCase() === "z" && e.shiftKey) ||
        (mod && e.key.toLowerCase() === "y")
      ) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && e.key.toLowerCase() === "c") {
        if (selectedIds.length > 0) {
          const picked = activePage.objects.filter((o) =>
            selectedIds.includes(o.id),
          );
          setClipboard(picked);
          toast.success(`Copied ${picked.length} object${picked.length > 1 ? "s" : ""}`);
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "v") {
        if (canEdit && clipboard.length > 0) {
          e.preventDefault();
          const clones = cloneObjectsWithOffset(activePage, clipboard, 32, 32);
          handleCommitCommand({
            type: "object.upsert_many",
            page_id: activePage.id,
            objects: clones,
          });
          setSelectedIds(clones.map((c) => c.id));
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if (mod && e.key.toLowerCase() === "g") {
        e.preventDefault();
        if (!canEdit || selectedIds.length < 2) return;
        if (e.shiftKey) {
          const first = activePage.objects.find((o) => o.id === selectedIds[0]);
          if (first?.group_id) {
            handleCommitCommand({
              type: "group.ungroup",
              page_id: activePage.id,
              group_id: first.group_id,
            });
          }
        } else {
          handleCommitCommand({
            type: "group.create",
            page_id: activePage.id,
            object_ids: selectedIds,
          });
        }
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        if (canEdit && selectedIds.length > 0) {
          e.preventDefault();
          const deletable = activePage.objects
            .filter((o) => selectedIds.includes(o.id) && !o.locked)
            .map((o) => o.id);
          if (deletable.length > 0) {
            handleCommitCommand({
              type: "object.delete",
              page_id: activePage.id,
              object_ids: deletable,
            });
            setSelectedIds([]);
          }
        }
        return;
      }

      if (e.key === "Escape") {
        setSelectedIds([]);
        setTool("select");
        return;
      }

      if (!mod && !e.altKey) {
        switch (e.key.toLowerCase()) {
          case "v":
            setTool("select");
            break;
          case "h":
            setTool("hand");
            break;
          case "p":
            if (canEdit) setTool("pen");
            break;
          case "m":
            if (canEdit) setTool("highlighter");
            break;
          case "e":
            if (canEdit) setTool("eraser");
            break;
          case "r":
            if (canEdit) setTool("shape");
            break;
          case "l":
            if (canEdit) setTool("line");
            break;
          case "a":
            if (canEdit) setTool("arrow");
            break;
          case "t":
            if (canEdit) setTool("text");
            break;
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activePage,
    canEdit,
    clipboard,
    handleCommitCommand,
    handleDuplicateSelected,
    handleRedo,
    handleUndo,
    persistDraftNow,
    selectedIds,
  ]);

  const handlePublish = async () => {
    if (!board || !canEdit) return;
    setPublishing(true);
    try {
      if (saveStatus === "dirty") {
        await persistDraftNow();
      }
      const currentBoard = boardRef.current ?? board;
      const res = await publishWhiteboard(currentBoard.id, {
        expected_draft_revision: currentBoard.draft_revision,
        change_summary: changeSummary.trim(),
      });
      setBoard(res.board);
      setPublishOpen(false);
      setChangeSummary("");
      toast.success(`Published version v${res.version.version_number}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to publish whiteboard.",
      );
    } finally {
      setPublishing(false);
    }
  };

  const openVersionHistory = async () => {
    if (!board) return;
    setVersionsOpen(true);
    setLoadingVersions(true);
    try {
      const list = await listWhiteboardVersions(board.id);
      setVersions(list);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load versions.",
      );
    } finally {
      setLoadingVersions(false);
    }
  };

  const handleRestoreVersion = async (versionNumber: number) => {
    if (!board || !canEdit) return;
    setRestoringVersionNum(versionNumber);
    try {
      const restored = await restoreWhiteboardVersion(
        board.id,
        versionNumber,
        board.draft_revision,
      );
      setBoard(restored.board);
      setTitle(restored.board.title);
      setDescription(restored.board.description);
      setSubject(restored.board.subject);
      setGradeBand(restored.board.grade_band);
      setDensityMode(restored.board.density_mode);
      setHistory(createHistoryState(restored.document));
      setActivePageId(sortByOrderKey(restored.document.pages)[0]?.id ?? "");
      setSelectedIds([]);
      setSaveStatus("saved");
      setVersionsOpen(false);
      toast.success(`Restored v${versionNumber} into your draft`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to restore version.",
      );
    } finally {
      setRestoringVersionNum(null);
    }
  };

  const handleDuplicateBoard = async () => {
    if (!board) return;
    setMoreMenuOpen(false);
    try {
      const copy = await duplicateWhiteboard(board.id);
      toast.success("Created whiteboard copy");
      navigate(`/boards/${copy.board.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to duplicate whiteboard.",
      );
    }
  };

  const handleToggleArchive = async () => {
    if (!board || !canEdit) return;
    setMoreMenuOpen(false);
    try {
      const updated =
        board.status === "archived"
          ? await unarchiveWhiteboard(board.id)
          : await archiveWhiteboard(board.id);
      setBoard(updated);
      toast.success(
        updated.status === "archived"
          ? "Whiteboard archived"
          : "Whiteboard restored from archive",
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update archive status.",
      );
    }
  };

  const handleExportPng = () => {
    setMoreMenuOpen(false);
    const dataUrl = canvasRef.current?.exportPngDataUrl();
    if (!dataUrl) {
      toast.error("Unable to export canvas snapshot.");
      return;
    }
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `${(title || "whiteboard").replace(/[^a-z0-9-_]+/gi, "_")}_${activePage.name.replace(/[^a-z0-9-_]+/gi, "_")}.png`;
    link.click();
    toast.success("Exported current page as PNG");
  };

  if (loading) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-[#101411] text-[#A6B0A8]">
        <div className="rounded-2xl border border-white/10 bg-[#181F1A]/85 px-6 py-4 text-sm backdrop-blur-md">
          Loading Whiteboard Studio...
        </div>
      </div>
    );
  }

  if (loadError || !board) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center gap-4 bg-[#101411] px-4 text-center">
        <div className="max-w-md rounded-2xl border border-white/10 bg-[#181F1A]/85 p-6 backdrop-blur-md">
          <h1 className="font-display text-xl font-semibold text-[#F3F0E8]">
            Unable to open whiteboard
          </h1>
          <p className="mt-2 text-sm text-[#A6B0A8]">
            {loadError || "Whiteboard not found."}
          </p>
          <button
            type="button"
            onClick={() =>
              navigate(linkedLessonId ? `/lessons/${linkedLessonId}` : "/boards")
            }
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#8FAF94]/40 bg-[#8FAF94]/15 px-4 py-2 text-sm font-medium text-[#F3F0E8] hover:bg-[#8FAF94]/25"
          >
            <ArrowLeft className="h-4 w-4" />
            {linkedLessonId ? "Back to Lesson Studio" : "Back to Whiteboards"}
          </button>
        </div>
      </div>
    );
  }

  const backTarget = linkedLessonId ? `/lessons/${linkedLessonId}` : "/boards";

  const toolItems: Array<{
    id: WhiteboardToolId;
    label: string;
    shortcut: string;
    icon: typeof MousePointer2;
    editOnly?: boolean;
  }> = [
    { id: "select", label: "Select", shortcut: "V", icon: MousePointer2 },
    { id: "hand", label: "Pan", shortcut: "H", icon: Hand },
    { id: "pen", label: "Pen", shortcut: "P", icon: Pencil, editOnly: true },
    {
      id: "highlighter",
      label: "Highlight",
      shortcut: "M",
      icon: Highlighter,
      editOnly: true,
    },
    {
      id: "eraser",
      label: "Eraser",
      shortcut: "E",
      icon: Eraser,
      editOnly: true,
    },
    {
      id: "shape",
      label: "Shape",
      shortcut: "R",
      icon: Shapes,
      editOnly: true,
    },
    { id: "line", label: "Line", shortcut: "L", icon: Minus, editOnly: true },
    {
      id: "arrow",
      label: "Arrow",
      shortcut: "A",
      icon: ArrowRight,
      editOnly: true,
    },
    { id: "text", label: "Text", shortcut: "T", icon: Type, editOnly: true },
  ];

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#101411] text-[#F3F0E8]">
      {/* Pinned Compact Top Studio Micro-Bar */}
      <header className="z-20 flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#181F1A]/90 px-3 py-2 backdrop-blur-md">
        {/* Left: Back, Editable Title, Status, Save */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate(backTarget)}
            title={linkedLessonId ? "Back to Lesson Studio" : "Back to Whiteboards"}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#101411]/70 text-[#A6B0A8] transition-colors hover:border-[#8FAF94]/40 hover:text-[#F3F0E8]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <input
            type="text"
            value={title}
            readOnly={!canEdit}
            onChange={(e) => {
              setTitle(e.target.value);
              setSaveStatus("dirty");
            }}
            aria-label="Whiteboard title"
            className="min-w-[140px] max-w-[260px] truncate rounded-lg border border-transparent bg-transparent px-2 py-1 font-display text-base font-medium text-[#F3F0E8] outline-none transition-colors hover:border-white/10 focus:border-[#8FAF94]/50 focus:bg-[#101411]/70"
          />

          <span
            className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium sm:inline-flex ${
              board.status === "published"
                ? "border-[#8FAF94]/40 bg-[#8FAF94]/15 text-[#8FAF94]"
                : board.status === "archived"
                  ? "border-[#D6C29F]/35 bg-[#D6C29F]/10 text-[#D6C29F]"
                  : "border-white/15 bg-white/5 text-[#A6B0A8]"
            }`}
          >
            {board.latest_published_version_number > 0
              ? `v${board.latest_published_version_number} · ${board.status}`
              : "Draft"}
          </span>

          <span className="hidden text-xs text-[#A6B0A8] md:inline">
            {!canEdit
              ? "Read-only snapshot"
              : saveStatus === "saving"
                ? "Saving..."
                : saveStatus === "dirty"
                  ? "Unsaved changes"
                  : saveStatus === "conflict"
                    ? "Revision conflict"
                    : saveStatus === "error"
                      ? "Save failed"
                      : "Saved"}
          </span>
        </div>

        {/* Center: Undo/Redo & Zoom */}
        <div className="flex items-center gap-1.5">
          {canEdit && (
            <div className="flex items-center rounded-lg border border-white/10 bg-[#101411]/70 p-0.5">
              <button
                type="button"
                title="Undo (Ctrl+Z)"
                disabled={history.past.length === 0}
                onClick={handleUndo}
                className="rounded-md p-1.5 text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8] disabled:opacity-35"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Redo (Ctrl+Shift+Z)"
                disabled={history.future.length === 0}
                onClick={handleRedo}
                className="rounded-md p-1.5 text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8] disabled:opacity-35"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="hidden items-center rounded-lg border border-white/10 bg-[#101411]/70 p-0.5 sm:flex">
            <button
              type="button"
              title="Zoom out"
              onClick={() => canvasRef.current?.zoomBy(0.85)}
              className="rounded-md p-1.5 text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Reset to 100%"
              onClick={() => canvasRef.current?.resetZoom()}
              className="min-w-[46px] rounded-md px-1.5 py-1 text-xs tabular-nums text-[#F3F0E8] hover:bg-white/5"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              title="Zoom in"
              onClick={() => canvasRef.current?.zoomBy(1.18)}
              className="rounded-md p-1.5 text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Fit page to screen"
              onClick={() => canvasRef.current?.fitToPage()}
              className="rounded-md p-1.5 text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Inspector Toggle, Versions, Publish, More Menu */}
        <div className="relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowInspector((v) => !v)}
            title="Toggle properties & layers inspector"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              showInspector
                ? "border-[#8FAF94]/45 bg-[#8FAF94]/15 text-[#F3F0E8]"
                : "border-white/10 bg-[#101411]/70 text-[#A6B0A8] hover:text-[#F3F0E8]"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Inspector</span>
          </button>

          <button
            type="button"
            onClick={() => void openVersionHistory()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#101411]/70 px-2.5 text-xs font-medium text-[#A6B0A8] transition-colors hover:border-white/20 hover:text-[#F3F0E8]"
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Versions</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => setPublishOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#8FAF94]/50 bg-[#8FAF94]/20 px-3 text-xs font-medium text-[#F3F0E8] transition-colors hover:bg-[#8FAF94]/30"
            >
              <UploadCloud className="h-3.5 w-3.5 text-[#8FAF94]" />
              <span>Publish</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMoreMenuOpen((v) => !v)}
            title="More board actions"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#101411]/70 text-[#A6B0A8] hover:text-[#F3F0E8]"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {moreMenuOpen && (
            <div className="absolute right-0 top-10 z-50 w-52 rounded-xl border border-white/15 bg-[#181F1A]/95 p-1.5 shadow-lg backdrop-blur-md">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void persistDraftNow();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#F3F0E8] hover:bg-white/5"
                >
                  <Save className="h-3.5 w-3.5 text-[#8FAF94]" />
                  Save Draft Now
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setSettingsOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#F3F0E8] hover:bg-white/5"
                >
                  <Settings2 className="h-3.5 w-3.5 text-[#A6B0A8]" />
                  Board Details
                </button>
              )}
              <button
                type="button"
                onClick={handleExportPng}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#F3F0E8] hover:bg-white/5"
              >
                <Download className="h-3.5 w-3.5 text-[#A6B0A8]" />
                Export Page PNG
              </button>
              <button
                type="button"
                onClick={() => void handleDuplicateBoard()}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#F3F0E8] hover:bg-white/5"
              >
                <Copy className="h-3.5 w-3.5 text-[#A6B0A8]" />
                Duplicate Board
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => void handleToggleArchive()}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[#D6C29F] hover:bg-white/5"
                >
                  {board.status === "archived" ? (
                    <ArchiveRestore className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                  {board.status === "archived" ? "Restore Board" : "Archive Board"}
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Optimistic Concurrency Conflict Banner */}
      {saveStatus === "conflict" && (
        <div className="flex items-center justify-between gap-3 border-b border-[#D47A6A]/40 bg-[#D47A6A]/15 px-4 py-2 text-xs text-[#F3F0E8]">
          <span>
            This board was modified in another session. Reload to sync the
            latest revision before saving further changes.
          </span>
          <button
            type="button"
            onClick={() => void loadBoard()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D47A6A]/50 bg-[#101411]/80 px-3 py-1 font-medium hover:bg-[#101411]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reload Latest
          </button>
        </div>
      )}

      {/* Main Workspace Area: Floating Left Tool Rail + Konva Canvas + Collapsible Right Inspector */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Floating Left Tool Rail */}
        <div className="pointer-events-auto absolute left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-1 rounded-2xl border border-white/12 bg-[#181F1A]/90 p-1.5 backdrop-blur-md">
          {toolItems
            .filter((item) => canEdit || !item.editOnly)
            .map((item) => {
              const active = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={`${item.label} (${item.shortcut})`}
                  onClick={() => setTool(item.id)}
                  className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                    active
                      ? "border-[#8FAF94]/50 bg-[#8FAF94]/22 text-[#F3F0E8]"
                      : "border-transparent text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8]"
                  }`}
                >
                  <item.icon className="h-4 w-4" />
                </button>
              );
            })}

          {canEdit && (
            <div className="mt-1 flex flex-col items-center gap-1 border-t border-white/10 pt-1.5">
              <span
                title={`Active color ${toolSettings.strokeColor}`}
                style={{ backgroundColor: toolSettings.strokeColor }}
                className="h-5 w-5 rounded-full border border-white/30"
              />
              <button
                type="button"
                title="Toggle Clean / Hand-Sketch style"
                onClick={() =>
                  setToolSettings((prev) => ({
                    ...prev,
                    styleMode: prev.styleMode === "clean" ? "sketch" : "clean",
                  }))
                }
                className={`rounded-md border px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
                  toolSettings.styleMode === "sketch"
                    ? "border-[#D6C29F]/50 bg-[#D6C29F]/20 text-[#D6C29F]"
                    : "border-white/10 text-[#A6B0A8]"
                }`}
              >
                {toolSettings.styleMode === "sketch" ? "Skch" : "Cln"}
              </button>
            </div>
          )}
        </div>

        {/* Center Konva Canvas + Camera-Synced DOM Overlay */}
        <div className="relative min-w-0 flex-1">
          <KonvaBoardCanvas
            ref={canvasRef}
            page={activePage}
            readOnly={!canEdit}
            tool={tool}
            toolSettings={toolSettings}
            selectedIds={selectedIds}
            onSelectIds={setSelectedIds}
            onCommitCommand={handleCommitCommand}
            onViewportChange={(vp) => setZoomPercent(Math.round(vp.zoom * 100))}
            onToolAutoSwitch={(next) => setTool(next)}
          />

          {/* Bottom Floating Page Navigation Strip */}
          <div className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex max-w-[92%] -translate-x-1/2 items-center gap-1.5 rounded-2xl border border-white/12 bg-[#181F1A]/92 px-2.5 py-1.5 backdrop-blur-md">
            <div className="flex max-w-[52vw] items-center gap-1 overflow-x-auto">
              {sortedPages.map((p, idx) => {
                const isActive = p.id === activePage.id;
                const isRenaming = renamingPageId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`group flex shrink-0 items-center gap-1 rounded-xl border px-2 py-1 text-xs transition-colors ${
                      isActive
                        ? "border-[#8FAF94]/50 bg-[#8FAF94]/20 text-[#F3F0E8]"
                        : "border-transparent bg-transparent text-[#A6B0A8] hover:bg-white/5 hover:text-[#F3F0E8]"
                    }`}
                  >
                    {isRenaming ? (
                      <input
                        autoFocus
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => {
                          if (renameDraft.trim()) {
                            handleCommitCommand({
                              type: "page.rename",
                              page_id: p.id,
                              name: renameDraft.trim(),
                            });
                          }
                          setRenamingPageId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === "Escape") {
                            e.currentTarget.blur();
                          }
                        }}
                        className="w-24 rounded bg-[#101411] px-1.5 py-0.5 text-xs text-[#F3F0E8] outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePageId(p.id);
                          setSelectedIds([]);
                        }}
                        onDoubleClick={() => {
                          if (!canEdit) return;
                          setRenamingPageId(p.id);
                          setRenameDraft(p.name);
                        }}
                        className="max-w-[120px] truncate font-medium"
                      >
                        {idx + 1}. {p.name}
                      </button>
                    )}

                    {canEdit && isActive && !isRenaming && (
                      <div className="ml-0.5 flex items-center gap-0.5">
                        {idx > 0 && (
                          <button
                            type="button"
                            title="Move page left"
                            onClick={() =>
                              handleCommitCommand({
                                type: "page.reorder",
                                page_id: p.id,
                                target_index: idx - 1,
                              })
                            }
                            className="rounded p-0.5 text-[#A6B0A8] hover:bg-white/10 hover:text-[#F3F0E8]"
                          >
                            <ChevronLeft className="h-3 w-3" />
                          </button>
                        )}
                        {idx < sortedPages.length - 1 && (
                          <button
                            type="button"
                            title="Move page right"
                            onClick={() =>
                              handleCommitCommand({
                                type: "page.reorder",
                                page_id: p.id,
                                target_index: idx + 1,
                              })
                            }
                            className="rounded p-0.5 text-[#A6B0A8] hover:bg-white/10 hover:text-[#F3F0E8]"
                          >
                            <ChevronRight className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Duplicate page"
                          onClick={() =>
                            handleCommitCommand({
                              type: "page.duplicate",
                              page_id: p.id,
                            })
                          }
                          className="rounded p-0.5 text-[#A6B0A8] hover:bg-white/10 hover:text-[#F3F0E8]"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        {sortedPages.length > 1 && (
                          <button
                            type="button"
                            title="Delete page"
                            onClick={() => {
                              const fallback = sortedPages.find(
                                (other) => other.id !== p.id,
                              );
                              handleCommitCommand({
                                type: "page.delete",
                                page_id: p.id,
                              });
                              if (fallback) setActivePageId(fallback.id);
                              setSelectedIds([]);
                            }}
                            className="rounded p-0.5 text-[#D47A6A] hover:bg-[#D47A6A]/15"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {canEdit && (
              <div className="relative border-l border-white/10 pl-1.5">
                <button
                  type="button"
                  onClick={() => setAddPageMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#8FAF94]/35 bg-[#8FAF94]/15 px-2.5 py-1 text-xs font-medium text-[#F3F0E8] hover:bg-[#8FAF94]/25"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Page
                </button>

                {addPageMenuOpen && (
                  <div className="absolute bottom-11 right-0 z-40 w-56 rounded-xl border border-white/15 bg-[#181F1A]/95 p-1.5 shadow-lg backdrop-blur-md">
                    <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#A6B0A8]">
                      Add Page From Template
                    </div>
                    {WHITEBOARD_PAGE_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          handleCommitCommand({
                            type: "page.add",
                            name: `${tpl.label.split(" ")[0]} ${sortedPages.length + 1}`,
                            theme: activePage.background.theme,
                            template: tpl.id as WhiteboardTemplate,
                          });
                          setAddPageMenuOpen(false);
                        }}
                        className="flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left hover:bg-white/5"
                      >
                        <span className="text-xs font-medium text-[#F3F0E8]">
                          {tpl.label}
                        </span>
                        <span className="text-[11px] text-[#A6B0A8]">
                          {tpl.description}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Collapsible Inspector */}
        {showInspector && (
          <WhiteboardInspector
            page={activePage}
            readOnly={!canEdit}
            selectedIds={selectedIds}
            toolSettings={toolSettings}
            onChangeToolSettings={(patch) =>
              setToolSettings((prev) => ({ ...prev, ...patch }))
            }
            onSelectIds={setSelectedIds}
            onCommitCommand={handleCommitCommand}
            onDuplicateSelected={handleDuplicateSelected}
          />
        )}
      </div>

      {/* Publish Version Modal */}
      {publishOpen && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#181F1A] p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-[#F3F0E8]">
                  Publish Immutable Version
                </h2>
                <button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  className="rounded-lg p-1 text-[#A6B0A8] hover:bg-white/10 hover:text-[#F3F0E8]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#A6B0A8]">
                Publishing freezes your current {sortedPages.length}-page
                prepared board into version v
                {board.latest_published_version_number + 1}. Live classroom
                sessions pin immutable snapshots so class annotations never
                overwrite your prepared board.
              </p>
              <label className="mt-4 block space-y-1.5">
                <span className="text-xs font-medium text-[#F3F0E8]">
                  Version Summary (optional)
                </span>
                <textarea
                  rows={3}
                  value={changeSummary}
                  onChange={(e) => setChangeSummary(e.target.value)}
                  placeholder="e.g. Added coordinate graph page and guided practice shapes"
                  className="w-full rounded-xl border border-white/12 bg-[#101411] px-3 py-2 text-sm text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
                />
              </label>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  className="rounded-xl border border-white/12 px-4 py-2 text-xs font-medium text-[#A6B0A8] hover:text-[#F3F0E8]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => void handlePublish()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#8FAF94]/50 bg-[#8FAF94]/20 px-4 py-2 text-xs font-medium text-[#F3F0E8] hover:bg-[#8FAF94]/30 disabled:opacity-50"
                >
                  <UploadCloud className="h-3.5 w-3.5 text-[#8FAF94]" />
                  {publishing
                    ? "Publishing..."
                    : `Publish v${board.latest_published_version_number + 1}`}
                </button>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}

      {/* Version History Drawer */}
      {versionsOpen && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
            <div className="flex h-full w-full max-w-md flex-col border-l border-white/15 bg-[#181F1A] p-5">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#F3F0E8]">
                    Version History
                  </h2>
                  <p className="text-xs text-[#A6B0A8]">
                    Immutable published snapshots of this whiteboard
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVersionsOpen(false)}
                  className="rounded-lg p-1.5 text-[#A6B0A8] hover:bg-white/10 hover:text-[#F3F0E8]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto">
                {loadingVersions ? (
                  <p className="text-center text-xs text-[#A6B0A8] py-8">
                    Loading versions...
                  </p>
                ) : versions.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#101411]/60 p-5 text-center text-xs text-[#A6B0A8]">
                    No published versions yet. Publish your board to create an
                    immutable v1 snapshot.
                  </div>
                ) : (
                  versions.map((ver) => (
                    <div
                      key={ver.id}
                      className="rounded-xl border border-white/10 bg-[#101411]/65 p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/15 px-2.5 py-0.5 text-xs font-semibold text-[#8FAF94]">
                          v{ver.version_number}
                        </span>
                        <span className="text-[11px] text-[#A6B0A8]">
                          {new Date(ver.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-[#F3F0E8]">
                        {ver.change_summary || "No change notes recorded."}
                      </p>
                      {canEdit && (
                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            disabled={restoringVersionNum === ver.version_number}
                            onClick={() =>
                              void handleRestoreVersion(ver.version_number)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#181F1A] px-2.5 py-1.5 text-xs font-medium text-[#F3F0E8] hover:border-[#8FAF94]/50 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3 w-3 text-[#D6C29F]" />
                            {restoringVersionNum === ver.version_number
                              ? "Restoring..."
                              : "Restore to Draft"}
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}

      {/* Board Details / Settings Modal */}
      {settingsOpen && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#181F1A] p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-[#F3F0E8]">
                  Whiteboard Details
                </h2>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="rounded-lg p-1 text-[#A6B0A8] hover:bg-white/10 hover:text-[#F3F0E8]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[#A6B0A8]">Description</span>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => {
                      setDescription(e.target.value);
                      setSaveStatus("dirty");
                    }}
                    className="w-full rounded-xl border border-white/12 bg-[#101411] px-3 py-2 text-sm text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs text-[#A6B0A8]">Subject</span>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        setSaveStatus("dirty");
                      }}
                      placeholder="Mathematics"
                      className="w-full rounded-xl border border-white/12 bg-[#101411] px-3 py-2 text-sm text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#A6B0A8]">Grade Band</span>
                    <input
                      type="text"
                      value={gradeBand}
                      onChange={(e) => {
                        setGradeBand(e.target.value);
                        setSaveStatus("dirty");
                      }}
                      placeholder="Grades 6-8"
                      className="w-full rounded-xl border border-white/12 bg-[#101411] px-3 py-2 text-sm text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-xs text-[#A6B0A8]">Age Density</span>
                  <select
                    value={densityMode}
                    onChange={(e) => {
                      setDensityMode(e.target.value as WhiteboardDensityMode);
                      setSaveStatus("dirty");
                    }}
                    className="w-full rounded-xl border border-white/12 bg-[#101411] px-3 py-2 text-sm text-[#F3F0E8] outline-none focus:border-[#8FAF94]"
                  >
                    <option value="early_learners">Early Learners (Pre-K – K)</option>
                    <option value="primary">Primary (Grades 1–5)</option>
                    <option value="middle">Middle School (Grades 6–8)</option>
                    <option value="high_school">High School (Grades 9–12)</option>
                  </select>
                </label>
              </div>
              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    void persistDraftNow();
                  }}
                  className="rounded-xl border border-[#8FAF94]/50 bg-[#8FAF94]/20 px-4 py-2 text-xs font-medium text-[#F3F0E8] hover:bg-[#8FAF94]/30"
                >
                  Save Details
                </button>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </div>
  );
}
