import { describe, expect, test } from "bun:test";
import {
  applyServerOpToDocument,
  canUserDrawInSessionMode,
  serializeWhiteboardCommand,
} from "./CollabClient";
import { createDefaultWhiteboardDocument, createUuid } from "@/whiteboard/core/schema";

describe("collab-core command serialization, replay, and 6-mode guards", () => {
  test("serializes and deterministically applies sequenced object upsert, patch, and delete ops", () => {
    const doc = createDefaultWhiteboardDocument();
    const pageId = doc.pages[0].id;
    const objId = createUuid();

    const serializedUpsert = serializeWhiteboardCommand(
      {
        type: "object.upsert",
        page_id: pageId,
        object: {
          id: objId,
          type: "shape",
          order_key: "a0",
          x: 50,
          y: 80,
          width: 140,
          height: 90,
          rotation: 0,
          opacity: 1,
          locked: false,
          style_mode: "clean",
          permissions: {
            learner_can_move: true,
            learner_can_edit: false,
            learner_can_delete: false,
            teacher_only: false,
          },
          payload: {
            shape_kind: "rectangle",
            fill: "rgba(143,175,148,0.2)",
            stroke: "#8FAF94",
            stroke_width: 2,
          },
        },
      },
      "cmd-1",
    );

    let next = applyServerOpToDocument(doc, serializedUpsert);
    expect(next.pages[0].objects.length).toBe(1);
    expect(next.pages[0].objects[0].x).toBe(50);

    const serializedPatch = serializeWhiteboardCommand(
      {
        type: "object.patch",
        page_id: pageId,
        object_ids: [objId],
        patch: { x: 240, y: 180 },
      },
      "cmd-2",
    );
    next = applyServerOpToDocument(next, serializedPatch);
    expect(next.pages[0].objects[0].x).toBe(240);
    expect(next.pages[0].objects[0].y).toBe(180);

    const serializedDelete = serializeWhiteboardCommand(
      {
        type: "object.delete",
        page_id: pageId,
        object_ids: [objId],
      },
      "cmd-3",
    );
    next = applyServerOpToDocument(next, serializedDelete);
    expect(next.pages[0].objects.length).toBe(0);
  });

  test("enforces all 6 classroom collaboration modes cleanly for teachers vs learners", () => {
    expect(
      canUserDrawInSessionMode({
        isTeacherOrAdmin: false,
        mode: "teacher_only",
        workspaceKind: "main",
        workspaceLocked: false,
        sessionEnded: false,
      }),
    ).toBe(false);

    expect(
      canUserDrawInSessionMode({
        isTeacherOrAdmin: false,
        mode: "learner_view_only",
        workspaceKind: "main",
        workspaceLocked: false,
        sessionEnded: false,
      }),
    ).toBe(false);

    expect(
      canUserDrawInSessionMode({
        isTeacherOrAdmin: false,
        mode: "learner_annotate",
        workspaceKind: "main",
        workspaceLocked: false,
        sessionEnded: false,
      }),
    ).toBe(true);

    expect(
      canUserDrawInSessionMode({
        isTeacherOrAdmin: false,
        mode: "individual_workspaces",
        workspaceKind: "main",
        workspaceLocked: false,
        sessionEnded: false,
      }),
    ).toBe(false);

    expect(
      canUserDrawInSessionMode({
        isTeacherOrAdmin: false,
        mode: "individual_workspaces",
        workspaceKind: "individual",
        workspaceLocked: false,
        sessionEnded: false,
      }),
    ).toBe(true);

    expect(
      canUserDrawInSessionMode({
        isTeacherOrAdmin: false,
        mode: "group_workspaces",
        workspaceKind: "group",
        workspaceLocked: true,
        sessionEnded: false,
      }),
    ).toBe(false);

    expect(
      canUserDrawInSessionMode({
        isTeacherOrAdmin: true,
        mode: "teacher_only",
        workspaceKind: "main",
        workspaceLocked: true,
        sessionEnded: false,
      }),
    ).toBe(true);
  });
});
