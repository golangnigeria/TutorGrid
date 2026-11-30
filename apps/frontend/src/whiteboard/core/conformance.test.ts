import { describe, expect, it } from "bun:test";
import { computeFitViewport } from "./adapter";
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
  type ShapePayload,
  type WhiteboardDocument,
  type WhiteboardObject,
} from "./schema";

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
});
