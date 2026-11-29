import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Code2,
  Copy,
  EyeOff,
  FilePlus2,
  History,
  ListChecks,
  Loader2,
  Paperclip,
  Redo2,
  RefreshCw,
  Save,
  Send,
  Sigma,
  SlidersHorizontal,
  Table2,
  Trash2,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { AuthApiError, type MeResponse } from "@/lib/auth";
import type { ResourceItem } from "@/lib/resources";
import {
  STAGE_TAG_OPTIONS,
  archiveLesson,
  blockTypeLabel,
  defaultCodeSnippetPayload,
  defaultMathEquationPayload,
  defaultTablePayload,
  defaultTeacherNotePayload,
  defaultWorkedExamplePayload,
  densityModeLabel,
  duplicateLesson,
  emptyRichTextDoc,
  generateStudioId,
  getLesson,
  publishLesson,
  restoreLessonVersion,
  saveLessonDraft,
  unarchiveLesson,
  type BlockType,
  type DensityMode,
  type Lesson,
  type LessonBlock,
  type LessonBlockPayload,
  type LessonDocument,
  type LessonSection,
  type ResourceAttachmentPayload,
  type StageTag,
} from "@/lib/lessons";
import { OutlineSidebar } from "@/components/studio/OutlineSidebar";
import { BlockRenderer } from "@/components/studio/BlockRenderer";
import { ResourcePickerModal } from "@/components/studio/ResourcePickerModal";
import { LessonMetadataInspector } from "@/components/studio/LessonMetadataInspector";
import { PublishVersionDialog } from "@/components/studio/PublishVersionDialog";
import { VersionHistoryDrawer } from "@/components/studio/VersionHistoryDrawer";

interface LessonStudioViewProps {
  me: MeResponse;
}

interface DraftSnapshot {
  lesson: Lesson;
  sections: LessonSection[];
  blocks: LessonBlock[];
}

type SaveState =
  | { status: "idle" }
  | { status: "dirty" }
  | { status: "saving" }
  | { status: "saved"; at: string }
  | { status: "conflict"; message: string }
  | { status: "error"; message: string };

const MAX_UNDO_HISTORY = 50;

function cloneSnapshot(snap: DraftSnapshot): DraftSnapshot {
  return JSON.parse(JSON.stringify(snap)) as DraftSnapshot;
}

function densityCanvasClass(mode: DensityMode): string {
  switch (mode) {
    case "early_learners":
      return "space-y-5 text-[15px] leading-relaxed";
    case "primary":
      return "space-y-4 text-sm leading-relaxed";
    case "high_school":
      return "space-y-3 text-[13px] leading-normal";
    case "middle":
    default:
      return "space-y-3.5 text-sm leading-relaxed";
  }
}

export function LessonStudioView({ me }: LessonStudioViewProps) {
  const { id: lessonId } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const activeMembership =
    me.memberships.find((m) => m.tenant_id === me.active_tenant_id) ?? null;
  const isLearner = activeMembership?.role === "learner";

  const [loadState, setLoadState] = useState<"loading" | "loaded" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);

  const [doc, setDoc] = useState<LessonDocument | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>({ status: "idle" });
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(
    () => typeof window !== "undefined" && window.innerWidth >= 1280,
  );
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [pickerState, setPickerState] = useState<
    | { open: false }
    | { open: true; mode: "add"; sectionId: string }
    | { open: true; mode: "replace"; blockId: string }
  >({ open: false });

  const [undoStack, setUndoStack] = useState<DraftSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<DraftSnapshot[]>([]);

  const docRef = useRef<LessonDocument | null>(null);
  docRef.current = doc;
  const saveTimerRef = useRef<number | null>(null);
  const isSavingRef = useRef(false);

  const loadDocument = useCallback(async () => {
    if (!lessonId || !activeMembership || isLearner) return;
    setLoadState("loading");
    setLoadError(null);
    try {
      const fetched = await getLesson(lessonId);
      setDoc(fetched);
      setUndoStack([]);
      setRedoStack([]);
      setSaveState({ status: "idle" });
      setActiveSectionId((prev) => {
        if (prev && fetched.sections.some((s) => s.id === prev)) return prev;
        const firstRoot =
          fetched.sections
            .filter((s) => !s.parent_section_id)
            .sort((a, b) => a.position - b.position)[0] ?? fetched.sections[0];
        return firstRoot?.id ?? null;
      });
      setLoadState("loaded");
    } catch (err) {
      setLoadState("error");
      setLoadError(err instanceof AuthApiError ? err.message : "Unable to load lesson.");
    }
  }, [lessonId, activeMembership, isLearner]);

  useEffect(() => {
    void loadDocument();
  }, [loadDocument]);

  const performSave = useCallback(async (): Promise<number | null> => {
    const current = docRef.current;
    if (!current || !current.can_edit || isSavingRef.current) {
      return current?.lesson.draft_revision ?? null;
    }

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    isSavingRef.current = true;
    setSaveState({ status: "saving" });

    try {
      const saved = await saveLessonDraft(current.lesson.id, {
        expected_draft_revision: current.lesson.draft_revision,
        title: current.lesson.title,
        description: current.lesson.description,
        subject: current.lesson.subject,
        grade_band: current.lesson.grade_band,
        age_range: current.lesson.age_range,
        topic: current.lesson.topic,
        subtopics: current.lesson.subtopics,
        estimated_duration_minutes: current.lesson.estimated_duration_minutes ?? null,
        density_mode: current.lesson.density_mode,
        instructional_meta: current.lesson.instructional_meta,
        sections: current.sections.map((s) => ({
          id: s.id,
          parent_section_id: s.parent_section_id ?? null,
          title: s.title,
          stage_tag: s.stage_tag ?? null,
          estimated_minutes: s.estimated_minutes ?? null,
          position: s.position,
        })),
        blocks: current.blocks.map((b) => ({
          id: b.id,
          section_id: b.section_id,
          block_type: b.block_type,
          schema_version: b.schema_version || 1,
          position: b.position,
          payload: b.payload,
        })),
      });

      // Preserve any edits made in memory while the save request was in flight,
      // while adopting canonical server revision and hydrated attachment availability.
      setDoc((latest) => {
        if (!latest) return saved;
        return {
          ...latest,
          lesson: {
            ...latest.lesson,
            draft_revision: saved.lesson.draft_revision,
            updated_at: saved.lesson.updated_at,
          },
          resource_availability: saved.resource_availability,
        };
      });

      const timeStr = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      setSaveState({ status: "saved", at: timeStr });
      return saved.lesson.draft_revision;
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 409) {
        setSaveState({ status: "conflict", message: err.message });
      } else {
        setSaveState({
          status: "error",
          message: err instanceof AuthApiError ? err.message : "Autosave failed.",
        });
      }
      return null;
    } finally {
      isSavingRef.current = false;
    }
  }, []);

  const scheduleAutosave = useCallback(() => {
    setSaveState({ status: "dirty" });
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void performSave();
    }, 1200);
  }, [performSave]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const mutateDraft = useCallback(
    (updater: (prev: DraftSnapshot) => DraftSnapshot) => {
      setDoc((prev) => {
        if (!prev || !prev.can_edit) return prev;
        const before = cloneSnapshot({
          lesson: prev.lesson,
          sections: prev.sections,
          blocks: prev.blocks,
        });
        setUndoStack((stack) => [...stack.slice(-(MAX_UNDO_HISTORY - 1)), before]);
        setRedoStack([]);
        const nextSnap = updater(cloneSnapshot(before));
        return {
          ...prev,
          lesson: nextSnap.lesson,
          sections: nextSnap.sections,
          blocks: nextSnap.blocks,
        };
      });
      scheduleAutosave();
    },
    [scheduleAutosave],
  );

  const handleUndo = useCallback(() => {
    const current = docRef.current;
    if (!current || !current.can_edit || undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    const currentSnap = cloneSnapshot({
      lesson: current.lesson,
      sections: current.sections,
      blocks: current.blocks,
    });
    setUndoStack((stack) => stack.slice(0, -1));
    setRedoStack((stack) => [...stack.slice(-(MAX_UNDO_HISTORY - 1)), currentSnap]);
    setDoc((prev) =>
      prev
        ? {
            ...prev,
            lesson: { ...previous.lesson, draft_revision: prev.lesson.draft_revision },
            sections: previous.sections,
            blocks: previous.blocks,
          }
        : prev,
    );
    scheduleAutosave();
  }, [undoStack, scheduleAutosave]);

  const handleRedo = useCallback(() => {
    const current = docRef.current;
    if (!current || !current.can_edit || redoStack.length === 0) return;
    const nextSnap = redoStack[redoStack.length - 1];
    const currentSnap = cloneSnapshot({
      lesson: current.lesson,
      sections: current.sections,
      blocks: current.blocks,
    });
    setRedoStack((stack) => stack.slice(0, -1));
    setUndoStack((stack) => [...stack.slice(-(MAX_UNDO_HISTORY - 1)), currentSnap]);
    setDoc((prev) =>
      prev
        ? {
            ...prev,
            lesson: { ...nextSnap.lesson, draft_revision: prev.lesson.draft_revision },
            sections: nextSnap.sections,
            blocks: nextSnap.blocks,
          }
        : prev,
    );
    scheduleAutosave();
  }, [redoStack, scheduleAutosave]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const target = e.target as HTMLElement | null;
      const insideProseMirror = target?.closest(".ProseMirror") != null;
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        void performSave();
        return;
      }
      if (insideProseMirror) return;
      if (e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.key.toLowerCase() === "z" && e.shiftKey) ||
        e.key.toLowerCase() === "y"
      ) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo, performSave]);

  if (isLearner) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-[#D6C29F]/30 bg-[#181F1A]/84 p-6 backdrop-blur-md">
        <h1 className="font-display text-xl font-semibold text-[#F3F0E8]">
          Teacher &amp; Admin Studio Only
        </h1>
        <p className="mt-2 text-sm text-[#A6B0A8]">
          Lesson Studio authoring is restricted to teachers and organization admins.
        </p>
      </section>
    );
  }

  if (loadState === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
        Opening Lesson Studio...
      </div>
    );
  }

  if (loadState === "error" || !doc) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-6 text-center backdrop-blur-md">
        <p role="alert" className="text-sm text-[#F4C2C2]">
          {loadError ?? "Lesson could not be loaded."}
        </p>
        <Link
          to="/lessons"
          className="mt-4 inline-flex min-h-9 items-center justify-center rounded-xl bg-[#8FAF94] px-4 py-1.5 text-xs font-semibold text-[#101411]"
        >
          Back to Lessons
        </Link>
      </div>
    );
  }

  const activeSection =
    doc.sections.find((s) => s.id === activeSectionId) ?? doc.sections[0] ?? null;

  const activeSectionBlocks = activeSection
    ? doc.blocks
        .filter((b) => b.section_id === activeSection.id)
        .sort((a, b) => a.position - b.position)
    : [];

  const handleAddRootSection = () => {
    const newId = generateStudioId();
    const newBlockId = generateStudioId();
    mutateDraft((prev) => {
      const rootCount = prev.sections.filter((s) => !s.parent_section_id).length;
      return {
        ...prev,
        sections: [
          ...prev.sections,
          {
            id: newId,
            parent_section_id: null,
            title: `Section ${rootCount + 1}`,
            stage_tag: null,
            estimated_minutes: null,
            position: rootCount,
          },
        ],
        blocks: [
          ...prev.blocks,
          {
            id: newBlockId,
            section_id: newId,
            block_type: "rich_text",
            schema_version: 1,
            position: 0,
            payload: emptyRichTextDoc(),
          },
        ],
      };
    });
    setActiveSectionId(newId);
  };

  const handleAddSubsection = (parentSectionId: string) => {
    const newId = generateStudioId();
    const newBlockId = generateStudioId();
    mutateDraft((prev) => {
      const childCount = prev.sections.filter(
        (s) => s.parent_section_id === parentSectionId,
      ).length;
      return {
        ...prev,
        sections: [
          ...prev.sections,
          {
            id: newId,
            parent_section_id: parentSectionId,
            title: `Step ${childCount + 1}`,
            stage_tag: null,
            estimated_minutes: null,
            position: childCount,
          },
        ],
        blocks: [
          ...prev.blocks,
          {
            id: newBlockId,
            section_id: newId,
            block_type: "rich_text",
            schema_version: 1,
            position: 0,
            payload: emptyRichTextDoc(),
          },
        ],
      };
    });
    setActiveSectionId(newId);
  };

  const handleMoveSection = (sectionId: string, direction: "up" | "down") => {
    mutateDraft((prev) => {
      const target = prev.sections.find((s) => s.id === sectionId);
      if (!target) return prev;
      const siblings = prev.sections
        .filter((s) => (s.parent_section_id ?? null) === (target.parent_section_id ?? null))
        .sort((a, b) => a.position - b.position);
      const idx = siblings.findIndex((s) => s.id === sectionId);
      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return prev;

      const reordered = [...siblings];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(swapIdx, 0, moved);
      const posById = new Map(reordered.map((s, i) => [s.id, i]));

      return {
        ...prev,
        sections: prev.sections.map((s) =>
          posById.has(s.id) ? { ...s, position: posById.get(s.id)! } : s,
        ),
      };
    });
  };

  const handleDeleteSection = (sectionId: string) => {
    mutateDraft((prev) => {
      const removedIds = new Set<string>([sectionId]);
      for (const s of prev.sections) {
        if (s.parent_section_id === sectionId) {
          removedIds.add(s.id);
        }
      }
      const nextSections = prev.sections.filter((s) => !removedIds.has(s.id));
      const nextBlocks = prev.blocks.filter((b) => !removedIds.has(b.section_id));
      return {
        ...prev,
        sections: nextSections,
        blocks: nextBlocks,
      };
    });
    if (activeSectionId === sectionId) {
      const remaining = doc.sections.find(
        (s) => s.id !== sectionId && s.parent_section_id !== sectionId,
      );
      setActiveSectionId(remaining?.id ?? null);
    }
  };

  const handleUpdateSection = (sectionId: string, patch: Partial<LessonSection>) => {
    mutateDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === sectionId ? { ...s, ...patch } : s)),
    }));
  };

  const handleAddBlock = (sectionId: string, blockType: Exclude<BlockType, "resource_attachment">) => {
    let payload: LessonBlockPayload;
    switch (blockType) {
      case "math_equation":
        payload = defaultMathEquationPayload();
        break;
      case "code_snippet":
        payload = defaultCodeSnippetPayload();
        break;
      case "table":
        payload = defaultTablePayload();
        break;
      case "worked_example":
        payload = defaultWorkedExamplePayload();
        break;
      case "teacher_note":
        payload = defaultTeacherNotePayload();
        break;
      case "rich_text":
      default:
        payload = emptyRichTextDoc();
        break;
    }

    mutateDraft((prev) => {
      const count = prev.blocks.filter((b) => b.section_id === sectionId).length;
      return {
        ...prev,
        blocks: [
          ...prev.blocks,
          {
            id: generateStudioId(),
            section_id: sectionId,
            block_type: blockType,
            schema_version: 1,
            position: count,
            payload,
          },
        ],
      };
    });
  };

  const handleSelectResourceFromPicker = (resource: ResourceItem) => {
    if (!pickerState.open) return;
    const attachmentPayload: ResourceAttachmentPayload = {
      resource_id: resource.id,
      caption: "",
      presentation_cue: "",
      filename: resource.filename,
      content_type: resource.content_type,
      size_bytes: resource.size_bytes,
    };

    // Optimistically record availability for immediate card rendering
    setDoc((prev) =>
      prev
        ? {
            ...prev,
            resource_availability: {
              ...prev.resource_availability,
              [resource.id]: {
                id: resource.id,
                filename: resource.filename,
                content_type: resource.content_type,
                size_bytes: resource.size_bytes,
                malware_scan_status: resource.malware_scan_status,
                available: true,
              },
            },
          }
        : prev,
    );

    if (pickerState.mode === "add") {
      const secId = pickerState.sectionId;
      mutateDraft((prev) => {
        const count = prev.blocks.filter((b) => b.section_id === secId).length;
        return {
          ...prev,
          blocks: [
            ...prev.blocks,
            {
              id: generateStudioId(),
              section_id: secId,
              block_type: "resource_attachment",
              schema_version: 1,
              position: count,
              payload: attachmentPayload,
            },
          ],
        };
      });
    } else {
      const targetBlockId = pickerState.blockId;
      mutateDraft((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) => {
          if (b.id !== targetBlockId) return b;
          const old = b.payload as ResourceAttachmentPayload;
          return {
            ...b,
            payload: {
              ...attachmentPayload,
              caption: old.caption ?? "",
              presentation_cue: old.presentation_cue ?? "",
            },
          };
        }),
      }));
    }
  };

  const handleUpdateBlockPayload = (blockId: string, payload: LessonBlockPayload) => {
    mutateDraft((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => (b.id === blockId ? { ...b, payload } : b)),
    }));
  };

  const handleMoveBlock = (blockId: string, direction: "up" | "down") => {
    mutateDraft((prev) => {
      const target = prev.blocks.find((b) => b.id === blockId);
      if (!target) return prev;
      const sectionBlocks = prev.blocks
        .filter((b) => b.section_id === target.section_id)
        .sort((a, b) => a.position - b.position);
      const idx = sectionBlocks.findIndex((b) => b.id === blockId);
      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= sectionBlocks.length) return prev;

      const reordered = [...sectionBlocks];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(swapIdx, 0, moved);
      const posById = new Map(reordered.map((b, i) => [b.id, i]));

      return {
        ...prev,
        blocks: prev.blocks.map((b) =>
          posById.has(b.id) ? { ...b, position: posById.get(b.id)! } : b,
        ),
      };
    });
  };

  const handleDuplicateBlock = (blockId: string) => {
    mutateDraft((prev) => {
      const target = prev.blocks.find((b) => b.id === blockId);
      if (!target) return prev;
      const sectionBlocks = prev.blocks
        .filter((b) => b.section_id === target.section_id)
        .sort((a, b) => a.position - b.position);
      const idx = sectionBlocks.findIndex((b) => b.id === blockId);
      const copy: LessonBlock = {
        ...JSON.parse(JSON.stringify(target)),
        id: generateStudioId(),
      };
      const nextSectionBlocks = [...sectionBlocks];
      nextSectionBlocks.splice(idx + 1, 0, copy);
      const normalized = nextSectionBlocks.map((b, i) => ({ ...b, position: i }));
      const otherBlocks = prev.blocks.filter((b) => b.section_id !== target.section_id);
      return {
        ...prev,
        blocks: [...otherBlocks, ...normalized],
      };
    });
  };

  const handleDeleteBlock = (blockId: string) => {
    mutateDraft((prev) => {
      const target = prev.blocks.find((b) => b.id === blockId);
      if (!target) return prev;
      const remainingSectionBlocks = prev.blocks
        .filter((b) => b.section_id === target.section_id && b.id !== blockId)
        .sort((a, b) => a.position - b.position)
        .map((b, i) => ({ ...b, position: i }));
      const otherBlocks = prev.blocks.filter((b) => b.section_id !== target.section_id);
      return {
        ...prev,
        blocks: [...otherBlocks, ...remainingSectionBlocks],
      };
    });
  };

  const handleDuplicateCurrentLesson = async () => {
    try {
      const copied = await duplicateLesson(doc.lesson.id);
      toast.success(`Duplicated "${doc.lesson.title}"`);
      navigate(`/lessons/${copied.lesson.id}`);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to duplicate lesson.");
    }
  };

  const handleToggleArchive = async () => {
    try {
      const res =
        doc.lesson.status === "archived"
          ? await unarchiveLesson(doc.lesson.id)
          : await archiveLesson(doc.lesson.id);
      setDoc((prev) => (prev ? { ...prev, lesson: res.lesson } : prev));
      toast.success(
        res.lesson.status === "archived" ? "Lesson archived" : "Lesson restored to active",
      );
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to update archive state.");
    }
  };

  const handleConfirmPublish = async (changeSummary: string) => {
    setPublishing(true);
    try {
      let revision = doc.lesson.draft_revision;
      if (saveState.status === "dirty" || saveState.status === "error") {
        const savedRev = await performSave();
        if (savedRev === null) {
          toast.error("Please resolve save issues before publishing.");
          return;
        }
        revision = savedRev;
      }

      const res = await publishLesson(doc.lesson.id, {
        expected_draft_revision: revision,
        change_summary: changeSummary,
      });
      setDoc((prev) => (prev ? { ...prev, lesson: res.lesson } : prev));
      setPublishOpen(false);
      toast.success(`Published Version v${res.version.version_number}`, {
        description: "Immutable snapshot saved and ready for classroom delivery.",
      });
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to publish lesson.");
    } finally {
      setPublishing(false);
    }
  };

  const handleRestoreVersion = async (versionNumber: number) => {
    try {
      const restored = await restoreLessonVersion(
        doc.lesson.id,
        versionNumber,
        doc.lesson.draft_revision,
      );
      setDoc(restored);
      setUndoStack([]);
      setRedoStack([]);
      setSaveState({ status: "idle" });
      const firstRoot =
        restored.sections
          .filter((s) => !s.parent_section_id)
          .sort((a, b) => a.position - b.position)[0] ?? restored.sections[0];
      setActiveSectionId(firstRoot?.id ?? null);
      toast.success(`Restored v${versionNumber} into draft`, {
        description: "Published versions remain immutable.",
      });
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to restore version.");
      throw err;
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Studio Toolbar */}
      <header className="flex flex-col gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/88 p-3.5 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Link
            to="/lessons"
            aria-label="Back to Lessons"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/70 text-[#A6B0A8] transition-colors hover:border-[#8FAF94]/45 hover:text-[#F3F0E8]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>

          <div className="min-w-0 flex-1">
            <input
              type="text"
              aria-label="Lesson title"
              disabled={!doc.can_edit}
              value={doc.lesson.title}
              onChange={(e) =>
                mutateDraft((prev) => ({
                  ...prev,
                  lesson: { ...prev.lesson, title: e.target.value },
                }))
              }
              className="w-full truncate bg-transparent font-display text-lg font-semibold text-[#F3F0E8] focus-visible:outline-none disabled:opacity-90"
            />
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#A6B0A8]">
              <span className="capitalize">{doc.lesson.status}</span>
              {doc.lesson.latest_published_version_number > 0 && (
                <span className="rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/14 px-2 py-0.5 text-[10px] font-semibold text-[#8FAF94]">
                  v{doc.lesson.latest_published_version_number}
                </span>
              )}
              <span>·</span>
              <span>Rev {doc.lesson.draft_revision}</span>
              <span>·</span>
              <span>{densityModeLabel(doc.lesson.density_mode)}</span>
              {doc.lesson.subject && (
                <>
                  <span>·</span>
                  <span className="text-[#D6C29F]">{doc.lesson.subject}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Explicit Save State Pill */}
          <div role="status" className="text-xs">
            {saveState.status === "saving" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F3F0E8]/14 bg-[#101411]/75 px-2.5 py-1 text-[#A6B0A8]">
                <Loader2 className="h-3 w-3 animate-spin text-[#8FAF94]" aria-hidden="true" />
                Saving...
              </span>
            )}
            {saveState.status === "dirty" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D6C29F]/30 bg-[#D6C29F]/10 px-2.5 py-1 text-[#D6C29F]">
                Unsaved changes
              </span>
            )}
            {saveState.status === "saved" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-2.5 py-1 text-[#8FAF94]">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Saved {saveState.at}
              </span>
            )}
            {saveState.status === "conflict" && (
              <button
                type="button"
                onClick={() => void loadDocument()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#D97373]/45 bg-[#D97373]/16 px-2.5 py-1 text-[#F4C2C2] hover:bg-[#D97373]/24"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Conflict — Reload
              </button>
            )}
            {saveState.status === "error" && (
              <button
                type="button"
                onClick={() => void performSave()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#D97373]/45 bg-[#D97373]/16 px-2.5 py-1 text-[#F4C2C2] hover:bg-[#D97373]/24"
              >
                <AlertCircle className="h-3 w-3" aria-hidden="true" />
                Retry save
              </button>
            )}
          </div>

          {doc.can_edit && (
            <>
              <div className="flex items-center gap-1 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/70 p-0.5">
                <button
                  type="button"
                  title="Undo (Ctrl+Z)"
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#E3E1D8] hover:bg-[#222B24] disabled:opacity-35"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Redo (Ctrl+Shift+Z)"
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#E3E1D8] hover:bg-[#222B24] disabled:opacity-35"
                >
                  <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => void performSave()}
                disabled={saveState.status === "saving"}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#8FAF94]/40 bg-[#8FAF94]/14 px-3 py-1.5 text-xs font-semibold text-[#8FAF94] hover:bg-[#8FAF94]/24 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Save
              </button>

              <button
                type="button"
                onClick={() => setPublishOpen(true)}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-[#8FAF94] px-3 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8]"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Publish
              </button>
            </>
          )}

          {doc.lesson.latest_published_version_number > 0 && (
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F3F0E8]/16 bg-[#222B24] px-3 py-1.5 text-xs font-medium text-[#F3F0E8] hover:border-[#8FAF94]/45"
            >
              <History className="h-3.5 w-3.5 text-[#D6C29F]" aria-hidden="true" />
              Versions ({doc.lesson.latest_published_version_number})
            </button>
          )}

          <button
            type="button"
            aria-pressed={inspectorOpen}
            onClick={() => setInspectorOpen((prev) => !prev)}
            className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
              inspectorOpen
                ? "border-[#8FAF94]/50 bg-[#8FAF94]/16 text-[#F3F0E8]"
                : "border-[#F3F0E8]/16 bg-[#222B24] text-[#F3F0E8] hover:border-[#8FAF94]/45"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
            Inspector
          </button>

          <button
            type="button"
            onClick={() => void handleDuplicateCurrentLesson()}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/75 px-2.5 py-1.5 text-xs font-medium text-[#A6B0A8] hover:border-[#F3F0E8]/26 hover:text-[#F3F0E8]"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Duplicate
          </button>

          {doc.can_edit && (
            <button
              type="button"
              onClick={() => void handleToggleArchive()}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F3F0E8]/14 bg-[#101411]/75 px-2.5 py-1.5 text-xs font-medium text-[#A6B0A8] hover:border-[#D6C29F]/40 hover:text-[#D6C29F]"
            >
              {doc.lesson.status === "archived" ? (
                <>
                  <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                  Restore
                </>
              ) : (
                <>
                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                  Archive
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {!doc.can_edit && (
        <div
          role="status"
          className="rounded-xl border border-[#D6C29F]/30 bg-[#181F1A]/86 px-4 py-2.5 text-xs text-[#D6C29F]"
        >
          You are viewing another teacher&apos;s lesson in read-only mode. Click{" "}
          <strong className="text-[#F3F0E8]">Duplicate</strong> to create your own editable copy.
        </div>
      )}

      {saveState.status === "conflict" && (
        <div
          role="alert"
          className="rounded-xl border border-[#D97373]/40 bg-[#181F1A]/90 px-4 py-2.5 text-xs text-[#F4C2C2]"
        >
          {saveState.message}
        </div>
      )}

      {/* Studio Workspace Grid (Left Outline + Center Editor + Optional Docked Right Inspector on xl+) */}
      <div
        className={`grid gap-4 ${
          inspectorOpen
            ? "lg:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)_330px]"
            : "lg:grid-cols-[260px_minmax(0,1fr)]"
        }`}
      >
        <div className="lg:sticky lg:top-24 lg:max-h-[calc(100vh-7.5rem)]">
          <OutlineSidebar
            sections={doc.sections}
            blocks={doc.blocks}
            activeSectionId={activeSection?.id ?? null}
            editable={doc.can_edit}
            onSelectSection={setActiveSectionId}
            onAddRootSection={handleAddRootSection}
            onAddSubsection={handleAddSubsection}
            onMoveSection={handleMoveSection}
            onDeleteSection={handleDeleteSection}
          />
        </div>

        <section
          aria-label="Active section editor"
          className="min-h-[65vh] rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/86 p-5 backdrop-blur-md sm:p-6"
        >
          {!activeSection ? (
            <div className="py-16 text-center">
              <p className="text-sm text-[#A6B0A8]">No section selected.</p>
              {doc.can_edit && (
                <button
                  type="button"
                  onClick={handleAddRootSection}
                  className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411]"
                >
                  Add First Section
                </button>
              )}
            </div>
          ) : (
            <div className={densityCanvasClass(doc.lesson.density_mode)}>
              {/* Section Header Controls */}
              <div className="flex flex-col gap-3 border-b border-[#F3F0E8]/10 pb-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-[#8FAF94]">
                    {activeSection.parent_section_id ? "Subsection / Step" : "Section"}
                  </span>
                  <input
                    type="text"
                    aria-label="Section title"
                    disabled={!doc.can_edit}
                    value={activeSection.title}
                    onChange={(e) =>
                      handleUpdateSection(activeSection.id, { title: e.target.value })
                    }
                    className="mt-1 w-full bg-transparent font-display text-xl font-semibold text-[#F3F0E8] focus-visible:outline-none disabled:opacity-90"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Instructional stage"
                    disabled={!doc.can_edit}
                    value={activeSection.stage_tag ?? ""}
                    onChange={(e) =>
                      handleUpdateSection(activeSection.id, {
                        stage_tag: (e.target.value || null) as StageTag | null,
                      })
                    }
                    className="min-h-8 rounded-lg border border-[#F3F0E8]/14 bg-[#101411]/85 px-2.5 py-1 text-xs text-[#E3E1D8] focus-visible:border-[#8FAF94] focus-visible:outline-none disabled:opacity-65"
                  >
                    <option value="">Stage tag (optional)</option>
                    {STAGE_TAG_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1 rounded-lg border border-[#F3F0E8]/14 bg-[#101411]/85 px-2 py-1">
                    <input
                      type="number"
                      aria-label="Section duration minutes"
                      min={0}
                      max={600}
                      disabled={!doc.can_edit}
                      value={activeSection.estimated_minutes ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        handleUpdateSection(activeSection.id, {
                          estimated_minutes: raw === "" ? null : Math.max(0, Number(raw)),
                        });
                      }}
                      placeholder="0"
                      className="w-12 bg-transparent text-right text-xs text-[#F3F0E8] focus-visible:outline-none disabled:opacity-65"
                    />
                    <span className="text-[11px] text-[#7E8A80]">min</span>
                  </div>
                </div>
              </div>

              {/* Typed Content Blocks */}
              <div className="space-y-4">
                {activeSectionBlocks.length === 0 && (
                  <div className="rounded-xl border border-dashed border-[#F3F0E8]/14 bg-[#101411]/45 px-4 py-8 text-center text-xs text-[#A6B0A8]">
                    This section has no content blocks yet. Add rich text or attach a Resource
                    Library file below.
                  </div>
                )}

                {activeSectionBlocks.map((block, idx) => (
                  <div
                    key={block.id}
                    className="group relative rounded-2xl border border-[#F3F0E8]/10 bg-[#141A16]/75 p-3"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wider ${
                          block.block_type === "teacher_note"
                            ? "text-[#D6C29F]"
                            : "text-[#A6B0A8]"
                        }`}
                      >
                        {blockTypeLabel(block.block_type)}
                      </span>

                      {doc.can_edit && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            title="Move block up"
                            disabled={idx === 0}
                            onClick={() => handleMoveBlock(block.id, "up")}
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#A6B0A8] hover:bg-[#222B24] disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="Move block down"
                            disabled={idx === activeSectionBlocks.length - 1}
                            onClick={() => handleMoveBlock(block.id, "down")}
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#A6B0A8] hover:bg-[#222B24] disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="Duplicate block"
                            onClick={() => handleDuplicateBlock(block.id)}
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#A6B0A8] hover:bg-[#222B24]"
                          >
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="Delete block"
                            onClick={() => handleDeleteBlock(block.id)}
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#F4C2C2] hover:bg-[#D97373]/18"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>

                    <BlockRenderer
                      block={block}
                      editable={doc.can_edit}
                      resourceAvailability={doc.resource_availability}
                      onChangePayload={(next) => handleUpdateBlockPayload(block.id, next)}
                      onReplaceAttachment={() =>
                        setPickerState({ open: true, mode: "replace", blockId: block.id })
                      }
                    />
                  </div>
                ))}
              </div>

              {/* Add Block Bar */}
              {doc.can_edit && (
                <div className="space-y-2 border-t border-[#F3F0E8]/10 pt-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#7E8A80]">
                    Insert Content Block
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAddBlock(activeSection.id, "rich_text")}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-3 py-1.5 text-xs font-medium text-[#8FAF94] hover:bg-[#8FAF94]/22"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Rich Text
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddBlock(activeSection.id, "math_equation")}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/75 px-3 py-1.5 text-xs font-medium text-[#E3E1D8] hover:border-[#8FAF94]/45 hover:text-[#8FAF94]"
                    >
                      <Sigma className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
                      Math (KaTeX)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddBlock(activeSection.id, "code_snippet")}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/75 px-3 py-1.5 text-xs font-medium text-[#E3E1D8] hover:border-[#8FAF94]/45 hover:text-[#8FAF94]"
                    >
                      <Code2 className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
                      Code
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddBlock(activeSection.id, "table")}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/75 px-3 py-1.5 text-xs font-medium text-[#E3E1D8] hover:border-[#8FAF94]/45 hover:text-[#8FAF94]"
                    >
                      <Table2 className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
                      Table
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddBlock(activeSection.id, "worked_example")}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/75 px-3 py-1.5 text-xs font-medium text-[#E3E1D8] hover:border-[#8FAF94]/45 hover:text-[#8FAF94]"
                    >
                      <ListChecks className="h-3.5 w-3.5 text-[#8FAF94]" aria-hidden="true" />
                      Worked Example
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddBlock(activeSection.id, "teacher_note")}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#D6C29F]/35 bg-[#D6C29F]/10 px-3 py-1.5 text-xs font-medium text-[#D6C29F] hover:bg-[#D6C29F]/20"
                    >
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Teacher Note
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPickerState({ open: true, mode: "add", sectionId: activeSection.id })
                      }
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[#D6C29F]/35 bg-[#D6C29F]/10 px-3 py-1.5 text-xs font-medium text-[#D6C29F] hover:bg-[#D6C29F]/20"
                    >
                      <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                      Attach File
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <LessonMetadataInspector
          open={inspectorOpen}
          lesson={doc.lesson}
          editable={doc.can_edit}
          onClose={() => setInspectorOpen(false)}
          onChangeLesson={(patch) =>
            mutateDraft((prev) => ({
              ...prev,
              lesson: { ...prev.lesson, ...patch },
            }))
          }
          onFlushSave={() => void performSave()}
        />
      </div>

      <ResourcePickerModal
        open={pickerState.open}
        onClose={() => setPickerState({ open: false })}
        onSelect={handleSelectResourceFromPicker}
      />

      <PublishVersionDialog
        open={publishOpen}
        nextVersionNumber={doc.lesson.latest_published_version_number + 1}
        lessonTitle={doc.lesson.title}
        publishing={publishing}
        onClose={() => setPublishOpen(false)}
        onConfirmPublish={handleConfirmPublish}
      />

      <VersionHistoryDrawer
        open={historyOpen}
        lessonId={doc.lesson.id}
        canEdit={doc.can_edit}
        onClose={() => setHistoryOpen(false)}
        onRestoreVersion={handleRestoreVersion}
      />
    </div>
  );
}
