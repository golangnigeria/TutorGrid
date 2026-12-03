import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Diamond,
  Download,
  Eraser,
  Gamepad2,
  GraduationCap,
  Hand,
  Highlighter,
  History,
  Loader2,
  Magnet,
  Maximize2,
  MessageSquare,
  Minus,
  MoreHorizontal,
  MousePointer2,
  Pencil,
  PhoneOff,
  Plus,
  Radio,
  RectangleHorizontal,
  Redo2,
  RotateCcw,
  Save,
  Settings2,
  Shapes,
  SlidersHorizontal,
  Square,
  Star,
  Trash2,
  Triangle,
  Type,
  Undo2,
  UploadCloud,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { ResourcePickerModal } from "@/components/studio/ResourcePickerModal";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import type { Activity, ActivityType } from "@/lib/activities";
import { AuthApiError, type MeResponse } from "@/lib/auth";
import {
  endCollabSession,
  getCollabSession,
  launchBoardSession,
  listBoardSessions,
  updateSessionMode,
  type CollaborationMode,
  type CollabSessionDetail,
  type WhiteboardSession,
  type WhiteboardWorkspace,
} from "@/lib/collab";
import {
  CollabClient,
  canUserDrawInSessionMode,
  type CollabConnectionState,
  type RemoteCursorFrame,
  type RemoteInkPreviewFrame,
  type RemoteTextFocusFrame,
} from "@/collab/CollabClient";
import {
  getLesson,
  getLessonVersion,
  type LessonBlock,
  type LessonVersionDetail,
  type ResourceRefInfo,
} from "@/lib/lessons";
import type { ResourceItem } from "@/lib/resources";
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
  isLightCanvasTheme,
  WHITEBOARD_COLOR_SWATCHES,
  WHITEBOARD_PAGE_TEMPLATES,
  WHITEBOARD_SURFACE_THEMES,
  type ActivityObjectPayload,
  type LineArrowKind,
  type LineRouting,
  type ShapeKind,
  type WhiteboardDensityMode,
  type WhiteboardDocument,
  type WhiteboardObject,
  type WhiteboardTemplate,
} from "@/whiteboard/core/schema";
import {
  createActivityObject,
  createResourceObject,
} from "@/whiteboard/education/factories";
import {
  buildPagesFromPublishedLesson,
  convertLessonBlockToWhiteboardObjects,
} from "@/whiteboard/education/lessonImporter";
import {
  KonvaBoardCanvas,
  type EraserMode,
  type KonvaBoardHandle,
  type KonvaToolSettings,
  type StrokeDashPreset,
} from "@/whiteboard/konva/KonvaBoardCanvas";
import { ActivityConfiguratorModal } from "./ActivityConfiguratorModal";
import { ActivityRunMonitorModal } from "./ActivityRunMonitorModal";
import { BoardLiveKitStrip } from "./BoardLiveKitStrip";
import { EducationalPalettePopover } from "./EducationalPalettePopover";
import { FloatingContextBar } from "./FloatingContextBar";
import { ImportLessonModal } from "./ImportLessonModal";
import { LessonCompanionDrawer } from "./LessonCompanionDrawer";
import { WhiteboardInspector } from "./WhiteboardInspector";

type SaveStatus = "saved" | "dirty" | "saving" | "conflict" | "error";
type FlyoutToolId = "pen" | "highlighter" | "eraser" | "shape" | "line" | "arrow";

interface QuickPenPreset {
  id: string;
  label: string;
  color: string;
  size: number;
}

const DEFAULT_QUICK_PENS: QuickPenPreset[] = [
  { id: "p1", label: "Fine Chalk", color: "#F3F0E8", size: 4 },
  { id: "p2", label: "Sage Marker", color: "#8FAF94", size: 6 },
  { id: "p3", label: "Accent Red", color: "#D47A6A", size: 8 },
];

const SHAPE_FLYOUT_OPTIONS: Array<{
  id: ShapeKind;
  label: string;
  icon: typeof Square;
}> = [
  { id: "rectangle", label: "Rect", icon: Square },
  { id: "rounded_rect", label: "Card", icon: RectangleHorizontal },
  { id: "ellipse", label: "Oval", icon: Circle },
  { id: "triangle", label: "Triangle", icon: Triangle },
  { id: "diamond", label: "Diamond", icon: Diamond },
  { id: "star", label: "Star", icon: Star },
  { id: "speech_bubble", label: "Bubble", icon: MessageSquare },
];

interface WhiteboardStudioViewProps {
  me: MeResponse;
}

const COLLAB_MODE_LABELS: Record<CollaborationMode, string> = {
  teacher_only: "Teacher Only",
  learner_view_only: "View Only",
  learner_annotate: "Learner Annotate",
  selected_objects: "Selected Objects",
  individual_workspaces: "Individual",
  group_workspaces: "Group",
};

export function WhiteboardStudioView({ me }: WhiteboardStudioViewProps) {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const linkedLessonId = searchParams.get("lessonId");

  const activeMembership =
    me.memberships.find((m) => m.tenant_id === me.active_tenant_id) ?? null;
  const isTeacherOrAdmin =
    activeMembership?.role === "teacher" ||
    activeMembership?.role === "org_admin" ||
    activeMembership?.role === "platform_admin";
  const currentUserId = me.user.id;
  const currentUserName = me.user.display_name || me.user.email || "Participant";

  const canvasRef = useRef<KonvaBoardHandle | null>(null);
  const collabClientRef = useRef<CollabClient | null>(null);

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

  // Pinned Published Lesson state (Lesson Import + Companion Drawer)
  const [pinnedLessonId, setPinnedLessonId] = useState<string | null>(null);
  const [pinnedLessonVersionId, setPinnedLessonVersionId] = useState<
    string | null
  >(null);
  const [pinnedLessonVersionNum, setPinnedLessonVersionNum] = useState<
    number | null
  >(null);
  const [latestLessonVersionNum, setLatestLessonVersionNum] = useState<
    number | null
  >(null);
  const [companionDetail, setCompanionDetail] =
    useState<LessonVersionDetail | null>(null);
  const [loadingCompanion, setLoadingCompanion] = useState(false);
  const [companionOpen, setCompanionOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [resourceAvailability, setResourceAvailability] = useState<
    Record<string, ResourceRefInfo>
  >({});
  const [resourcePickerOpen, setResourcePickerOpen] = useState(false);
  const [activityConfigState, setActivityConfigState] = useState<{
    open: boolean;
    activityId?: string | null;
    initialType: ActivityType;
    initialTab?: "configure" | "preview" | "library";
    targetObject?: WhiteboardObject<ActivityObjectPayload> | null;
  }>({ open: false, initialType: "quick_quiz", initialTab: "library" });
  const [activityMonitorObject, setActivityMonitorObject] =
    useState<WhiteboardObject<ActivityObjectPayload> | null>(null);

  // Direct in-place Live Session + Centrifugo + LiveKit state
  const [liveSession, setLiveSession] = useState<WhiteboardSession | null>(null);
  const [liveWorkspaces, setLiveWorkspaces] = useState<WhiteboardWorkspace[]>([]);
  const [activeLiveWorkspaceId, setActiveLiveWorkspaceId] = useState<string | null>(null);
  const [liveDoc, setLiveDoc] = useState<WhiteboardDocument | null>(null);
  const [collabConnState, setCollabConnState] =
    useState<CollabConnectionState>("disconnected");
  const [launchingLive, setLaunchingLive] = useState(false);
  const [endLiveConfirmOpen, setEndLiveConfirmOpen] = useState(false);
  const [endingLive, setEndingLive] = useState(false);
  const [remoteCursors, setRemoteCursors] = useState<RemoteCursorFrame[]>([]);
  const [remoteInkPreviews, setRemoteInkPreviews] = useState<RemoteInkPreviewFrame[]>([]);
  const [remoteTextFocuses, setRemoteTextFocuses] = useState<RemoteTextFocusFrame[]>([]);

  // Canonical whiteboard-core history state
  const [history, setHistory] = useState<WhiteboardHistoryState>(() =>
    createHistoryState(createDefaultWhiteboardDocument()),
  );
  const [activePageId, setActivePageId] = useState<string>("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [clipboard, setClipboard] = useState<WhiteboardObject[]>([]);

  // Tooling & studio UI chrome (Right Inspector collapsed by default for infinite canvas space)
  const [tool, setTool] = useState<WhiteboardToolId>("select");
  const [activeFlyout, setActiveFlyout] = useState<FlyoutToolId | null>(null);
  const [quickPens, setQuickPens] =
    useState<QuickPenPreset[]>(DEFAULT_QUICK_PENS);
  const [activeQuickPenId, setActiveQuickPenId] = useState<string>("p1");
  const [snapToGrid, setSnapToGrid] = useState(false);

  const [toolSettings, setToolSettings] = useState<KonvaToolSettings>({
    strokeColor: "#F3F0E8",
    fillColor: "rgba(143, 175, 148, 0.16)",
    strokeWidth: 3,
    strokeDash: "solid",
    penSize: 4,
    highlighterSize: 22,
    shapeKind: "rounded_rect",
    lineKind: "arrow",
    lineRouting: "curved",
    styleMode: "clean",
    fontSize: 22,
    fontFamily: "Inter",
    fontWeight: "normal",
    fontStyle: "normal",
    textDecoration: "none",
    textAlign: "left",
    eraserMode: "ink_only",
  });
  const [zoomPercent, setZoomPercent] = useState(85);
  const [showInspector, setShowInspector] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");

  // Menus, modals & drawers
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [eduPaletteOpen, setEduPaletteOpen] = useState(false);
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

  const isLive = Boolean(liveSession && liveSession.status !== "ended");
  const activeLiveWorkspace = useMemo(
    () =>
      liveWorkspaces.find((w) => w.id === activeLiveWorkspaceId) ??
      liveWorkspaces[0] ??
      null,
    [activeLiveWorkspaceId, liveWorkspaces],
  );
  const effectiveCanEdit = isLive && liveSession
    ? canUserDrawInSessionMode({
        isTeacherOrAdmin,
        mode: liveSession.collaboration_mode,
        workspaceKind: activeLiveWorkspace?.workspace_kind ?? "main",
        workspaceLocked: activeLiveWorkspace?.locked ?? false,
        sessionEnded: liveSession.status === "ended",
      })
    : canEdit;

  const doc = isLive && liveDoc ? liveDoc : history.present;
  const sortedPages = useMemo(() => sortByOrderKey(doc.pages), [doc.pages]);
  const activePage = useMemo(
    () =>
      sortedPages.find((p) => p.id === activePageId) ??
      sortedPages[0] ??
      createDefaultWhiteboardDocument().pages[0],
    [sortedPages, activePageId],
  );

  // Auto-sync monochrome default pen/text ink whenever the active canvas surface
  // switches between Warm Paper (light) and Dark Slate / Chalkboard (dark).
  const activeCanvasTheme = activePage?.background.theme;
  useEffect(() => {
    if (!activeCanvasTheme) return;
    const isLight = isLightCanvasTheme(activeCanvasTheme);
    const nextInk = WHITEBOARD_SURFACE_THEMES[activeCanvasTheme].defaultInk;
    setQuickPens((prev) =>
      prev.map((pen, idx) =>
        idx === 0
          ? { ...pen, label: isLight ? "Fine Ink" : "Fine Chalk", color: nextInk }
          : pen,
      ),
    );
    setToolSettings((prev) => {
      const lower = prev.strokeColor.trim().toLowerCase();
      const isLightInk = lower === "#f3f0e8" || lower === "#f7f4ea" || lower === "#ffffff";
      const isDarkInk = lower === "#17201b" || lower === "#101913" || lower === "#101411";
      if ((isLight && isLightInk) || (!isLight && isDarkInk)) {
        return { ...prev, strokeColor: nextInk };
      }
      return prev;
    });
  }, [activeCanvasTheme]);
  const selectedObjects = useMemo(
    () => activePage.objects.filter((o) => selectedIds.includes(o.id)),
    [activePage.objects, selectedIds],
  );
  const hasAnyObjects = useMemo(
    () => doc.pages.some((p) => p.objects.length > 0),
    [doc.pages],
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
    pinnedLessonId,
    pinnedLessonVersionId,
    pinnedLessonVersionNum,
    doc,
  });
  latestPayloadRef.current = {
    title,
    description,
    subject,
    gradeBand,
    densityMode,
    pinnedLessonId,
    pinnedLessonVersionId,
    pinnedLessonVersionNum,
    doc,
  };
  const savingInFlightRef = useRef(false);

  const hydratePinnedLesson = useCallback(
    async (lessonId: string, versionNumber: number) => {
      setLoadingCompanion(true);
      try {
        const [verDetail, lessonDoc] = await Promise.all([
          getLessonVersion(lessonId, versionNumber),
          getLesson(lessonId).catch(() => null),
        ]);
        setCompanionDetail(verDetail);
        if (lessonDoc) {
          setLatestLessonVersionNum(
            lessonDoc.lesson.latest_published_version_number,
          );
        } else {
          setLatestLessonVersionNum(versionNumber);
        }
      } catch {
        setCompanionDetail(null);
      } finally {
        setLoadingCompanion(false);
      }
    },
    [],
  );

  const detachLiveClient = useCallback(() => {
    if (collabClientRef.current) {
      collabClientRef.current.disconnect();
      collabClientRef.current = null;
    }
    setLiveSession(null);
    setLiveWorkspaces([]);
    setActiveLiveWorkspaceId(null);
    setLiveDoc(null);
    setCollabConnState("disconnected");
    setRemoteCursors([]);
    setRemoteInkPreviews([]);
    setRemoteTextFocuses([]);
  }, []);

  const loadBoardRef = useRef<() => Promise<void>>(async () => {});

  const attachLiveSession = useCallback(
    (detail: CollabSessionDetail) => {
      if (collabClientRef.current) {
        collabClientRef.current.disconnect();
        collabClientRef.current = null;
      }

      const preferredWS =
        (!isTeacherOrAdmin &&
          detail.session.collaboration_mode === "individual_workspaces" &&
          detail.workspaces.find(
            (w) => w.workspace_kind === "individual" && w.owner_user_id === currentUserId,
          )) ||
        detail.workspaces.find((w) => w.id === detail.session.main_workspace_id) ||
        detail.workspaces[0] ||
        null;

      setLiveSession(detail.session);
      setLiveWorkspaces(detail.workspaces);
      setActiveLiveWorkspaceId(preferredWS?.id ?? null);
      if (preferredWS?.document && preferredWS.document.pages?.length > 0) {
        setLiveDoc(preferredWS.document);
        if (detail.session.active_page_id) {
          setActivePageId(detail.session.active_page_id);
        } else {
          setActivePageId(sortByOrderKey(preferredWS.document.pages)[0]?.id ?? "");
        }
      }
      if (detail.resource_availability) {
        setResourceAvailability((prev) => ({
          ...prev,
          ...detail.resource_availability,
        }));
      }

      if (!preferredWS) return;

      const client = new CollabClient(detail.session.id, {
        onConnectionState: (st) => setCollabConnState(st),
        onSessionUpdated: (updatedSess) => {
          if (updatedSess.status === "ended") {
            detachLiveClient();
            toast.info("Live session ended and board synced");
            void loadBoardRef.current();
            return;
          }
          setLiveSession(updatedSess);
          if (updatedSess.follow_teacher && updatedSess.active_page_id && !isTeacherOrAdmin) {
            setActivePageId(updatedSess.active_page_id);
          }
        },
        onWorkspaceCreated: (ws) => {
          setLiveWorkspaces((prev) =>
            prev.some((item) => item.id === ws.id) ? prev : [...prev, ws],
          );
        },
        onWorkspaceLocked: (wsId, locked) => {
          setLiveWorkspaces((prev) =>
            prev.map((item) => (item.id === wsId ? { ...item, locked } : item)),
          );
        },
        onDocumentSync: (syncedDoc) => {
          setLiveDoc(syncedDoc);
        },
        onRemoteEphemeral: (frame) => {
          if (frame.userId === currentUserId) return;
          const now = Date.now();
          if (frame.kind === "cursor") {
            setRemoteCursors((prev) => [
              ...prev.filter((c) => c.userId !== frame.userId),
              {
                userId: frame.userId,
                pageId: frame.pageId,
                x: Number(frame.payload.x ?? 0),
                y: Number(frame.payload.y ?? 0),
                label: String(frame.payload.label ?? "Participant"),
                color: String(frame.payload.color ?? "#8FAF94"),
                updatedAt: now,
              },
            ]);
          } else if (frame.kind === "ink_preview") {
            const pts = Array.isArray(frame.payload.points)
              ? (frame.payload.points as number[][])
              : [];
            setRemoteInkPreviews((prev) =>
              pts.length === 0
                ? prev.filter((p) => p.userId !== frame.userId)
                : [
                    ...prev.filter((p) => p.userId !== frame.userId),
                    {
                      userId: frame.userId,
                      pageId: frame.pageId,
                      points: pts,
                      color: String(frame.payload.color ?? "#D6C29F"),
                      size: Number(frame.payload.size ?? 4),
                      tool: frame.payload.tool === "highlighter" ? "highlighter" : "pen",
                      updatedAt: now,
                    },
                  ],
            );
          } else if (frame.kind === "text_focus") {
            const objId = frame.payload.object_id ? String(frame.payload.object_id) : null;
            setRemoteTextFocuses((prev) =>
              !objId
                ? prev.filter((t) => t.userId !== frame.userId)
                : [
                    ...prev.filter((t) => t.userId !== frame.userId),
                    {
                      userId: frame.userId,
                      pageId: frame.pageId,
                      objectId: objId,
                      label: String(frame.payload.label ?? "Editing"),
                      updatedAt: now,
                    },
                  ],
            );
          }
        },
        onPermissionRollback: (message) => {
          toast.error(message);
        },
      });

      collabClientRef.current = client;
      void client.connect(preferredWS.id, preferredWS.document, preferredWS.current_seq);
    },
    [currentUserId, detachLiveClient, isTeacherOrAdmin],
  );

  // Clean up ephemeral remote cursors/ink previews and disconnect CollabClient on unmount
  useEffect(() => {
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - 4500;
      setRemoteCursors((prev) =>
        prev.some((c) => c.updatedAt < cutoff)
          ? prev.filter((c) => c.updatedAt >= cutoff)
          : prev,
      );
      setRemoteInkPreviews((prev) =>
        prev.some((p) => p.updatedAt < cutoff)
          ? prev.filter((p) => p.updatedAt >= cutoff)
          : prev,
      );
    }, 1500);
    return () => {
      window.clearInterval(timer);
      if (collabClientRef.current) {
        collabClientRef.current.disconnect();
        collabClientRef.current = null;
      }
    };
  }, []);

  const loadBoard = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const detail = await getWhiteboard(id);
      setBoard(detail.board);
      setCanEdit(detail.can_edit);
      setResourceAvailability(detail.resource_availability ?? {});
      setTitle(detail.board.title);
      setDescription(detail.board.description);
      setSubject(detail.board.subject);
      setGradeBand(detail.board.grade_band);
      setDensityMode(detail.board.density_mode);

      const lid = detail.board.lesson_id ?? null;
      const vid = detail.board.source_lesson_version_id ?? null;
      const vnum = detail.board.source_lesson_version_number ?? null;
      setPinnedLessonId(lid);
      setPinnedLessonVersionId(vid);
      setPinnedLessonVersionNum(vnum);

      if (lid && vnum && vnum > 0) {
        void hydratePinnedLesson(lid, vnum);
      } else {
        setCompanionDetail(null);
        setLatestLessonVersionNum(null);
      }

      const validDoc: WhiteboardDocument =
        detail.document && detail.document.pages?.length > 0
          ? detail.document
          : createDefaultWhiteboardDocument();
      setHistory(createHistoryState(validDoc));
      setActivePageId(sortByOrderKey(validDoc.pages)[0]?.id ?? "");
      setSelectedIds([]);
      setSaveStatus("saved");

      // Auto-attach if an active live session is already running on this board
      try {
        const { sessions } = await listBoardSessions(id);
        const activeSess = sessions.find((s) => s.status === "active");
        if (activeSess) {
          const liveDetail = await getCollabSession(activeSess.id);
          attachLiveSession(liveDetail);
        } else {
          detachLiveClient();
        }
      } catch {
        // Non-fatal: board stays usable offline if session lookup fails
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load whiteboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [attachLiveSession, detachLiveClient, hydratePinnedLesson, id]);

  loadBoardRef.current = loadBoard;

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
        lesson_id: snap.pinnedLessonId ?? currentBoard.lesson_id ?? null,
        source_lesson_version_id:
          snap.pinnedLessonVersionId ??
          currentBoard.source_lesson_version_id ??
          null,
        source_lesson_version_number:
          snap.pinnedLessonVersionNum ??
          currentBoard.source_lesson_version_number ??
          null,
        document: snap.doc,
      });
      setBoard(saved.board);
      if (saved.resource_availability) {
        setResourceAvailability(saved.resource_availability);
      }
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

  // Debounced autosave when dirty (paused while live session owns the board state)
  useEffect(() => {
    if (!canEdit || isLive || saveStatus !== "dirty") return;
    const timer = window.setTimeout(() => {
      void persistDraftNow();
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [
    canEdit,
    isLive,
    saveStatus,
    persistDraftNow,
    title,
    description,
    subject,
    gradeBand,
    densityMode,
    pinnedLessonId,
    pinnedLessonVersionId,
    pinnedLessonVersionNum,
    doc,
  ]);

  const handleGoLive = useCallback(async () => {
    if (!board || !isTeacherOrAdmin || launchingLive) return;
    setLaunchingLive(true);
    try {
      if (canEdit && saveStatus === "dirty") {
        await persistDraftNow();
      }
      const created = await launchBoardSession(board.id, {
        collaboration_mode: "teacher_only",
      });
      attachLiveSession(created);
      toast.success("You are live. Audio and video connected.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to start live session.",
      );
    } finally {
      setLaunchingLive(false);
    }
  }, [attachLiveSession, board, canEdit, isTeacherOrAdmin, launchingLive, persistDraftNow, saveStatus]);

  const handleEndLiveConfirmed = useCallback(async () => {
    if (!liveSession || !isTeacherOrAdmin || endingLive) return;
    setEndingLive(true);
    try {
      await endCollabSession(liveSession.id);
      setEndLiveConfirmOpen(false);
      detachLiveClient();
      toast.success("Live session ended and board changes saved");
      await loadBoard();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to end live session.",
      );
    } finally {
      setEndingLive(false);
    }
  }, [detachLiveClient, endingLive, isTeacherOrAdmin, liveSession, loadBoard]);

  const handleChangeLiveMode = useCallback(
    async (nextMode: CollaborationMode) => {
      if (!liveSession || !isTeacherOrAdmin) return;
      try {
        const res = await updateSessionMode(liveSession.id, {
          collaboration_mode: nextMode,
          active_page_id: activePage.id,
          follow_teacher: true,
        });
        setLiveSession(res.session);
        toast.success(`Board mode: ${COLLAB_MODE_LABELS[nextMode]}`);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Failed to change collaboration mode.",
        );
      }
    },
    [activePage.id, isTeacherOrAdmin, liveSession],
  );

  const handleCommitCommand = useCallback(
    (cmd: WhiteboardCommand) => {
      if (!effectiveCanEdit) return;
      if (isLive && collabClientRef.current) {
        void collabClientRef.current.submitCommand(cmd);
        return;
      }
      setHistory((prev) => {
        const nextDoc = applyWhiteboardCommand(prev.present, cmd);
        if (nextDoc === prev.present) return prev;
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
    [effectiveCanEdit, isLive],
  );

  const handleUndo = useCallback(() => {
    if (!effectiveCanEdit) return;
    if (isLive && collabClientRef.current) {
      void collabClientRef.current.undo(isTeacherOrAdmin ? "global" : "individual").catch(() => {});
      setSelectedIds([]);
      return;
    }
    if (history.past.length === 0) return;
    setHistory((prev) => undoHistory(prev));
    setSelectedIds([]);
    setSaveStatus("dirty");
  }, [effectiveCanEdit, history.past.length, isLive, isTeacherOrAdmin]);

  const handleRedo = useCallback(() => {
    if (!effectiveCanEdit || isLive || history.future.length === 0) return;
    setHistory((prev) => redoHistory(prev));
    setSelectedIds([]);
    setSaveStatus("dirty");
  }, [effectiveCanEdit, history.future.length, isLive]);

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

  const handleDeleteSelected = useCallback(() => {
    if (!canEdit || selectedIds.length === 0) return;
    const deletable = activePage.objects
      .filter((o) => selectedIds.includes(o.id) && !o.locked)
      .map((o) => o.id);
    if (deletable.length === 0) return;
    handleCommitCommand({
      type: "object.delete",
      page_id: activePage.id,
      object_ids: deletable,
    });
    setSelectedIds([]);
  }, [activePage.id, activePage.objects, canEdit, handleCommitCommand, selectedIds]);

  // Import a published lesson snapshot cleanly into structured infinite pages + open Companion Drawer
  const handleConfirmLessonImport = useCallback(
    (detail: LessonVersionDetail) => {
      if (!canEdit) return;
      const generatedPages = buildPagesFromPublishedLesson(
        detail,
        activePage.background.theme,
      );
      if (generatedPages.length === 0) return;

      handleCommitCommand({
        type: "page.append_many",
        pages: generatedPages,
        replace_if_single_blank: true,
      });

      const firstImported = generatedPages[0];
      setActivePageId(firstImported.id);
      setSelectedIds([]);
      setPinnedLessonId(detail.version.lesson_id);
      setPinnedLessonVersionId(detail.version.id);
      setPinnedLessonVersionNum(detail.version.version_number);
      setLatestLessonVersionNum(detail.version.version_number);
      setCompanionDetail(detail);
      setImportModalOpen(false);
      setCompanionOpen(true);
      setSaveStatus("dirty");

      if (!title.trim() || title.trim() === "Untitled Whiteboard") {
        setTitle(`${detail.snapshot.title} Board`);
      }

      toast.success(
        `Imported "${detail.snapshot.title}" (v${detail.version.version_number}) · ${generatedPages.length} ${generatedPages.length === 1 ? "page" : "pages"}`,
      );
    },
    [activePage.background.theme, canEdit, handleCommitCommand, title],
  );

  // Drop a single block from the Lesson Companion Drawer directly into the current viewport center
  const handleSendBlockToPage = useCallback(
    (block: LessonBlock) => {
      if (!canEdit) return;
      const center = canvasRef.current?.getViewportCenter() ?? { x: 460, y: 320 };
      const lastKey = sortByOrderKey(activePage.objects).at(-1)?.order_key ?? null;
      const baseX =
        block.block_type === "teacher_note"
          ? center.x - 180 - 684 // Compensate teacher-margin offset so standalone drop centers in viewport
          : center.x - 320;
      const baseY = center.y - 80;
      const converted = convertLessonBlockToWhiteboardObjects(
        block,
        baseX,
        baseY,
        lastKey,
        companionDetail?.resource_availability ?? {},
      );
      if (converted.objects.length === 0) return;
      handleCommitCommand({
        type: "object.upsert_many",
        page_id: activePage.id,
        objects: converted.objects,
      });
      setSelectedIds(converted.objects.map((o) => o.id));
      setTool("select");
      toast.success("Sent lesson block to current canvas");
    },
    [
      activePage.id,
      activePage.objects,
      canEdit,
      companionDetail?.resource_availability,
      handleCommitCommand,
    ],
  );

  const handleSelectB2Resource = useCallback(
    (resource: ResourceItem) => {
      if (!canEdit) return;
      const center = canvasRef.current?.getViewportCenter() ?? { x: 460, y: 320 };
      const obj = createResourceObject(
        activePage,
        Math.round(center.x - 170),
        Math.round(center.y - 62),
        resource,
      );
      handleCommitCommand({
        type: "object.upsert",
        page_id: activePage.id,
        object: obj,
      });
      setResourceAvailability((prev) => ({
        ...prev,
        [resource.id]: {
          id: resource.id,
          filename: resource.filename,
          content_type: resource.content_type,
          size_bytes: resource.size_bytes,
          malware_scan_status: resource.malware_scan_status ?? "unscanned",
          available: true,
        },
      }));
      setSelectedIds([obj.id]);
      setTool("select");
      setResourcePickerOpen(false);
    },
    [activePage, canEdit, handleCommitCommand],
  );

  const handleConfirmActivityModal = useCallback(
    ({
      activity,
      publishedVersionId,
      isExistingUpdate,
    }: {
      activity: Activity;
      publishedVersionId?: string | null;
      isExistingUpdate: boolean;
    }) => {
      if (!canEdit) return;
      if (isExistingUpdate && activityConfigState.targetObject) {
        const target = activityConfigState.targetObject;
        handleCommitCommand({
          type: "object.upsert",
          page_id: activePage.id,
          object: {
            ...target,
            payload: {
              ...(target.payload as ActivityObjectPayload),
              activity_id: activity.id,
              activity_version_id:
                publishedVersionId ?? target.payload.activity_version_id ?? null,
              title: activity.title,
              instructions:
                (activity.config as { instructions?: string })?.instructions ?? "",
              config_snapshot: activity.config as unknown as Record<string, unknown>,
            },
          },
        });
        return;
      }

      const center = canvasRef.current?.getViewportCenter() ?? { x: 460, y: 320 };
      const isWide =
        activity.activity_type === "sort_match" ||
        activity.activity_type === "memory_match" ||
        activity.activity_type === "diagram_label";
      const obj = createActivityObject(
        activePage,
        Math.round(center.x - (isWide ? 320 : 240)),
        Math.round(center.y - (isWide ? 220 : 190)),
        {
          activity_id: activity.id,
          activity_version_id: publishedVersionId ?? null,
          activity_type: activity.activity_type,
          title: activity.title,
          instructions:
            (activity.config as { instructions?: string })?.instructions ?? "",
          config_snapshot: activity.config as unknown as Record<string, unknown>,
        },
      );
      handleCommitCommand({
        type: "object.upsert",
        page_id: activePage.id,
        object: obj,
      });
      setSelectedIds([obj.id]);
      setTool("select");
    },
    [activePage, activityConfigState.targetObject, canEdit, handleCommitCommand],
  );

  const handleSyncObjectRun = useCallback(
    (objectId: string, runId: string | null) => {
      if (!canEdit) return;
      const target = activePage.objects.find((o) => o.id === objectId);
      if (!target) return;
      handleCommitCommand({
        type: "object.upsert",
        page_id: activePage.id,
        object: {
          ...target,
          payload: {
            ...(target.payload as Record<string, unknown>),
            active_run_id: runId,
          },
        },
      });
    },
    [activePage.id, activePage.objects, canEdit, handleCommitCommand],
  );

  const handleSwitchCompanionToLatest = useCallback(async () => {
    if (!pinnedLessonId || !latestLessonVersionNum) return;
    setLoadingCompanion(true);
    try {
      const latest = await getLessonVersion(
        pinnedLessonId,
        latestLessonVersionNum,
      );
      setCompanionDetail(latest);
      setPinnedLessonVersionId(latest.version.id);
      setPinnedLessonVersionNum(latest.version.version_number);
      setSaveStatus("dirty");
      toast.success(
        `Companion updated to v${latest.version.version_number} (existing canvas untouched)`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load latest version.",
      );
    } finally {
      setLoadingCompanion(false);
    }
  }, [latestLessonVersionNum, pinnedLessonId]);

  const handleAppendLatestLessonPages = useCallback(async () => {
    if (!canEdit || !pinnedLessonId || !latestLessonVersionNum) return;
    setLoadingCompanion(true);
    try {
      const latest = await getLessonVersion(
        pinnedLessonId,
        latestLessonVersionNum,
      );
      const generated = buildPagesFromPublishedLesson(
        latest,
        activePage.background.theme,
      );
      handleCommitCommand({
        type: "page.append_many",
        pages: generated,
        replace_if_single_blank: false,
      });
      if (generated[0]) setActivePageId(generated[0].id);
      setCompanionDetail(latest);
      setPinnedLessonVersionId(latest.version.id);
      setPinnedLessonVersionNum(latest.version.version_number);
      setSaveStatus("dirty");
      toast.success(
        `Appended ${generated.length} pages from v${latest.version.version_number}`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to append version pages.",
      );
    } finally {
      setLoadingCompanion(false);
    }
  }, [
    activePage.background.theme,
    canEdit,
    handleCommitCommand,
    latestLessonVersionNum,
    pinnedLessonId,
  ]);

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
          toast.success(
            `Copied ${picked.length} object${picked.length > 1 ? "s" : ""}`,
          );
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
          handleDeleteSelected();
        }
        return;
      }

      if (e.key === "Escape") {
        setSelectedIds([]);
        setActiveFlyout(null);
        setEduPaletteOpen(false);
        setTool("select");
        return;
      }

      if (!mod && !e.altKey) {
        switch (e.key.toLowerCase()) {
          case "v":
            setTool("select");
            setActiveFlyout(null);
            break;
          case "h":
            setTool("hand");
            setActiveFlyout(null);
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
            if (canEdit) {
              setTool("text");
              setActiveFlyout(null);
            }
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
    handleDeleteSelected,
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

  const selectQuickPen = (preset: QuickPenPreset) => {
    setActiveQuickPenId(preset.id);
    setToolSettings((prev) => ({
      ...prev,
      strokeColor: preset.color,
      penSize: preset.size,
    }));
  };

  const updateActiveQuickPen = (patch: Partial<Pick<QuickPenPreset, "color" | "size">>) => {
    setQuickPens((prev) =>
      prev.map((p) => (p.id === activeQuickPenId ? { ...p, ...patch } : p)),
    );
    setToolSettings((prev) => ({
      ...prev,
      ...(patch.color !== undefined ? { strokeColor: patch.color } : {}),
      ...(patch.size !== undefined ? { penSize: patch.size } : {}),
    }));
  };

  if (loading) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-background text-muted-foreground">
        <div className="rounded-2xl border border-border bg-card px-6 py-4 text-sm backdrop-blur-md">
          Loading Whiteboard Studio...
        </div>
      </div>
    );
  }

  if (loadError || !board) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center gap-4 bg-background px-4 text-center">
        <div className="max-w-md rounded-2xl border border-border bg-card p-6 backdrop-blur-md">
          <h1 className="font-display text-xl font-semibold text-foreground">
            Unable to open whiteboard
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {loadError || "Whiteboard not found."}
          </p>
          <button
            type="button"
            onClick={() =>
              navigate(linkedLessonId ? `/lessons/${linkedLessonId}` : "/boards")
            }
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/15 px-4 py-2 text-sm font-medium text-foreground hover:bg-primary/25"
          >
            <ArrowLeft className="h-4 w-4" />
            {linkedLessonId ? "Back to Lesson Studio" : "Back to Whiteboards"}
          </button>
        </div>
      </div>
    );
  }

  const backTarget = linkedLessonId ? `/lessons/${linkedLessonId}` : "/boards";
  const hasNewerLessonVersion =
    pinnedLessonVersionNum !== null &&
    latestLessonVersionNum !== null &&
    latestLessonVersionNum > pinnedLessonVersionNum;

  const toolItems: Array<{
    id: WhiteboardToolId;
    label: string;
    shortcut: string;
    icon: typeof MousePointer2;
    editOnly?: boolean;
    hasFlyout?: boolean;
  }> = [
    { id: "select", label: "Select", shortcut: "V", icon: MousePointer2 },
    { id: "hand", label: "Pan", shortcut: "H", icon: Hand },
    { id: "pen", label: "Pen", shortcut: "P", icon: Pencil, editOnly: true, hasFlyout: true },
    {
      id: "highlighter",
      label: "Highlight",
      shortcut: "M",
      icon: Highlighter,
      editOnly: true,
      hasFlyout: true,
    },
    {
      id: "eraser",
      label: "Eraser",
      shortcut: "E",
      icon: Eraser,
      editOnly: true,
      hasFlyout: true,
    },
    {
      id: "shape",
      label: "Shape",
      shortcut: "R",
      icon: Shapes,
      editOnly: true,
      hasFlyout: true,
    },
    { id: "line", label: "Line", shortcut: "L", icon: Minus, editOnly: true, hasFlyout: true },
    {
      id: "arrow",
      label: "Arrow",
      shortcut: "A",
      icon: ArrowRight,
      editOnly: true,
      hasFlyout: true,
    },
    { id: "text", label: "Text", shortcut: "T", icon: Type, editOnly: true },
  ];

  const handleRailToolClick = (item: (typeof toolItems)[number]) => {
    setEduPaletteOpen(false);
    if (item.hasFlyout) {
      const fId = item.id as FlyoutToolId;
      if (tool === item.id) {
        setActiveFlyout((prev) => (prev === fId ? null : fId));
      } else {
        setTool(item.id);
        setActiveFlyout(fId);
      }
    } else {
      setTool(item.id);
      setActiveFlyout(null);
    }
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
      {/* Pinned Compact Top Studio Micro-Bar */}
      <header className="z-20 flex shrink-0 items-center justify-between gap-2.5 border-b border-border bg-card/92 px-3 py-2 backdrop-blur-md">
        {/* Left: Back, Editable Title, Status, Lesson Companion / Import */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(backTarget)}
            title={linkedLessonId ? "Back to Lesson Studio" : "Back to Whiteboards"}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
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
            className="min-w-[120px] max-w-[230px] truncate rounded-lg border border-transparent bg-transparent px-2 py-1 font-display text-base font-medium text-foreground outline-none transition-colors hover:border-border focus:border-primary focus:bg-background"
          />

          <span
            className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium xl:inline-flex ${
              board.status === "published"
                ? "border-primary/40 bg-primary/15 text-primary"
                : board.status === "archived"
                  ? "border-ochre/35 bg-ochre/10 text-ochre"
                  : "border-border bg-muted/60 text-muted-foreground"
            }`}
          >
            {board.latest_published_version_number > 0
              ? `v${board.latest_published_version_number} · ${board.status}`
              : "Draft"}
          </span>

          {canEdit && (
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              title="Import a published Lesson Studio version onto this whiteboard"
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-ochre/35 bg-ochre/12 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-ochre/22"
            >
              <BookOpen className="h-3.5 w-3.5 text-ochre" />
              <span className="hidden sm:inline">Import Lesson</span>
            </button>
          )}

          {pinnedLessonId && pinnedLessonVersionNum && (
            <button
              type="button"
              onClick={() => setCompanionOpen((v) => !v)}
              title="Toggle pinned Lesson Companion Drawer"
              className={`relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                companionOpen
                  ? "border-primary/50 bg-primary/20 text-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>Lesson v{pinnedLessonVersionNum}</span>
              {hasNewerLessonVersion && (
                <span
                  title={`Newer version v${latestLessonVersionNum} available`}
                  className="h-2 w-2 rounded-full bg-ochre"
                />
              )}
            </button>
          )}

          <span className="hidden text-xs text-muted-foreground 2xl:inline">
            {isLive
              ? collabConnState === "connected"
                ? "Live Synced"
                : collabConnState === "reconnecting"
                  ? "Reconnecting…"
                  : "Syncing…"
              : !canEdit
                ? "Read-only"
                : saveStatus === "saving"
                  ? "Saving..."
                  : saveStatus === "dirty"
                    ? "Unsaved"
                    : saveStatus === "conflict"
                      ? "Conflict"
                      : saveStatus === "error"
                        ? "Save failed"
                        : "Saved"}
          </span>
        </div>

        {/* Center: Undo/Redo, Snap-to-Grid & Zoom / Fit to Content */}
        <div className="flex items-center gap-1.5">
          {effectiveCanEdit && (
            <div className="flex items-center rounded-lg border border-border bg-background p-0.5">
              <button
                type="button"
                title="Undo (Ctrl+Z)"
                disabled={!isLive && history.past.length === 0}
                onClick={handleUndo}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-35"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              {!isLive && (
                <button
                  type="button"
                  title="Redo (Ctrl+Shift+Z)"
                  disabled={history.future.length === 0}
                  onClick={handleRedo}
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-35"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          <div className="hidden items-center rounded-lg border border-border bg-background p-0.5 sm:flex">
            <button
              type="button"
              title="Zoom out"
              onClick={() => canvasRef.current?.zoomBy(0.85)}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Reset to 100%"
              onClick={() => canvasRef.current?.resetZoom()}
              className="min-w-[44px] rounded-md px-1.5 py-1 text-xs tabular-nums text-foreground hover:bg-muted/60"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              title="Zoom in"
              onClick={() => canvasRef.current?.zoomBy(1.18)}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Fit all content to screen"
              onClick={() => canvasRef.current?.fitToPage()}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => setSnapToGrid((v) => !v)}
              title={
                snapToGrid
                  ? "Snap to Grid ON (hold Alt while dragging to bypass)"
                  : "Snap to Grid OFF (smart alignment guides active)"
              }
              className={`hidden h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors md:inline-flex ${
                snapToGrid
                  ? "border-primary/50 bg-primary/20 text-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              <Magnet className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Snap</span>
            </button>
          )}
        </div>

        {/* Right: Games, Inspector Toggle, Versions, Publish, More Menu */}
        <div className="relative flex items-center gap-1.5">
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setActiveFlyout(null);
                setEduPaletteOpen(false);
                setActivityConfigState({
                  open: true,
                  activityId: null,
                  initialType: "quick_quiz",
                  initialTab: "library",
                  targetObject: null,
                });
              }}
              title="Insert a saved game or create a new activity on this board"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-ochre/40 bg-ochre/14 px-2.5 text-xs font-medium text-ochre transition-colors hover:bg-ochre/24"
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Games</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowInspector((v) => !v)}
            title="Toggle properties & layers inspector"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              showInspector
                ? "border-primary/45 bg-primary/15 text-foreground"
                : "border-border bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Inspector</span>
          </button>

          <button
            type="button"
            onClick={() => void openVersionHistory()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border hover:text-foreground"
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Versions</span>
          </button>

          {canEdit && !isLive && (
            <button
              type="button"
              onClick={() => setPublishOpen(true)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-92"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>Publish</span>
            </button>
          )}

          {isLive && liveSession ? (
            <>
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary/45 bg-primary/18 px-2.5 text-xs font-medium text-foreground">
                <span className="h-2 w-2 animate-pulse rounded-full bg-primary" />
                <span>Live</span>
              </span>

              {isTeacherOrAdmin ? (
                <>
                  <select
                    aria-label="Live collaboration mode"
                    value={liveSession.collaboration_mode}
                    onChange={(e) =>
                      void handleChangeLiveMode(e.target.value as CollaborationMode)
                    }
                    className="hidden h-8 cursor-pointer rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none focus:border-primary md:inline-block"
                  >
                    <option value="teacher_only">Teacher Only</option>
                    <option value="learner_view_only">View Only</option>
                    <option value="learner_annotate">Learner Annotate</option>
                    <option value="selected_objects">Selected Objects</option>
                    <option value="individual_workspaces">Individual</option>
                    <option value="group_workspaces">Group</option>
                  </select>

                  <button
                    type="button"
                    disabled={endingLive}
                    onClick={() => setEndLiveConfirmOpen(true)}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-destructive/45 bg-destructive/18 px-2.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/28 disabled:opacity-50"
                  >
                    <PhoneOff className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">End Live</span>
                  </button>
                </>
              ) : (
                <span className="hidden h-8 items-center rounded-lg border border-border bg-background px-2.5 text-[11px] text-muted-foreground md:inline-flex">
                  {COLLAB_MODE_LABELS[liveSession.collaboration_mode]}
                </span>
              )}
            </>
          ) : (
            isTeacherOrAdmin && (
              <button
                type="button"
                disabled={launchingLive}
                onClick={() => void handleGoLive()}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-ochre px-3 text-xs font-semibold text-ochre-foreground transition-opacity hover:opacity-92 disabled:opacity-50"
              >
                {launchingLive ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Radio className="h-3.5 w-3.5" />
                )}
                <span>{launchingLive ? "Connecting…" : "Go Live"}</span>
              </button>
            )
          )}

          <ThemeToggle className="h-8 w-8" />

          <button
            type="button"
            onClick={() => setMoreMenuOpen((v) => !v)}
            title="More board actions"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {moreMenuOpen && (
            <div className="absolute right-0 top-10 z-50 w-52 rounded-xl border border-border bg-card/95 p-1.5 shadow-lg backdrop-blur-md">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void persistDraftNow();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-foreground hover:bg-muted/60"
                >
                  <Save className="h-3.5 w-3.5 text-primary" />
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
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-foreground hover:bg-muted/60"
                >
                  <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
                  Board Details
                </button>
              )}
              <button
                type="button"
                onClick={handleExportPng}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-foreground hover:bg-muted/60"
              >
                <Download className="h-3.5 w-3.5 text-muted-foreground" />
                Export Page PNG
              </button>
              <button
                type="button"
                onClick={() => void handleDuplicateBoard()}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-foreground hover:bg-muted/60"
              >
                <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                Duplicate Board
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => void handleToggleArchive()}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-ochre hover:bg-muted/60"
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
        <div className="flex items-center justify-between gap-3 border-b border-destructive/40 bg-destructive/15 px-4 py-2 text-xs text-foreground">
          <span>
            This board was modified in another session. Reload to sync the
            latest revision before saving further changes.
          </span>
          <button
            type="button"
            onClick={() => void loadBoard()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/50 bg-background px-3 py-1 font-medium hover:bg-background"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reload Latest
          </button>
        </div>
      )}

      {/* Main Workspace Area: Optional Lesson Companion + Infinite Canvas + Tool Rail + Collapsible Right Inspector */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Persistent Collapsible Lesson Companion Drawer */}
        {pinnedLessonId && pinnedLessonVersionNum && (
          <LessonCompanionDrawer
            open={companionOpen}
            lessonId={pinnedLessonId}
            pinnedVersionNumber={pinnedLessonVersionNum}
            latestVersionNumber={latestLessonVersionNum}
            detail={companionDetail}
            loading={loadingCompanion}
            canEdit={canEdit}
            onClose={() => setCompanionOpen(false)}
            onSendBlockToPage={handleSendBlockToPage}
            onSwitchToLatestVersion={() => void handleSwitchCompanionToLatest()}
            onAppendLatestVersionPages={() => void handleAppendLatestLessonPages()}
            onOpenImportAnother={() => setImportModalOpen(true)}
          />
        )}

        {/* Center Konva Infinite Canvas + Floating Tool Rail + Context Ribbon + Page Strip */}
        <div
          className="relative min-w-0 flex-1"
          onPointerDown={() => {
            if (activeFlyout) setActiveFlyout(null);
            if (moreMenuOpen) setMoreMenuOpen(false);
          }}
        >
          {/* Floating Top-Center Contextual Styling Ribbon (100% live-synced to selection) */}
          <FloatingContextBar
            page={activePage}
            selectedObjects={selectedObjects}
            readOnly={!effectiveCanEdit}
            toolSettings={toolSettings}
            showInspector={showInspector}
            onChangeToolSettings={(patch) =>
              setToolSettings((prev) => ({ ...prev, ...patch }))
            }
            onCommitCommand={handleCommitCommand}
            onDuplicateSelected={handleDuplicateSelected}
            onDeleteSelected={handleDeleteSelected}
            onToggleInspector={() => setShowInspector((v) => !v)}
          />

          {/* Floating Left Tool Rail */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-1 rounded-2xl border border-border bg-card/92 p-1.5 shadow-lg backdrop-blur-md"
          >
            {toolItems
              .filter((item) => effectiveCanEdit || !item.editOnly)
              .map((item) => {
                const active = tool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={`${item.label} (${item.shortcut})${item.hasFlyout ? " · Click again for options" : ""}`}
                    onClick={() => handleRailToolClick(item)}
                    className={`relative flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                      active
                        ? "border-primary/50 bg-primary/22 text-foreground"
                        : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    }`}
                  >
                    <item.icon className="h-4 w-4" />
                    {item.hasFlyout && (
                      <span className="absolute bottom-1 right-1 h-1 w-1 rounded-full bg-ochre/70" />
                    )}
                  </button>
                );
              })}

            {canEdit && (
              <div className="mt-1 flex flex-col items-center gap-1.5 border-t border-border pt-1.5">
                <button
                  type="button"
                  title="Games & Interactive Activities: Pick from Library or Create"
                  onClick={() => {
                    setActiveFlyout(null);
                    setEduPaletteOpen(false);
                    setActivityConfigState({
                      open: true,
                      activityId: null,
                      initialType: "quick_quiz",
                      initialTab: "library",
                      targetObject: null,
                    });
                  }}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-ochre/40 bg-ochre/14 text-ochre transition-colors hover:bg-ochre/25"
                >
                  <Gamepad2 className="h-4.5 w-4.5" />
                </button>
                <button
                  type="button"
                  title="Insert Educational Primitives (Math, Geometry, Charts, English, Stickers)"
                  onClick={() => {
                    setActiveFlyout(null);
                    setEduPaletteOpen((v) => !v);
                  }}
                  className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                    eduPaletteOpen
                      ? "border-ochre/60 bg-ochre/22 text-foreground"
                      : "border-primary/35 bg-primary/14 text-primary hover:bg-primary/25"
                  }`}
                >
                  <GraduationCap className="h-4.5 w-4.5" />
                </button>
                <span
                  title={`Active color ${toolSettings.strokeColor}`}
                  style={{ backgroundColor: toolSettings.strokeColor }}
                  className="h-5 w-5 rounded-full border border-white/30"
                />
              </div>
            )}
          </div>

          {/* Left Tool Rail Sub-Tool Flyouts */}
          {effectiveCanEdit && activeFlyout && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute left-16 top-1/2 z-30 w-60 -translate-y-1/2 rounded-2xl border border-border bg-card/96 p-3 shadow-xl backdrop-blur-md"
            >
              {/* Shape Visual Flyout */}
              {activeFlyout === "shape" && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                      Shapes
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      Hold Shift for 1:1
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SHAPE_FLYOUT_OPTIONS.map((opt) => {
                      const active = toolSettings.shapeKind === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setToolSettings((prev) => ({
                              ...prev,
                              shapeKind: opt.id,
                            }));
                            setActiveFlyout(null);
                          }}
                          className={`flex flex-col items-center gap-1 rounded-xl border py-2 text-[10px] transition-colors ${
                            active
                              ? "border-primary/55 bg-primary/20 text-foreground"
                              : "border-border bg-background text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <opt.icon className="h-4 w-4" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 border-t border-border pt-2">
                    {(["clean", "sketch"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          setToolSettings((prev) => ({ ...prev, styleMode: mode }))
                        }
                        className={`rounded-lg border py-1 text-[11px] capitalize ${
                          toolSettings.styleMode === mode
                            ? "border-primary/50 bg-primary/20 text-foreground"
                            : "border-border bg-background text-muted-foreground"
                        }`}
                      >
                        {mode === "clean" ? "Clean Crisp" : "Hand Sketch"}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Line / Arrow Routing & Dash Flyout */}
              {(activeFlyout === "line" || activeFlyout === "arrow") && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                      Connectors
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      Shift snaps 45°
                    </span>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-muted-foreground">Endpoints</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: "line", label: "Line" },
                          { id: "arrow", label: "Arrow" },
                          { id: "double_arrow", label: "Double" },
                        ] as { id: LineArrowKind; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setToolSettings((prev) => ({
                              ...prev,
                              lineKind: opt.id,
                            }));
                            setTool(opt.id === "line" ? "line" : "arrow");
                          }}
                          className={`rounded-lg border py-1 text-[11px] ${
                            (tool === "line" ? "line" : toolSettings.lineKind) === opt.id
                              ? "border-primary/50 bg-primary/20 text-foreground"
                              : "border-border bg-background text-muted-foreground"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-muted-foreground">Routing</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(["straight", "curved", "elbow"] as LineRouting[]).map(
                        (r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() =>
                              setToolSettings((prev) => ({
                                ...prev,
                                lineRouting: r,
                              }))
                            }
                            className={`rounded-lg border py-1 text-[11px] capitalize ${
                              toolSettings.lineRouting === r
                                ? "border-primary/50 bg-primary/20 text-foreground"
                                : "border-border bg-background text-muted-foreground"
                            }`}
                          >
                            {r}
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-muted-foreground">Line Pattern</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(["solid", "dashed", "dotted"] as StrokeDashPreset[]).map(
                        (d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() =>
                              setToolSettings((prev) => ({
                                ...prev,
                                strokeDash: d,
                              }))
                            }
                            className={`rounded-lg border py-1 text-[11px] capitalize ${
                              toolSettings.strokeDash === d
                                ? "border-primary/50 bg-primary/20 text-foreground"
                                : "border-border bg-background text-muted-foreground"
                            }`}
                          >
                            {d}
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Pen & Highlighter Quick-Pen Flyout */}
              {(activeFlyout === "pen" || activeFlyout === "highlighter") && (
                <div className="space-y-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                    {activeFlyout === "highlighter"
                      ? "Highlighter Ink"
                      : "Quick Pens"}
                  </span>

                  {activeFlyout === "pen" && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {quickPens.map((preset) => {
                        const active = activeQuickPenId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => selectQuickPen(preset)}
                            className={`flex flex-col items-center gap-1 rounded-xl border py-2 text-[10px] ${
                              active
                                ? "border-primary/55 bg-primary/20 text-foreground"
                                : "border-border bg-background text-muted-foreground"
                            }`}
                          >
                            <span
                              style={{
                                backgroundColor: preset.color,
                                width: Math.max(8, Math.min(18, preset.size * 1.6)),
                                height: Math.max(8, Math.min(18, preset.size * 1.6)),
                              }}
                              className="rounded-full border border-white/30"
                            />
                            <span>{preset.size}px</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid grid-cols-8 gap-1.5">
                    {WHITEBOARD_COLOR_SWATCHES.map((sw) => (
                      <button
                        key={`pen-sw-${sw.hex}`}
                        type="button"
                        title={sw.name}
                        onClick={() =>
                          activeFlyout === "pen"
                            ? updateActiveQuickPen({ color: sw.hex })
                            : setToolSettings((prev) => ({
                                ...prev,
                                strokeColor: sw.hex,
                              }))
                        }
                        style={{ backgroundColor: sw.hex }}
                        className={`h-5 w-5 rounded-full border ${
                          toolSettings.strokeColor === sw.hex
                            ? "scale-110 border-ochre ring-2 ring-primary"
                            : "border-white/25"
                        }`}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground">Size</span>
                    <input
                      type="range"
                      min={activeFlyout === "highlighter" ? 12 : 2}
                      max={activeFlyout === "highlighter" ? 44 : 20}
                      value={
                        activeFlyout === "highlighter"
                          ? toolSettings.highlighterSize
                          : toolSettings.penSize
                      }
                      onChange={(e) => {
                        const sz = Number(e.target.value);
                        if (activeFlyout === "highlighter") {
                          setToolSettings((prev) => ({
                            ...prev,
                            highlighterSize: sz,
                          }));
                        } else {
                          updateActiveQuickPen({ size: sz });
                        }
                      }}
                      className="flex-1 accent-primary"
                    />
                    <span className="w-8 text-right text-[11px] tabular-nums">
                      {activeFlyout === "highlighter"
                        ? toolSettings.highlighterSize
                        : toolSettings.penSize}
                      px
                    </span>
                  </div>
                </div>
              )}

              {/* Eraser Mode Flyout (Ink-Only safe default vs All Objects) */}
              {activeFlyout === "eraser" && (
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                    Eraser Scope
                  </span>
                  {(
                    [
                      {
                        id: "ink_only",
                        title: "Ink Strokes Only",
                        desc: "Safe default: preserves diagrams, math & lesson cards",
                      },
                      {
                        id: "all",
                        title: "Erase Any Unlocked Object",
                        desc: "Removes strokes, shapes, cards & primitives on swipe",
                      },
                    ] as { id: EraserMode; title: string; desc: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setToolSettings((prev) => ({
                          ...prev,
                          eraserMode: opt.id,
                        }));
                        setActiveFlyout(null);
                      }}
                      className={`flex w-full flex-col rounded-xl border p-2 text-left transition-colors ${
                        toolSettings.eraserMode === opt.id
                          ? "border-primary/55 bg-primary/18 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span className="text-xs font-medium">{opt.title}</span>
                      <span className="mt-0.5 text-[10px] opacity-80">
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Educational Primitives Palette Popover (spawns at current viewport center) */}
          {canEdit && (
            <div onPointerDown={(e) => e.stopPropagation()}>
              <EducationalPalettePopover
                open={eduPaletteOpen}
                page={activePage}
                insertCenter={canvasRef.current?.getViewportCenter()}
                onClose={() => setEduPaletteOpen(false)}
                onOpenResourcePicker={() => setResourcePickerOpen(true)}
                onInsertObjects={(objects) => {
                  if (objects.length === 0) return;
                  handleCommitCommand({
                    type: "object.upsert_many",
                    page_id: activePage.id,
                    objects,
                  });
                  setSelectedIds(objects.map((o) => o.id));
                  setTool("select");
                }}
              />
            </div>
          )}

          {/* Konva Infinite Canvas + Camera-Synced DOM Overlay */}
          <KonvaBoardCanvas
            ref={canvasRef}
            boardId={board.id}
            page={activePage}
            readOnly={!effectiveCanEdit}
            tool={tool}
            toolSettings={toolSettings}
            snapToGrid={snapToGrid}
            selectedIds={selectedIds}
            resourceAvailability={resourceAvailability}
            remoteCursors={isLive ? remoteCursors : undefined}
            remoteInkPreviews={isLive ? remoteInkPreviews : undefined}
            remoteTextFocuses={isLive ? remoteTextFocuses : undefined}
            onSelectIds={setSelectedIds}
            onCommitCommand={handleCommitCommand}
            onViewportChange={(vp) => setZoomPercent(Math.round(vp.zoom * 100))}
            onToolAutoSwitch={(next) => setTool(next)}
            onOpenActivityMonitor={(obj) =>
              setActivityMonitorObject(obj as WhiteboardObject<ActivityObjectPayload>)
            }
            onCursorMove={
              isLive
                ? (x, y) =>
                    collabClientRef.current?.emitCursor(
                      activePage.id,
                      x,
                      y,
                      currentUserName,
                      isTeacherOrAdmin ? "#8FAF94" : "#D6C29F",
                    )
                : undefined
            }
            onLiveStrokeFrame={
              isLive
                ? (points, color, size, strokeTool) =>
                    collabClientRef.current?.emitInkPreview(
                      activePage.id,
                      points,
                      color,
                      size,
                      strokeTool,
                    )
                : undefined
            }
            onTextFocusChange={
              isLive
                ? (objectId) =>
                    collabClientRef.current?.emitTextFocus(
                      activePage.id,
                      objectId,
                      currentUserName,
                    )
                : undefined
            }
          />

          {/* Bottom Floating Page Navigation Strip */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex max-w-[92%] -translate-x-1/2 items-center gap-1.5 rounded-2xl border border-border bg-card/92 px-2.5 py-1.5 backdrop-blur-md"
          >
            <div className="flex max-w-[52vw] items-center gap-1 overflow-x-auto">
              {sortedPages.map((p, idx) => {
                const isActive = p.id === activePage.id;
                const isRenaming = renamingPageId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`group flex shrink-0 items-center gap-1 rounded-xl border px-2 py-1 text-xs transition-colors ${
                      isActive
                        ? "border-primary/50 bg-primary/20 text-foreground"
                        : "border-transparent bg-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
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
                        className="w-24 rounded bg-background px-1.5 py-0.5 text-xs text-foreground outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePageId(p.id);
                          setSelectedIds([]);
                          if (isLive && liveSession && isTeacherOrAdmin) {
                            void updateSessionMode(liveSession.id, {
                              collaboration_mode: liveSession.collaboration_mode,
                              active_page_id: p.id,
                              follow_teacher: true,
                            }).catch(() => {});
                          }
                        }}
                        onDoubleClick={() => {
                          if (!canEdit) return;
                          setRenamingPageId(p.id);
                          setRenameDraft(p.name);
                        }}
                        className="max-w-[130px] truncate font-medium"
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
                            className="rounded p-0.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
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
                            className="rounded p-0.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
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
                          className="rounded p-0.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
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
                            className="rounded p-0.5 text-destructive hover:bg-destructive/15"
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
              <div className="relative border-l border-border pl-1.5">
                <button
                  type="button"
                  onClick={() => setAddPageMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-xl border border-primary/35 bg-primary/15 px-2.5 py-1 text-xs font-medium text-foreground hover:bg-primary/25"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Page
                </button>

                {addPageMenuOpen && (
                  <div className="absolute bottom-11 right-0 z-40 w-56 rounded-xl border border-border bg-card/95 p-1.5 shadow-lg backdrop-blur-md">
                    <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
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
                        className="flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left hover:bg-muted/60"
                      >
                        <span className="text-xs font-medium text-foreground">
                          {tpl.label}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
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

        {/* Right Collapsible Inspector (Collapsed by default; 100% live-synced to selection) */}
        {showInspector && (
          <WhiteboardInspector
            page={activePage}
            readOnly={!effectiveCanEdit}
            selectedIds={selectedIds}
            toolSettings={toolSettings}
            onChangeToolSettings={(patch) =>
              setToolSettings((prev) => ({ ...prev, ...patch }))
            }
            onSelectIds={setSelectedIds}
            onCommitCommand={handleCommitCommand}
            onDuplicateSelected={handleDuplicateSelected}
            onConfigureActivity={(obj) =>
              setActivityConfigState({
                open: true,
                activityId: obj.payload.activity_id,
                initialType: obj.payload.activity_type,
                targetObject: obj,
              })
            }
            onMonitorActivityRun={(obj) => setActivityMonitorObject(obj)}
          />
        )}
      </div>

      {/* Import Published Lesson Modal */}
      <ImportLessonModal
        open={importModalOpen}
        hasExistingObjects={hasAnyObjects}
        onClose={() => setImportModalOpen(false)}
        onConfirmImport={handleConfirmLessonImport}
      />

      {/* Attach Backblaze B2 Reference Resource Modal */}
      <ResourcePickerModal
        open={resourcePickerOpen}
        onClose={() => setResourcePickerOpen(false)}
        onSelect={handleSelectB2Resource}
      />

      {/* Decoupled Educational Activity Configurator & Live Preview */}
      <ActivityConfiguratorModal
        open={activityConfigState.open}
        activityId={activityConfigState.activityId}
        initialType={activityConfigState.initialType}
        initialTab={activityConfigState.initialTab ?? "configure"}
        defaultSubject={subject || "Mathematics"}
        defaultGradeBand={gradeBand || "Grades 6–8"}
        defaultDensityMode={densityMode}
        onClose={() =>
          setActivityConfigState((prev) => ({ ...prev, open: false }))
        }
        onConfirmInsertOrUpdate={handleConfirmActivityModal}
      />

      {/* Live Activity Run Launch, Permissions & Submission Monitor */}
      <ActivityRunMonitorModal
        open={Boolean(activityMonitorObject)}
        boardId={board.id}
        object={activityMonitorObject}
        onClose={() => setActivityMonitorObject(null)}
        onSyncObjectRun={handleSyncObjectRun}
      />

      {/* Floating Draggable LiveKit PiP Strip (connected when live on /boards/:id) */}
      {isLive && liveSession && (
        <BoardLiveKitStrip
          sessionId={liveSession.id}
          userId={currentUserId}
          userDisplayName={currentUserName}
          canPublish={isTeacherOrAdmin}
          endingLive={endingLive}
          onEndLive={isTeacherOrAdmin ? () => setEndLiveConfirmOpen(true) : undefined}
        />
      )}

      {/* End Live Confirmation Modal */}
      {endLiveConfirmOpen && (
        <OverlayPortal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={() => setEndLiveConfirmOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-foreground"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                  <PhoneOff className="h-4 w-4 text-destructive" />
                  End Live Session?
                </h2>
                <button
                  type="button"
                  onClick={() => setEndLiveConfirmOpen(false)}
                  className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                Ending the live session disconnects classroom audio and video for all
                participants and saves your live board changes directly to this
                board&apos;s draft. Any published board versions and source lessons
                remain immutable.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEndLiveConfirmOpen(false)}
                  className="cursor-pointer rounded-xl border border-border px-4 py-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  Keep Teaching
                </button>
                <button
                  type="button"
                  disabled={endingLive}
                  onClick={() => void handleEndLiveConfirmed()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-destructive/50 bg-destructive/20 px-4 py-2 text-xs font-semibold text-destructive hover:bg-destructive/30 disabled:opacity-50"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                  {endingLive ? "Ending…" : "End Live & Save"}
                </button>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}

      {/* Publish Version Modal */}
      {publishOpen && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-foreground">
                  Publish Immutable Version
                </h2>
                <button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  className="rounded-lg p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                Publishing freezes your current {sortedPages.length}-page
                board into immutable version v
                {board.latest_published_version_number + 1}. You can restore any
                published snapshot into your draft at any time.
              </p>
              <label className="mt-4 block space-y-1.5">
                <span className="text-xs font-medium text-foreground">
                  Version Summary (optional)
                </span>
                <textarea
                  rows={3}
                  value={changeSummary}
                  onChange={(e) => setChangeSummary(e.target.value)}
                  placeholder="e.g. Added coordinate graph page and guided practice shapes"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                />
              </label>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => void handlePublish()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-primary/50 bg-primary/20 px-4 py-2 text-xs font-medium text-foreground hover:bg-primary/30 disabled:opacity-50"
                >
                  <UploadCloud className="h-3.5 w-3.5 text-primary" />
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
            <div className="flex h-full w-full max-w-md flex-col border-l border-border bg-card p-5">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-foreground">
                    Version History
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Immutable published snapshots of this whiteboard
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVersionsOpen(false)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto">
                {loadingVersions ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    Loading versions...
                  </p>
                ) : versions.length === 0 ? (
                  <div className="rounded-xl border border-border bg-background p-5 text-center text-xs text-muted-foreground">
                    No published versions yet. Publish your board to create an
                    immutable v1 snapshot.
                  </div>
                ) : (
                  versions.map((ver) => (
                    <div
                      key={ver.id}
                      className="rounded-xl border border-border bg-background p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary">
                          v{ver.version_number}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {new Date(ver.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-foreground">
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
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:border-primary/50 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3 w-3 text-ochre" />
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
            <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-foreground">
                  Whiteboard Details
                </h2>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="rounded-lg p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs text-muted-foreground">Description</span>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => {
                      setDescription(e.target.value);
                      setSaveStatus("dirty");
                    }}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs text-muted-foreground">Subject</span>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        setSaveStatus("dirty");
                      }}
                      placeholder="Mathematics"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-muted-foreground">Grade Band</span>
                    <input
                      type="text"
                      value={gradeBand}
                      onChange={(e) => {
                        setGradeBand(e.target.value);
                        setSaveStatus("dirty");
                      }}
                      placeholder="Grades 6-8"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-xs text-muted-foreground">Age Density</span>
                  <select
                    value={densityMode}
                    onChange={(e) => {
                      setDensityMode(e.target.value as WhiteboardDensityMode);
                      setSaveStatus("dirty");
                    }}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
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
                  className="rounded-xl border border-primary/50 bg-primary/20 px-4 py-2 text-xs font-medium text-foreground hover:bg-primary/30"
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
