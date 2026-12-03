import type {
  ActivityRefPayload,
  CodeSnippetPayload,
  LessonBlock,
  LessonSection,
  LessonSnapshot,
  LessonVersionDetail,
  MathEquationPayload,
  ResourceAttachmentPayload,
  ResourceRefInfo,
  TablePayload,
  TeacherNotePayload,
  TiptapJSONDoc,
  WhiteboardRefPayload,
  WorkedExamplePayload,
} from "@/lib/lessons";
import { generateKeyBetween } from "@/whiteboard/core/fractionalIndex";
import {
  createUuid,
  defaultObjectPermissions,
  DEFAULT_PAGE_HEIGHT,
  DEFAULT_PAGE_WIDTH,
  type ActivityObjectPayload,
  type DiagramNodePayload,
  type ResourceObjectPayload,
  type TextPayload,
  type WhiteboardMathEquationPayload,
  type WhiteboardObject,
  type WhiteboardPage,
  type WhiteboardTheme,
} from "@/whiteboard/core/schema";

interface TiptapNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: TiptapNode[];
}

/**
 * Extracts readable, structured plain text (headings, paragraphs, bullet/ordered lists)
 * from TutorGrid's Tiptap/ProseMirror JSON doc without HTML injection.
 */
export function extractPlainTextFromTiptap(doc?: TiptapJSONDoc | null): string {
  if (!doc || !Array.isArray(doc.content)) return "";
  const lines: string[] = [];

  const collectInline = (nodes?: TiptapNode[]): string => {
    if (!nodes) return "";
    let out = "";
    for (const n of nodes) {
      if (n.type === "text" && typeof n.text === "string") {
        out += n.text;
      } else if (n.type === "hardBreak") {
        out += "\n";
      } else if (n.content) {
        out += collectInline(n.content);
      }
    }
    return out;
  };

  const walk = (nodes: TiptapNode[]) => {
    for (const node of nodes) {
      switch (node.type) {
        case "heading": {
          const text = collectInline(node.content).trim();
          if (text) lines.push(text);
          break;
        }
        case "paragraph": {
          const text = collectInline(node.content).trim();
          if (text) lines.push(text);
          break;
        }
        case "bulletList": {
          for (const item of node.content ?? []) {
            const text = collectInline(item.content).trim();
            if (text) lines.push(`• ${text}`);
          }
          break;
        }
        case "orderedList": {
          let num = 1;
          for (const item of node.content ?? []) {
            const text = collectInline(item.content).trim();
            if (text) {
              lines.push(`${num}. ${text}`);
              num++;
            }
          }
          break;
        }
        case "blockquote": {
          const text = collectInline(node.content).trim();
          if (text) lines.push(`“${text}”`);
          break;
        }
        default: {
          if (node.content) walk(node.content);
        }
      }
    }
  };

  walk(doc.content as TiptapNode[]);
  return lines.join("\n\n").trim();
}

function estimateTextHeight(text: string, width: number, fontSize: number): number {
  const charsPerLine = Math.max(18, Math.floor((width - 28) / (fontSize * 0.56)));
  let totalLines = 0;
  for (const para of text.split("\n")) {
    totalLines += Math.max(1, Math.ceil(para.length / charsPerLine));
  }
  return Math.max(64, Math.min(540, totalLines * Math.round(fontSize * 1.42) + 28));
}

function formatTableCardText(payload: TablePayload): string {
  const cols = payload.headers.length;
  const colWidths = Array.from({ length: cols }, (_, c) => {
    const headerLen = (payload.headers[c] || "").length;
    const maxRowLen = Math.max(
      0,
      ...(payload.rows ?? []).map((r) => (r[c] || "").length),
    );
    return Math.min(22, Math.max(6, headerLen, maxRowLen));
  });

  const pad = (val: string, w: number) =>
    val.length > w ? `${val.slice(0, w - 1)}…` : val.padEnd(w, " ");

  const headerLine = payload.headers
    .map((h, c) => pad(h || `Col ${c + 1}`, colWidths[c]))
    .join(" | ");
  const divider = colWidths.map((w) => "─".repeat(w)).join("─┼─");
  const bodyLines = (payload.rows ?? []).map((r) =>
    colWidths.map((w, c) => pad(r[c] || "", w)).join(" | "),
  );

  const lines = [
    ...(payload.caption ? [`Table: ${payload.caption}`, ""] : []),
    headerLine,
    divider,
    ...bodyLines,
  ];
  return lines.join("\n");
}

function formatStageTag(tag?: string | null): string {
  if (!tag) return "";
  return tag
    .split("_")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

/**
 * Converts a single published Lesson Studio block into one or more canonical
 * editable whiteboard-core objects positioned cleanly at (x, y).
 *
 * - `math_equation` -> editable KaTeX object (`trust: false`)
 * - `worked_example` -> structured Prompt card + numbered Steps (+ KaTeX equations) + Final Answer
 * - `resource_attachment` -> read-only `resource_object` card (strictly honors Rule 6)
 * - `teacher_note` -> Teacher-Only sticky card (`permissions.teacher_only = true`)
 */
export function convertLessonBlockToWhiteboardObjects(
  block: LessonBlock,
  x: number,
  y: number,
  lastOrderKey: string | null,
  resourceAvailability: Record<string, ResourceRefInfo> = {},
): { objects: WhiteboardObject[]; nextY: number; lastKey: string | null } {
  const objects: WhiteboardObject[] = [];
  let cursorKey = lastOrderKey;
  let curY = y;
  const colWidth = 640;

  const pushObj = (obj: Omit<WhiteboardObject, "order_key">) => {
    cursorKey = generateKeyBetween(cursorKey, null);
    objects.push({ ...obj, order_key: cursorKey });
  };

  switch (block.block_type) {
    case "rich_text": {
      const plain =
        extractPlainTextFromTiptap(block.payload as TiptapJSONDoc) ||
        "Lesson notes";
      const h = estimateTextHeight(plain, colWidth, 18);
      pushObj({
        id: createUuid(),
        type: "text",
        x,
        y: curY,
        width: colWidth,
        height: h,
        rotation: 0,
        opacity: 1,
        locked: false,
        style_mode: "clean",
        permissions: defaultObjectPermissions(),
        payload: {
          text: plain,
          font_family: "Inter",
          font_size: 18,
          font_weight: "normal",
          font_style: "normal",
          text_decoration: "none",
          text_align: "left",
          color: "#F3F0E8",
          background_color: "rgba(24, 31, 26, 0.78)",
          padding: 16,
        } satisfies TextPayload,
      });
      curY += h + 22;
      break;
    }

    case "math_equation": {
      const p = block.payload as MathEquationPayload;
      const h = 112;
      pushObj({
        id: createUuid(),
        type: "math_equation",
        x,
        y: curY,
        width: 440,
        height: h,
        rotation: 0,
        opacity: 1,
        locked: false,
        style_mode: "clean",
        permissions: defaultObjectPermissions(),
        payload: {
          latex: p.latex || "y = mx + b",
          display_mode: p.display_mode || "block",
          font_size: 28,
          color: "#F3F0E8",
          background_color: "rgba(24, 31, 26, 0.9)",
          caption: p.caption || "",
        } satisfies WhiteboardMathEquationPayload,
      });
      curY += h + 22;
      break;
    }

    case "worked_example": {
      const p = block.payload as WorkedExamplePayload;
      if (p.prompt) {
        const promptH = estimateTextHeight(`Worked Example: ${p.prompt}`, colWidth, 18);
        pushObj({
          id: createUuid(),
          type: "diagram_node",
          x,
          y: curY,
          width: colWidth,
          height: Math.max(76, promptH),
          rotation: 0,
          opacity: 1,
          locked: false,
          style_mode: "clean",
          permissions: defaultObjectPermissions(),
          payload: {
            node_kind: "callout",
            title: "Worked Example",
            subtitle: p.prompt,
            fill: "rgba(24, 31, 26, 0.92)",
            stroke: "#8FAF94",
            text_color: "#F3F0E8",
            font_family: "Fredoka",
            font_weight: "bold",
          } satisfies DiagramNodePayload,
        });
        curY += Math.max(76, promptH) + 14;
      }

      for (const [idx, step] of (p.steps ?? []).entries()) {
        const stepTitle = step.label || `Step ${idx + 1}`;
        const stepText = step.explanation
          ? `${stepTitle}: ${step.explanation}`
          : stepTitle;
        const stepH = estimateTextHeight(stepText, colWidth - 24, 16);
        pushObj({
          id: createUuid(),
          type: "text",
          x: x + 20,
          y: curY,
          width: colWidth - 20,
          height: stepH,
          rotation: 0,
          opacity: 1,
          locked: false,
          style_mode: "clean",
          permissions: defaultObjectPermissions(),
          payload: {
            text: stepText,
            font_family: "Inter",
            font_size: 16,
            font_weight: "medium",
            font_style: "normal",
            text_decoration: "none",
            text_align: "left",
            color: "#F3F0E8",
            background_color: "rgba(24, 31, 26, 0.72)",
            padding: 12,
          } satisfies TextPayload,
        });
        curY += stepH + 10;

        if (step.latex?.trim()) {
          pushObj({
            id: createUuid(),
            type: "math_equation",
            x: x + 32,
            y: curY,
            width: 380,
            height: 86,
            rotation: 0,
            opacity: 1,
            locked: false,
            style_mode: "clean",
            permissions: defaultObjectPermissions(),
            payload: {
              latex: step.latex.trim(),
              display_mode: "block",
              font_size: 24,
              color: "#D6C29F",
              background_color: "rgba(16, 20, 17, 0.85)",
              caption: "",
            } satisfies WhiteboardMathEquationPayload,
          });
          curY += 98;
        }
      }

      if (p.final_answer?.trim()) {
        pushObj({
          id: createUuid(),
          type: "diagram_node",
          x: x + 20,
          y: curY,
          width: Math.min(460, colWidth - 20),
          height: 68,
          rotation: 0,
          opacity: 1,
          locked: false,
          style_mode: "clean",
          permissions: defaultObjectPermissions(),
          payload: {
            node_kind: "start_end",
            title: `Answer: ${p.final_answer.trim()}`,
            subtitle: "",
            fill: "rgba(143, 175, 148, 0.22)",
            stroke: "#8FAF94",
            text_color: "#F3F0E8",
            font_weight: "bold",
          } satisfies DiagramNodePayload,
        });
        curY += 84;
      }
      curY += 12;
      break;
    }

    case "code_snippet": {
      const p = block.payload as CodeSnippetPayload;
      const header = `// ${p.language || "code"}${p.filename ? ` · ${p.filename}` : ""}`;
      const body = `${header}\n${p.code || ""}`;
      const h = estimateTextHeight(body, colWidth, 14);
      pushObj({
        id: createUuid(),
        type: "text",
        x,
        y: curY,
        width: colWidth,
        height: h,
        rotation: 0,
        opacity: 1,
        locked: false,
        style_mode: "clean",
        permissions: defaultObjectPermissions(),
        payload: {
          text: body,
          font_family: "JetBrains Mono",
          font_size: 14,
          font_weight: "normal",
          font_style: "normal",
          text_decoration: "none",
          text_align: "left",
          color: "#C9E4CE",
          background_color: "rgba(12, 16, 13, 0.94)",
          padding: 16,
        } satisfies TextPayload,
      });
      curY += h + 22;
      break;
    }

    case "table": {
      const p = block.payload as TablePayload;
      const formatted = formatTableCardText(p);
      const h = estimateTextHeight(formatted, colWidth, 14);
      pushObj({
        id: createUuid(),
        type: "text",
        x,
        y: curY,
        width: colWidth,
        height: h,
        rotation: 0,
        opacity: 1,
        locked: false,
        style_mode: "clean",
        permissions: defaultObjectPermissions(),
        payload: {
          text: formatted,
          font_family: "JetBrains Mono",
          font_size: 14,
          font_weight: "normal",
          font_style: "normal",
          text_decoration: "none",
          text_align: "left",
          color: "#F3F0E8",
          background_color: "rgba(24, 31, 26, 0.88)",
          padding: 16,
        } satisfies TextPayload,
      });
      curY += h + 22;
      break;
    }

    case "resource_attachment": {
      const p = block.payload as ResourceAttachmentPayload;
      const info = resourceAvailability[p.resource_id];
      const h = 112;
      pushObj({
        id: createUuid(),
        type: "resource_object",
        x,
        y: curY,
        width: 440,
        height: h,
        rotation: 0,
        opacity: 1,
        locked: false,
        style_mode: "clean",
        permissions: defaultObjectPermissions(),
        payload: {
          resource_id: p.resource_id,
          filename: info?.filename || p.filename || "Attached Reference File",
          content_type: info?.content_type || p.content_type || "application/octet-stream",
          size_bytes: info?.size_bytes ?? p.size_bytes ?? 0,
          caption: p.caption || "",
          presentation_cue: p.presentation_cue || "",
          accent_color: "#D6C29F",
        } satisfies ResourceObjectPayload,
      });
      curY += h + 22;
      break;
    }

    case "teacher_note": {
      const p = block.payload as TeacherNotePayload;
      const body = extractPlainTextFromTiptap(p.body) || "Teacher prep cue";
      const noteText = `[Teacher Only · ${(p.note_type || "prep").replace("_", " ").toUpperCase()}]\n${body}`;
      const noteW = 360;
      const noteH = estimateTextHeight(noteText, noteW, 15);
      pushObj({
        id: createUuid(),
        type: "text",
        x: x + colWidth + 44, // Docked neatly in teacher margin beside lesson content!
        y: curY,
        width: noteW,
        height: noteH,
        rotation: 0,
        opacity: 1,
        locked: false,
        style_mode: "clean",
        permissions: {
          learner_can_move: false,
          learner_can_edit: false,
          learner_can_delete: false,
          teacher_only: true,
        },
        payload: {
          text: noteText,
          font_family: "Inter",
          font_size: 15,
          font_weight: "medium",
          font_style: "italic",
          text_decoration: "none",
          text_align: "left",
          color: "#F6E7C8",
          background_color: "rgba(214, 194, 159, 0.22)",
          padding: 14,
        } satisfies TextPayload,
      });
      curY += noteH + 18;
      break;
    }

    case "whiteboard_ref": {
      const p = block.payload as WhiteboardRefPayload;
      pushObj({
        id: createUuid(),
        type: "diagram_node",
        x,
        y: curY,
        width: 420,
        height: 78,
        rotation: 0,
        opacity: 1,
        locked: false,
        style_mode: "clean",
        permissions: defaultObjectPermissions(),
        payload: {
          node_kind: "callout",
          title: `Linked Board: ${p.title || "Whiteboard"}`,
          subtitle: p.caption || `${p.page_count || 1} page(s)`,
          fill: "rgba(24, 31, 26, 0.88)",
          stroke: "#7AAED6",
          text_color: "#F3F0E8",
        } satisfies DiagramNodePayload,
      });
      curY += 96;
      break;
    }
    case "activity_ref": {
      const p = block.payload as ActivityRefPayload;
      if (!p?.activity_id) break;
      cursorKey = generateKeyBetween(cursorKey, null);
      objects.push({
        id: createUuid(),
        type: "activity_object",
        order_key: cursorKey,
        x,
        y: curY,
        width: 560,
        height: 320,
        rotation: 0,
        opacity: 1,
        locked: false,
        style_mode: "clean",
        permissions: defaultObjectPermissions(),
        payload: {
          activity_id: p.activity_id,
          activity_version_id: p.activity_version_id ?? null,
          activity_type: p.activity_type ?? "quick_quiz",
          title: p.title || "Interactive Activity",
          instructions: p.caption || "",
          accent_color: "#8FAF94",
          active_run_id: null,
        } satisfies ActivityObjectPayload,
      });
      curY += 344;
      break;
    }
  }

  return { objects, nextY: curY, lastKey: cursorKey };
}

/**
 * Converts a full immutable published LessonVersionDetail into structured infinite-canvas
 * WhiteboardPage[] (1 page per root section + subsections) while leaving open canvas room
 * for live drawing, graphing, and annotation.
 */
export function buildPagesFromPublishedLesson(
  detail: LessonVersionDetail,
  theme: WhiteboardTheme = "dark_slate",
  onlySectionIds?: ReadonlySet<string>,
): WhiteboardPage[] {
  const snap: LessonSnapshot = detail.snapshot;
  const sections = [...(snap.sections ?? [])].sort((a, b) => a.position - b.position);
  const rootSections = sections.filter((s) => !s.parent_section_id);
  const targetRoots = onlySectionIds
    ? rootSections.filter((s) => onlySectionIds.has(s.id))
    : rootSections;

  const blocksBySection = new Map<string, LessonBlock[]>();
  for (const blk of [...(snap.blocks ?? [])].sort((a, b) => a.position - b.position)) {
    const arr = blocksBySection.get(blk.section_id) ?? [];
    arr.push(blk);
    blocksBySection.set(blk.section_id, arr);
  }

  const pages: WhiteboardPage[] = [];
  let pageOrderKey: string | null = null;

  const makePage = (name: string, objects: WhiteboardObject[]): WhiteboardPage => {
    pageOrderKey = generateKeyBetween(pageOrderKey, null);
    return {
      id: createUuid(),
      name: name.slice(0, 120),
      order_key: pageOrderKey,
      width: DEFAULT_PAGE_WIDTH,
      height: DEFAULT_PAGE_HEIGHT,
      background: {
        theme,
        grid: "dot",
        grid_size: 32,
        template: "dot_grid",
        canvas_mode: "infinite",
      },
      groups: [],
      objects,
    };
  };

  // Build 1 clean teaching page per root section (including its child subsections)
  targetRoots.forEach((rootSec, secIdx) => {
    const pageObjects: WhiteboardObject[] = [];
    let objKey: string | null = null;
    let curY = 48;
    const baseX = 56;

    const addHeader = (
      title: string,
      subtitle: string,
      accent = "#8FAF94",
      isMain = false,
    ) => {
      objKey = generateKeyBetween(objKey, null);
      pageObjects.push({
        id: createUuid(),
        type: "diagram_node",
        order_key: objKey,
        x: baseX,
        y: curY,
        width: 640,
        height: subtitle ? 86 : 64,
        rotation: 0,
        opacity: 1,
        locked: false,
        style_mode: "clean",
        permissions: defaultObjectPermissions(),
        payload: {
          node_kind: isMain ? "mind_root" : "callout",
          title,
          subtitle,
          fill: "rgba(24, 31, 26, 0.92)",
          stroke: accent,
          text_color: "#F3F0E8",
          font_family: "Fredoka",
          font_weight: "bold",
          font_size: isMain ? 22 : 17,
        } satisfies DiagramNodePayload,
      });
      curY += (subtitle ? 86 : 64) + 24;
    };

    // Include Lesson Title & Objectives banner on the very first imported section page
    if (secIdx === 0 && !onlySectionIds) {
      const metaParts = [
        snap.subject,
        snap.grade_band,
        `Published v${detail.version.version_number}`,
      ].filter(Boolean);
      addHeader(snap.title, metaParts.join(" · "), "#8FAF94", true);

      const objectives = snap.instructional_meta?.learning_objectives ?? [];
      if (objectives.length > 0) {
        objKey = generateKeyBetween(objKey, null);
        const objText =
          "Learning Objectives:\n" + objectives.map((o) => `• ${o}`).join("\n");
        const h = estimateTextHeight(objText, 640, 16);
        pageObjects.push({
          id: createUuid(),
          type: "text",
          order_key: objKey,
          x: baseX,
          y: curY,
          width: 640,
          height: h,
          rotation: 0,
          opacity: 1,
          locked: false,
          style_mode: "clean",
          permissions: defaultObjectPermissions(),
          payload: {
            text: objText,
            font_family: "Inter",
            font_size: 16,
            font_weight: "medium",
            font_style: "normal",
            text_decoration: "none",
            text_align: "left",
            color: "#D6C29F",
            background_color: "rgba(24, 31, 26, 0.78)",
            padding: 14,
          } satisfies TextPayload,
        });
        curY += h + 26;
      }
    }

    const stageLabel = formatStageTag(rootSec.stage_tag);
    addHeader(
      rootSec.title,
      stageLabel
        ? `${stageLabel}${rootSec.estimated_minutes ? ` · ${rootSec.estimated_minutes} min` : ""}`
        : "",
      "#D6C29F",
      false,
    );

    const renderSectionBlocks = (sec: LessonSection) => {
      const blks = blocksBySection.get(sec.id) ?? [];
      for (const blk of blks) {
        const res = convertLessonBlockToWhiteboardObjects(
          blk,
          baseX,
          curY,
          objKey,
          detail.resource_availability,
        );
        pageObjects.push(...res.objects);
        objKey = res.lastKey;
        curY = res.nextY;
      }
    };

    renderSectionBlocks(rootSec);

    // Render subsections sequentially on the same infinite page
    const children = sections.filter((s) => s.parent_section_id === rootSec.id);
    for (const child of children) {
      curY += 12;
      addHeader(child.title, formatStageTag(child.stage_tag), "#7AAED6", false);
      renderSectionBlocks(child);
    }

    pages.push(makePage(rootSec.title || `Section ${secIdx + 1}`, pageObjects));
  });

  if (pages.length === 0) {
    pages.push(makePage(snap.title || "Imported Lesson", []));
  }

  return pages;
}
