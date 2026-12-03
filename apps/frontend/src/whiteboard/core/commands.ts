import { generateKeyBetween, sortByOrderKey } from "./fractionalIndex";
import {
  clonePageWithFreshIDs,
  createUuid,
  createWhiteboardPage,
  type ConnectorPort,
  type LineArrowPayload,
  type WhiteboardDocument,
  type WhiteboardGroup,
  type WhiteboardObject,
  type WhiteboardObjectPermissions,
  type WhiteboardPage,
  type WhiteboardPageBackground,
  type WhiteboardTemplate,
  type WhiteboardTheme,
} from "./schema";

export type AlignmentAxis =
  | "left"
  | "center"
  | "right"
  | "top"
  | "middle"
  | "bottom";

export type ZOrderDirection = "front" | "forward" | "backward" | "back";

export type WhiteboardCommand =
  | {
      type: "page.add";
      page?: WhiteboardPage;
      name?: string;
      theme?: WhiteboardTheme;
      template?: WhiteboardTemplate;
    }
  | {
      type: "page.append_many";
      pages: WhiteboardPage[];
      replace_if_single_blank?: boolean;
    }
  | {
      type: "page.rename";
      page_id: string;
      name: string;
    }
  | {
      type: "page.delete";
      page_id: string;
    }
  | {
      type: "page.duplicate";
      page_id: string;
    }
  | {
      type: "page.reorder";
      page_id: string;
      target_index: number;
    }
  | {
      type: "page.set_background";
      page_id: string;
      background: Partial<WhiteboardPageBackground>;
    }
  | {
      type: "object.upsert";
      page_id: string;
      object: WhiteboardObject;
    }
  | {
      type: "object.upsert_many";
      page_id: string;
      objects: WhiteboardObject[];
    }
  | {
      type: "object.patch";
      page_id: string;
      object_ids: string[];
      patch: Partial<
        Pick<
          WhiteboardObject,
          | "x"
          | "y"
          | "width"
          | "height"
          | "rotation"
          | "opacity"
          | "locked"
          | "style_mode"
        >
      >;
    }
  | {
      type: "object.delete";
      page_id: string;
      object_ids: string[];
    }
  | {
      type: "object.reorder_z";
      page_id: string;
      object_ids: string[];
      direction: ZOrderDirection;
    }
  | {
      type: "object.align";
      page_id: string;
      object_ids: string[];
      axis: AlignmentAxis;
    }
  | {
      type: "group.create";
      page_id: string;
      object_ids: string[];
      name?: string;
    }
  | {
      type: "group.ungroup";
      page_id: string;
      group_id: string;
    }
  | {
      type: "permission.set_object";
      page_id: string;
      object_ids: string[];
      permissions: Partial<WhiteboardObjectPermissions>;
    };

function portAnchor(
  box: WhiteboardObject,
  port: ConnectorPort | undefined,
  targetX: number,
  targetY: number,
): [number, number] {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  if (port === "n") return [cx, box.y];
  if (port === "s") return [cx, box.y + box.height];
  if (port === "w") return [box.x, cy];
  if (port === "e") return [box.x + box.width, cy];

  const dx = targetX - cx;
  const dy = targetY - cy;
  if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
    return [cx, cy];
  }
  const halfW = Math.max(8, box.width / 2);
  const halfH = Math.max(8, box.height / 2);
  const tx = Math.abs(dx) > 1e-4 ? halfW / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 1e-4 ? halfH / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);
  return [cx + dx * t, cy + dy * t];
}

/**
 * Automatically updates snap-bound diagram/flowchart connectors (`from_object_id` / `to_object_id`)
 * whenever a connected node moves, resizes, aligns, or is deleted.
 */
export function reconcileBoundConnectors(page: WhiteboardPage): WhiteboardPage {
  const hasBound = page.objects.some((o) => {
    if (o.type !== "line_arrow") return false;
    const lp = o.payload as LineArrowPayload;
    return Boolean(lp.from_object_id || lp.to_object_id);
  });
  if (!hasBound) return page;

  const byId = new Map(page.objects.map((o) => [o.id, o]));
  let changed = false;

  const objects = page.objects.map((o) => {
    if (o.type !== "line_arrow") return o;
    const lp = o.payload as LineArrowPayload;
    if (!lp.from_object_id && !lp.to_object_id) return o;

    const fromNode = lp.from_object_id ? byId.get(lp.from_object_id) : undefined;
    const toNode = lp.to_object_id ? byId.get(lp.to_object_id) : undefined;

    if (!fromNode && !toNode) {
      changed = true;
      return {
        ...o,
        payload: { ...lp, from_object_id: undefined, to_object_id: undefined },
      };
    }

    const absStartX = o.x + (lp.points[0] ?? 0);
    const absStartY = o.y + (lp.points[1] ?? 0);
    const absEndX = o.x + (lp.points[lp.points.length - 2] ?? o.width);
    const absEndY = o.y + (lp.points[lp.points.length - 1] ?? o.height);

    const toRefX = toNode ? toNode.x + toNode.width / 2 : absEndX;
    const toRefY = toNode ? toNode.y + toNode.height / 2 : absEndY;
    const fromRefX = fromNode ? fromNode.x + fromNode.width / 2 : absStartX;
    const fromRefY = fromNode ? fromNode.y + fromNode.height / 2 : absStartY;

    const [sx, sy] = fromNode
      ? portAnchor(fromNode, lp.from_port, toRefX, toRefY)
      : [absStartX, absStartY];
    const [ex, ey] = toNode
      ? portAnchor(toNode, lp.to_port, fromRefX, fromRefY)
      : [absEndX, absEndY];

    const pad = 12;
    const minX = Number((Math.min(sx, ex) - pad).toFixed(2));
    const minY = Number((Math.min(sy, ey) - pad).toFixed(2));
    const width = Number(Math.max(24, Math.abs(ex - sx) + pad * 2).toFixed(2));
    const height = Number(Math.max(24, Math.abs(ey - sy) + pad * 2).toFixed(2));
    const nextPts = [
      Number((sx - minX).toFixed(2)),
      Number((sy - minY).toFixed(2)),
      Number((ex - minX).toFixed(2)),
      Number((ey - minY).toFixed(2)),
    ];

    const sameGeom =
      Math.abs(o.x - minX) < 0.1 &&
      Math.abs(o.y - minY) < 0.1 &&
      Math.abs(o.width - width) < 0.1 &&
      Math.abs(o.height - height) < 0.1 &&
      lp.points.length === 4 &&
      Math.abs(lp.points[0] - nextPts[0]) < 0.1 &&
      Math.abs(lp.points[1] - nextPts[1]) < 0.1 &&
      Math.abs(lp.points[2] - nextPts[2]) < 0.1 &&
      Math.abs(lp.points[3] - nextPts[3]) < 0.1 &&
      Boolean(fromNode) === Boolean(lp.from_object_id) &&
      Boolean(toNode) === Boolean(lp.to_object_id);

    if (sameGeom) return o;
    changed = true;
    return {
      ...o,
      x: minX,
      y: minY,
      width,
      height,
      rotation: 0,
      payload: {
        ...lp,
        points: nextPts,
        from_object_id: fromNode ? fromNode.id : undefined,
        to_object_id: toNode ? toNode.id : undefined,
      },
    };
  });

  return changed ? { ...page, objects } : page;
}

function mapPage(
  doc: WhiteboardDocument,
  pageId: string,
  updater: (page: WhiteboardPage) => WhiteboardPage,
): WhiteboardDocument {
  let changed = false;
  const pages = doc.pages.map((p) => {
    if (p.id !== pageId) return p;
    changed = true;
    return reconcileBoundConnectors(updater(p));
  });
  return changed ? { ...doc, pages } : doc;
}

/**
 * Pure, deterministic canonical reducer for TutorGrid whiteboard-core.
 * Never mutates its input document; safe for undo/redo snapshots and future CRDT sync.
 */
export function applyWhiteboardCommand(
  doc: WhiteboardDocument,
  cmd: WhiteboardCommand,
): WhiteboardDocument {
  switch (cmd.type) {
    case "page.add": {
      if (doc.pages.length >= 50) return doc;
      const sorted = sortByOrderKey(doc.pages);
      const lastKey = sorted.at(-1)?.order_key ?? null;
      const nextKey = generateKeyBetween(lastKey, null);
      const newPage =
        cmd.page ??
        createWhiteboardPage({
          name: cmd.name ?? `Page ${doc.pages.length + 1}`,
          orderKey: nextKey,
          theme: cmd.theme ?? sorted.at(-1)?.background.theme ?? "dark_slate",
          template: cmd.template ?? "blank",
        });
      return {
        ...doc,
        pages: [...doc.pages, newPage],
      };
    }

    case "page.append_many": {
      if (cmd.pages.length === 0) return doc;
      const shouldReplace =
        Boolean(cmd.replace_if_single_blank) &&
        doc.pages.length === 1 &&
        doc.pages[0].objects.length === 0;
      const basePages = shouldReplace ? [] : sortByOrderKey(doc.pages);
      const room = Math.max(0, 50 - basePages.length);
      if (room === 0) return doc;

      let cursor = basePages.at(-1)?.order_key ?? null;
      const appended = cmd.pages.slice(0, room).map((pg) => {
        cursor = generateKeyBetween(cursor, null);
        return {
          ...pg,
          order_key: cursor,
        };
      });
      return {
        ...doc,
        pages: [...basePages, ...appended],
      };
    }

    case "page.rename": {
      const trimmed = cmd.name.trim();
      if (!trimmed) return doc;
      return mapPage(doc, cmd.page_id, (p) => ({
        ...p,
        name: trimmed.slice(0, 120),
      }));
    }

    case "page.delete": {
      if (doc.pages.length <= 1) return doc;
      const remaining = doc.pages.filter((p) => p.id !== cmd.page_id);
      if (remaining.length === doc.pages.length) return doc;
      return { ...doc, pages: remaining };
    }

    case "page.duplicate": {
      if (doc.pages.length >= 50) return doc;
      const sorted = sortByOrderKey(doc.pages);
      const idx = sorted.findIndex((p) => p.id === cmd.page_id);
      if (idx < 0) return doc;
      const src = sorted[idx];
      const nextKey = generateKeyBetween(
        src.order_key,
        sorted[idx + 1]?.order_key ?? null,
      );
      const copy = clonePageWithFreshIDs(src, `${src.name} (Copy)`, nextKey);
      return {
        ...doc,
        pages: [...doc.pages, copy],
      };
    }

    case "page.reorder": {
      const sorted = sortByOrderKey(doc.pages);
      const fromIdx = sorted.findIndex((p) => p.id === cmd.page_id);
      if (fromIdx < 0) return doc;
      const clamped = Math.max(0, Math.min(sorted.length - 1, cmd.target_index));
      if (fromIdx === clamped) return doc;
      const without = sorted.filter((p) => p.id !== cmd.page_id);
      const prevKey = clamped > 0 ? without[clamped - 1].order_key : null;
      const nextKey = clamped < without.length ? without[clamped].order_key : null;
      const newOrderKey = generateKeyBetween(prevKey, nextKey);
      return mapPage(doc, cmd.page_id, (p) => ({
        ...p,
        order_key: newOrderKey,
      }));
    }

    case "page.set_background": {
      return mapPage(doc, cmd.page_id, (p) => ({
        ...p,
        background: {
          ...p.background,
          ...cmd.background,
        },
      }));
    }

    case "object.upsert": {
      return mapPage(doc, cmd.page_id, (p) => {
        const exists = p.objects.some((o) => o.id === cmd.object.id);
        if (!exists && p.objects.length >= 1000) return p;
        const objects = exists
          ? p.objects.map((o) => (o.id === cmd.object.id ? cmd.object : o))
          : [...p.objects, cmd.object];
        return { ...p, objects };
      });
    }

    case "object.upsert_many": {
      if (cmd.objects.length === 0) return doc;
      return mapPage(doc, cmd.page_id, (p) => {
        const byId = new Map(p.objects.map((o) => [o.id, o]));
        for (const obj of cmd.objects) {
          if (!byId.has(obj.id) && byId.size >= 1000) continue;
          byId.set(obj.id, obj);
        }
        return { ...p, objects: Array.from(byId.values()) };
      });
    }

    case "object.patch": {
      if (cmd.object_ids.length === 0) return doc;
      const idSet = new Set(cmd.object_ids);
      return mapPage(doc, cmd.page_id, (p) => ({
        ...p,
        objects: p.objects.map((o) =>
          idSet.has(o.id) ? { ...o, ...cmd.patch } : o,
        ),
      }));
    }

    case "object.delete": {
      if (cmd.object_ids.length === 0) return doc;
      const idSet = new Set(cmd.object_ids);
      return mapPage(doc, cmd.page_id, (p) => {
        const objects = p.objects.filter((o) => !idSet.has(o.id));
        const groups = p.groups
          .map((g) => ({
            ...g,
            object_ids: g.object_ids.filter((id) => !idSet.has(id)),
          }))
          .filter((g) => g.object_ids.length > 0);
        return { ...p, objects, groups };
      });
    }

    case "object.reorder_z": {
      if (cmd.object_ids.length === 0) return doc;
      const idSet = new Set(cmd.object_ids);
      return mapPage(doc, cmd.page_id, (p) => {
        const sorted = sortByOrderKey(p.objects);
        if (sorted.length < 2) return p;

        const selected = sorted.filter((o) => idSet.has(o.id));
        const others = sorted.filter((o) => !idSet.has(o.id));
        if (selected.length === 0 || others.length === 0) return p;

        const updatedKeys = new Map<string, string>();
        if (cmd.direction === "front") {
          let cursor = others[others.length - 1].order_key;
          for (const obj of selected) {
            cursor = generateKeyBetween(cursor, null);
            updatedKeys.set(obj.id, cursor);
          }
        } else if (cmd.direction === "back") {
          let nextCursor: string | null = others[0].order_key;
          for (let i = selected.length - 1; i >= 0; i--) {
            nextCursor = generateKeyBetween(null, nextCursor);
            updatedKeys.set(selected[i].id, nextCursor);
          }
        } else if (cmd.direction === "forward") {
          const maxSelectedIdx = sorted.reduce(
            (acc, o, idx) => (idSet.has(o.id) ? idx : acc),
            -1,
          );
          if (maxSelectedIdx >= sorted.length - 1) return p;
          const afterTarget = sorted[maxSelectedIdx + 1];
          const afterNext = sorted[maxSelectedIdx + 2]?.order_key ?? null;
          let cursor = afterTarget.order_key;
          for (const obj of selected) {
            cursor = generateKeyBetween(cursor, afterNext);
            updatedKeys.set(obj.id, cursor);
          }
        } else if (cmd.direction === "backward") {
          const minSelectedIdx = sorted.findIndex((o) => idSet.has(o.id));
          if (minSelectedIdx <= 0) return p;
          const beforeTarget = sorted[minSelectedIdx - 1];
          const beforePrev = sorted[minSelectedIdx - 2]?.order_key ?? null;
          let nextCursor = beforeTarget.order_key;
          for (let i = selected.length - 1; i >= 0; i--) {
            nextCursor = generateKeyBetween(beforePrev, nextCursor);
            updatedKeys.set(selected[i].id, nextCursor);
          }
        }

        return {
          ...p,
          objects: p.objects.map((o) => {
            const nextKey = updatedKeys.get(o.id);
            return nextKey ? { ...o, order_key: nextKey } : o;
          }),
        };
      });
    }

    case "object.align": {
      if (cmd.object_ids.length < 2) return doc;
      const idSet = new Set(cmd.object_ids);
      return mapPage(doc, cmd.page_id, (p) => {
        const targets = p.objects.filter((o) => idSet.has(o.id) && !o.locked);
        if (targets.length < 2) return p;

        const minX = Math.min(...targets.map((o) => o.x));
        const maxX = Math.max(...targets.map((o) => o.x + o.width));
        const centerX = (minX + maxX) / 2;
        const minY = Math.min(...targets.map((o) => o.y));
        const maxY = Math.max(...targets.map((o) => o.y + o.height));
        const middleY = (minY + maxY) / 2;

        return {
          ...p,
          objects: p.objects.map((o) => {
            if (!idSet.has(o.id) || o.locked) return o;
            switch (cmd.axis) {
              case "left":
                return { ...o, x: minX };
              case "center":
                return { ...o, x: centerX - o.width / 2 };
              case "right":
                return { ...o, x: maxX - o.width };
              case "top":
                return { ...o, y: minY };
              case "middle":
                return { ...o, y: middleY - o.height / 2 };
              case "bottom":
                return { ...o, y: maxY - o.height };
            }
          }),
        };
      });
    }

    case "group.create": {
      if (cmd.object_ids.length < 2) return doc;
      const idSet = new Set(cmd.object_ids);
      return mapPage(doc, cmd.page_id, (p) => {
        const validIds = p.objects
          .filter((o) => idSet.has(o.id))
          .map((o) => o.id);
        if (validIds.length < 2) return p;
        const validSet = new Set(validIds);
        const groupId = createUuid();
        const newGroup: WhiteboardGroup = {
          id: groupId,
          name: cmd.name?.trim() || `Group ${p.groups.length + 1}`,
          object_ids: validIds,
          locked: false,
        };
        const cleanedGroups = p.groups
          .map((g) => ({
            ...g,
            object_ids: g.object_ids.filter((id) => !validSet.has(id)),
          }))
          .filter((g) => g.object_ids.length > 0);

        return {
          ...p,
          groups: [...cleanedGroups, newGroup],
          objects: p.objects.map((o) =>
            validSet.has(o.id) ? { ...o, group_id: groupId } : o,
          ),
        };
      });
    }

    case "group.ungroup": {
      return mapPage(doc, cmd.page_id, (p) => ({
        ...p,
        groups: p.groups.filter((g) => g.id !== cmd.group_id),
        objects: p.objects.map((o) =>
          o.group_id === cmd.group_id ? { ...o, group_id: null } : o,
        ),
      }));
    }

    case "permission.set_object": {
      if (cmd.object_ids.length === 0) return doc;
      const idSet = new Set(cmd.object_ids);
      return mapPage(doc, cmd.page_id, (p) => ({
        ...p,
        objects: p.objects.map((o) =>
          idSet.has(o.id)
            ? {
                ...o,
                permissions: {
                  ...o.permissions,
                  ...cmd.permissions,
                },
              }
            : o,
        ),
      }));
    }
  }
}

export const MAX_LOCAL_HISTORY_STEPS = 50;

export interface WhiteboardHistoryState {
  past: WhiteboardDocument[];
  present: WhiteboardDocument;
  future: WhiteboardDocument[];
}

export function createHistoryState(
  initial: WhiteboardDocument,
): WhiteboardHistoryState {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushHistory(
  state: WhiteboardHistoryState,
  nextDoc: WhiteboardDocument,
): WhiteboardHistoryState {
  if (nextDoc === state.present) return state;
  const nextPast =
    state.past.length >= MAX_LOCAL_HISTORY_STEPS
      ? [...state.past.slice(state.past.length - MAX_LOCAL_HISTORY_STEPS + 1), state.present]
      : [...state.past, state.present];
  return {
    past: nextPast,
    present: nextDoc,
    future: [],
  };
}

export function undoHistory(
  state: WhiteboardHistoryState,
): WhiteboardHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future.slice(0, MAX_LOCAL_HISTORY_STEPS - 1)],
  };
}

export function redoHistory(
  state: WhiteboardHistoryState,
): WhiteboardHistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past.slice(-(MAX_LOCAL_HISTORY_STEPS - 1)), state.present],
    present: next,
    future: state.future.slice(1),
  };
}
