import { describe, expect, it } from "bun:test";
import { computeFitContentViewport, computeFitViewport } from "./adapter";
import {
  applyWhiteboardCommand,
  createHistoryState,
  MAX_LOCAL_HISTORY_STEPS,
  pushHistory,
  redoHistory,
  undoHistory,
} from "./commands";
import { generateKeyBetween, sortByOrderKey } from "./fractionalIndex";
import {
  createDefaultWhiteboardDocument,
  createUuid,
  defaultObjectPermissions,
  type LineArrowPayload,
  type ShapePayload,
  type WhiteboardDocument,
  type WhiteboardObject,
} from "./schema";
import { analyzeEnglishSentence, splitEnglishSyllables } from "../education/englishAnalyzer";
import {
  createDiagramNodeObject,
  createSnapBoundConnector,
} from "../education/factories";
import { buildPagesFromPublishedLesson } from "../education/lessonImporter";
import {
  compileSafeMathExpression,
  computePolygonMetrics,
  evaluateSafeMathExpression,
  formatNumberLineTick,
} from "../education/safeMathParser";
import {
  buildConnectorGeometry,
  computeSmartSnapAndGuides,
} from "../konva/geometryUtils";
import {
  applyUniformStyleToObjects,
  deriveSelectionStyle,
} from "./styleSync";

describe("whiteboard-core conformance & benchmark suite (ADR 0008)", () => {
  it("generates strictly monotonic fractional order keys across sequential and midpoint inserts", () => {
    const keys: string[] = [];
    let prev: string | null = null;
    for (let i = 0; i < 200; i++) {
      const next = generateKeyBetween(prev, null);
      if (prev !== null) {
        expect(prev < next).toBe(true);
      }
      keys.push(next);
      prev = next;
    }

    // Repeated midpoint insertions between adjacent keys
    let left = keys[10];
    const right = keys[11];
    for (let i = 0; i < 30; i++) {
      const mid = generateKeyBetween(left, right);
      expect(left < mid).toBe(true);
      expect(mid < right).toBe(true);
      left = mid;
    }
  });

  it("handles multi-page lifecycle, grouping, locking, alignment, z-order, and permissions purely", () => {
    let doc = createDefaultWhiteboardDocument("dark_slate", "math_grid");
    const page1Id = doc.pages[0].id;

    // Add & rename page 2
    doc = applyWhiteboardCommand(doc, {
      type: "page.add",
      name: "Worked Examples",
      theme: "light_paper",
      template: "coordinate_plane",
    });
    expect(doc.pages.length).toBe(2);
    const page2Id = doc.pages[1].id;
    doc = applyWhiteboardCommand(doc, {
      type: "page.rename",
      page_id: page2Id,
      name: "Graphing Practice",
    });
    expect(doc.pages[1].name).toBe("Graphing Practice");

    // Duplicate page 2 -> fresh page ID
    doc = applyWhiteboardCommand(doc, { type: "page.duplicate", page_id: page2Id });
    expect(doc.pages.length).toBe(3);
    expect(new Set(doc.pages.map((p) => p.id)).size).toBe(3);

    // Upsert 3 shapes onto Page 1
    const a: WhiteboardObject<ShapePayload> = {
      id: createUuid(),
      type: "shape",
      order_key: "a0",
      x: 100,
      y: 120,
      width: 140,
      height: 80,
      rotation: 0,
      opacity: 1,
      locked: false,
      style_mode: "clean",
      permissions: defaultObjectPermissions(),
      payload: {
        shape_kind: "rectangle",
        fill: "#181F1A",
        stroke: "#8FAF94",
        stroke_width: 2,
        corner_radius: 8,
      },
    };
    const b: WhiteboardObject<ShapePayload> = {
      ...a,
      id: createUuid(),
      order_key: "a1",
      x: 340,
      y: 260,
      width: 100,
      height: 100,
      style_mode: "sketch",
    };
    const c: WhiteboardObject<ShapePayload> = {
      ...a,
      id: createUuid(),
      order_key: "a2",
      x: 520,
      y: 180,
      width: 120,
      height: 60,
    };

    doc = applyWhiteboardCommand(doc, {
      type: "object.upsert_many",
      page_id: page1Id,
      objects: [a, b, c],
    });
    expect(doc.pages[0].objects.length).toBe(3);

    // Align left -> all share x=100
    doc = applyWhiteboardCommand(doc, {
      type: "object.align",
      page_id: page1Id,
      object_ids: [a.id, b.id, c.id],
      axis: "left",
    });
    for (const o of doc.pages[0].objects) {
      expect(o.x).toBe(100);
    }

    // Send c to back -> c sorts first
    doc = applyWhiteboardCommand(doc, {
      type: "object.reorder_z",
      page_id: page1Id,
      object_ids: [c.id],
      direction: "back",
    });
    const sorted = sortByOrderKey(doc.pages[0].objects);
    expect(sorted[0].id).toBe(c.id);

    // Group a + b and toggle learner permissions
    doc = applyWhiteboardCommand(doc, {
      type: "group.create",
      page_id: page1Id,
      object_ids: [a.id, b.id],
      name: "Fraction Cluster",
    });
    expect(doc.pages[0].groups.length).toBe(1);
    const gid = doc.pages[0].groups[0].id;
    expect(doc.pages[0].objects.find((o) => o.id === a.id)?.group_id).toBe(gid);

    doc = applyWhiteboardCommand(doc, {
      type: "permission.set_object",
      page_id: page1Id,
      object_ids: [a.id],
      permissions: { learner_can_move: true },
    });
    expect(
      doc.pages[0].objects.find((o) => o.id === a.id)?.permissions.learner_can_move,
    ).toBe(true);

    // Canonical JSON round-trip contains zero renderer-specific fields
    const roundTripped: WhiteboardDocument = JSON.parse(JSON.stringify(doc));
    expect(roundTripped).toEqual(doc);
    expect(JSON.stringify(roundTripped)).not.toContain("konva");
    expect(JSON.stringify(roundTripped)).not.toContain("stage");
  });

  it("maintains bounded 50-step local undo/redo history cleanly", () => {
    const initial = createDefaultWhiteboardDocument("dark_slate", "blank");
    const pageId = initial.pages[0].id;
    let history = createHistoryState(initial);

    for (let i = 0; i < MAX_LOCAL_HISTORY_STEPS + 10; i++) {
      const next = applyWhiteboardCommand(history.present, {
        type: "page.rename",
        page_id: pageId,
        name: `Step ${i + 1}`,
      });
      history = pushHistory(history, next);
    }

    expect(history.past.length).toBe(MAX_LOCAL_HISTORY_STEPS);
    expect(history.present.pages[0].name).toBe(`Step ${MAX_LOCAL_HISTORY_STEPS + 10}`);

    history = undoHistory(history);
    expect(history.present.pages[0].name).toBe(`Step ${MAX_LOCAL_HISTORY_STEPS + 9}`);
    history = redoHistory(history);
    expect(history.present.pages[0].name).toBe(`Step ${MAX_LOCAL_HISTORY_STEPS + 10}`);
  });

  it("computes deterministic fit-to-page viewport math", () => {
    const vp = computeFitViewport(1600, 1000, 1280, 800, 40);
    expect(vp.zoom).toBeGreaterThan(0.5);
    expect(vp.zoom).toBeLessThanOrEqual(1);
    expect(Number.isFinite(vp.x)).toBe(true);
    expect(Number.isFinite(vp.y)).toBe(true);
  });

  it("passes 1,000-object canonical command & sorting benchmark under 250ms", () => {
    const doc = createDefaultWhiteboardDocument("dark_slate", "math_grid");
    const pageId = doc.pages[0].id;

    const start = performance.now();
    const objects: WhiteboardObject<ShapePayload>[] = [];
    let key: string | null = null;
    for (let i = 0; i < 1000; i++) {
      key = generateKeyBetween(key, null);
      objects.push({
        id: createUuid(),
        type: "shape",
        order_key: key,
        x: (i % 40) * 36,
        y: Math.floor(i / 40) * 36,
        width: 30,
        height: 30,
        rotation: 0,
        opacity: 1,
        locked: false,
        style_mode: i % 2 === 0 ? "clean" : "sketch",
        permissions: defaultObjectPermissions(),
        payload: {
          shape_kind: "rectangle",
          fill: "#181F1A",
          stroke: "#8FAF94",
          stroke_width: 2,
          corner_radius: 4,
        },
      });
    }

    let next = applyWhiteboardCommand(doc, {
      type: "object.upsert_many",
      page_id: pageId,
      objects,
    });
    next = applyWhiteboardCommand(next, {
      type: "object.align",
      page_id: pageId,
      object_ids: objects.slice(0, 100).map((o) => o.id),
      axis: "top",
    });
    const sorted = sortByOrderKey(next.pages[0].objects);
    const elapsedMs = performance.now() - start;

    expect(sorted.length).toBe(1000);
    expect(elapsedMs).toBeLessThan(250);
  });

  it("evaluates safe math expressions without eval and rejects injection attempts", () => {
    expect(evaluateSafeMathExpression("2x + 3", 4)).toBe(11);
    expect(evaluateSafeMathExpression("y = x^2 - 4", -3)).toBe(5);
    expect(evaluateSafeMathExpression("sin(pi/2)", 0)).toBeCloseTo(1, 5);
    expect(evaluateSafeMathExpression("2(x + 1)(x - 1)", 3)).toBe(16);
    expect(compileSafeMathExpression("alert(1)")).toBeNull();
    expect(compileSafeMathExpression("window.location")).toBeNull();
    expect(formatNumberLineTick(0.75, "fractions", 4)).toBe("3/4");
    expect(formatNumberLineTick(1.5, "fractions", 4)).toBe("3/2");
  });

  it("computes accurate interior angles and side lengths for polygons", () => {
    // 3-4-5 right triangle (300px wide, 400px tall -> 3x4 with scale=100)
    const metrics = computePolygonMetrics(
      [
        [0, 1],
        [1, 1],
        [0, 0],
      ],
      300,
      400,
      100,
    );
    expect(metrics.sideLengths[0]).toBeCloseTo(3, 1);
    expect(metrics.sideLengths[1]).toBeCloseTo(5, 1);
    expect(metrics.sideLengths[2]).toBeCloseTo(4, 1);
    expect(metrics.interiorAnglesDeg[0]).toBeCloseTo(90, 0);
    const angleSum = metrics.interiorAnglesDeg.reduce((a, b) => a + b, 0);
    expect(angleSum).toBeCloseTo(180, 0);
  });

  it("analyzes English grammar POS tags and syllables via compromise", () => {
    const tiles = analyzeEnglishSentence("The curious owl reads quickly.");
    expect(tiles.length).toBe(5);
    expect(tiles[1].text.toLowerCase()).toBe("curious");
    expect(tiles[1].pos).toBe("Adjective");
    expect(tiles[1].syllables).toEqual(["cu", "ri", "ous"]);
    expect(splitEnglishSyllables("photosynthesis")).toEqual([
      "pho",
      "to",
      "syn",
      "the",
      "sis",
    ]);
  });

  it("automatically reconciles snap-bound diagram connectors when connected nodes move", () => {
    let doc = createDefaultWhiteboardDocument("dark_slate", "blank");
    const pageId = doc.pages[0].id;
    const nodeA = createDiagramNodeObject(doc.pages[0], 100, 100, "start_end");
    const nodeB = createDiagramNodeObject(doc.pages[0], 500, 100, "process");
    const arrow = createSnapBoundConnector(doc.pages[0], nodeA, nodeB);

    doc = applyWhiteboardCommand(doc, {
      type: "object.upsert_many",
      page_id: pageId,
      objects: [nodeA, nodeB, arrow],
    });

    const beforeArrow = doc.pages[0].objects.find((o) => o.id === arrow.id)!;
    const beforeEndAbsX =
      beforeArrow.x + (beforeArrow.payload as LineArrowPayload).points[2];

    // Move nodeB down and to the right -> bound connector must follow automatically
    doc = applyWhiteboardCommand(doc, {
      type: "object.upsert",
      page_id: pageId,
      object: { ...nodeB, x: 750, y: 340 },
    });

    const afterArrow = doc.pages[0].objects.find((o) => o.id === arrow.id)!;
    const afterPts = (afterArrow.payload as LineArrowPayload).points;
    const afterEndAbsX = afterArrow.x + afterPts[2];
    const afterEndAbsY = afterArrow.y + afterPts[3];

    expect(afterEndAbsX).toBeGreaterThan(beforeEndAbsX + 180);
    expect(afterEndAbsY).toBeGreaterThan(280);
  });

  it("converts a published lesson snapshot into high-fidelity infinite whiteboard pages with teacher_only notes & read-only attachments", () => {
    const pages = buildPagesFromPublishedLesson({
      version: {
        id: createUuid(),
        tenant_id: createUuid(),
        lesson_id: createUuid(),
        version_number: 2,
        published_by_user_id: createUuid(),
        change_summary: "v2",
        snapshot_schema_version: 1,
        created_at: new Date().toISOString(),
      },
      snapshot: {
        title: "Quadratic Functions",
        description: "Parabolas",
        subject: "Mathematics",
        grade_band: "Grades 9-12",
        age_range: "14-18",
        topic: "Quadratics",
        subtopics: [],
        density_mode: "high_school",
        instructional_meta: {
          learning_objectives: ["Identify vertex form", "Solve using quadratic formula"],
          expected_outcomes: [],
          prerequisites: [],
          teaching_methodology: "",
          assessment_criteria: [],
          teacher_prep_notes: "Check calculators",
          curriculum_mappings: [],
        },
        sections: [
          {
            id: "sec-1",
            title: "Formula Introduction",
            stage_tag: "introduction",
            position: 0,
          },
        ],
        blocks: [
          {
            id: "blk-1",
            section_id: "sec-1",
            block_type: "math_equation",
            schema_version: 1,
            position: 0,
            payload: { latex: "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}", display_mode: "block", caption: "Quadratic Formula" },
          },
          {
            id: "blk-2",
            section_id: "sec-1",
            block_type: "resource_attachment",
            schema_version: 1,
            position: 1,
            payload: { resource_id: createUuid(), filename: "Practice.pdf", content_type: "application/pdf", size_bytes: 12000, caption: "Handout", presentation_cue: "Page 2" },
          },
          {
            id: "blk-3",
            section_id: "sec-1",
            block_type: "teacher_note",
            schema_version: 1,
            position: 2,
            payload: { note_type: "pacing", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Spend 5 mins here" }] }] } },
          },
        ],
      },
      resource_availability: {},
    });

    expect(pages.length).toBe(1);
    expect(pages[0].background.canvas_mode).toBe("infinite");
    expect(pages[0].objects.some((o) => o.type === "math_equation")).toBe(true);
    expect(pages[0].objects.some((o) => o.type === "resource_object")).toBe(true);
    const teacherSticky = pages[0].objects.find((o) => o.permissions.teacher_only);
    expect(teacherSticky).toBeDefined();

    // Test atomic append replacing single blank page
    const blankDoc = createDefaultWhiteboardDocument("dark_slate", "blank");
    const imported = applyWhiteboardCommand(blankDoc, {
      type: "page.append_many",
      pages,
      replace_if_single_blank: true,
    });
    expect(imported.pages.length).toBe(1);
    expect(imported.pages[0].name).toBe("Formula Introduction");

    // Infinite fit-to-content viewport frames imported objects cleanly
    const vp = computeFitContentViewport(imported.pages[0].objects, 1280, 800);
    expect(vp.zoom).toBeGreaterThan(0.2);
    expect(vp.zoom).toBeLessThanOrEqual(1.4);
  });

  it("derives live canonical selection style and applies uniform rich styling across educational objects", () => {
    const doc = createDefaultWhiteboardDocument("dark_slate", "blank");
    const page = doc.pages[0];
    const diagram = createDiagramNodeObject(page, 120, 140, "process");
    const baseTool = {
      strokeColor: "#F3F0E8",
      fillColor: "transparent",
      strokeWidth: 3,
      strokeDash: "solid" as const,
      penSize: 4,
      highlighterSize: 22,
      shapeKind: "rounded_rect" as const,
      lineKind: "arrow" as const,
      lineRouting: "curved" as const,
      styleMode: "clean" as const,
      fontSize: 22,
      fontFamily: "Inter" as const,
      fontWeight: "normal" as const,
      fontStyle: "normal" as const,
      textDecoration: "none" as const,
      textAlign: "left" as const,
      eraserMode: "ink_only" as const,
    };

    const updated = applyUniformStyleToObjects([diagram], {
      strokeColor: "#D6C29F",
      fontFamily: "Fredoka",
      fontWeight: "bold",
      fontStyle: "italic",
      textDecoration: "underline",
      fontSize: 20,
    });
    expect(updated.length).toBe(1);

    const derived = deriveSelectionStyle(updated, baseTool);
    expect(derived.strokeColor).toBe("#D6C29F");
    expect(derived.fontFamily).toBe("Fredoka");
    expect(derived.fontWeight).toBe("bold");
    expect(derived.fontStyle).toBe("italic");
    expect(derived.textDecoration).toBe("underline");
    expect(derived.fontSize).toBe(20);
  });

  it("builds curved and elbow connectors and computes magnetic smart guides with Alt bypass", () => {
    const curved = buildConnectorGeometry({
      kind: "arrow",
      routing: "curved",
      points: [10, 20, 210, 120],
      stroke: "#8FAF94",
      stroke_width: 3,
      from_port: "e",
      to_port: "w",
    });
    expect(curved.curveSvgPath).toContain("C ");
    expect(curved.endArrowPath).toContain("M 210.00 120.00");

    const elbow = buildConnectorGeometry({
      kind: "double_arrow",
      routing: "elbow",
      points: [0, 0, 200, 100],
      stroke: "#D6C29F",
      stroke_width: 3,
      from_port: "e",
      to_port: "w",
    });
    expect(elbow.elbowPoints).toEqual([0, 0, 100, 0, 100, 100, 200, 100]);
    expect(elbow.startArrowPath.length).toBeGreaterThan(0);
    expect(elbow.endArrowPath.length).toBeGreaterThan(0);

    const doc = createDefaultWhiteboardDocument("dark_slate", "blank");
    const anchor = createDiagramNodeObject(doc.pages[0], 200, 100, "process");
    const snapped = computeSmartSnapAndGuides({
      movingId: "moving-1",
      x: 204,
      y: 260,
      width: anchor.width,
      height: anchor.height,
      siblings: [anchor],
      threshold: 6,
      snapToGrid: false,
      gridSize: 32,
      bypassSnap: false,
    });
    expect(snapped.x).toBe(200);
    expect(snapped.guides.length).toBeGreaterThan(0);

    const bypassed = computeSmartSnapAndGuides({
      movingId: "moving-1",
      x: 204,
      y: 260,
      width: anchor.width,
      height: anchor.height,
      siblings: [anchor],
      threshold: 6,
      snapToGrid: true,
      gridSize: 32,
      bypassSnap: true,
    });
    expect(bypassed.x).toBe(204);
    expect(bypassed.guides.length).toBe(0);
  });
});
