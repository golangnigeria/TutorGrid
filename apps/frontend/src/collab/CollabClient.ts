import { Centrifuge, type Subscription } from "centrifuge";
import { AuthApiError } from "@/lib/auth";
import {
  broadcastCollabEphemeral,
  getWorkspaceCatchup,
  mintSessionTokens,
  submitCollabCommand,
  undoCollabWorkspace,
  type CollaborationMode,
  type CollabTokensResponse,
  type SerializedWhiteboardCommand,
  type WhiteboardOp,
  type WhiteboardSession,
  type WhiteboardWorkspace,
  type WorkspaceKind,
} from "@/lib/collab";
import {
  applyWhiteboardCommand,
  type WhiteboardCommand,
} from "@/whiteboard/core/commands";
import {
  createUuid,
  type WhiteboardDocument,
  type WhiteboardObject,
  type WhiteboardPage,
} from "@/whiteboard/core/schema";

export interface RemoteCursorFrame {
  userId: string;
  pageId: string;
  x: number;
  y: number;
  label: string;
  color: string;
  updatedAt: number;
}

export interface RemoteInkPreviewFrame {
  userId: string;
  pageId: string;
  points: number[][];
  color: string;
  size: number;
  tool: "pen" | "highlighter";
  updatedAt: number;
}

export interface RemoteTextFocusFrame {
  userId: string;
  pageId: string;
  objectId: string | null;
  label: string;
  updatedAt: number;
}

export type CollabConnectionState = "connecting" | "connected" | "reconnecting" | "disconnected";

/**
 * Converts a strongly typed frontend WhiteboardCommand into the canonical Go backend command envelope.
 */
export function serializeWhiteboardCommand(
  cmd: WhiteboardCommand,
  commandId = createUuid(),
): { command_id: string; type: string; page_id?: string; payload: unknown } {
  switch (cmd.type) {
    case "page.add":
      return { command_id: commandId, type: "page.add", payload: cmd.page ?? {} };
    case "page.rename":
      return {
        command_id: commandId,
        type: "page.rename",
        page_id: cmd.page_id,
        payload: { name: cmd.name },
      };
    case "page.delete":
      return {
        command_id: commandId,
        type: "page.delete",
        page_id: cmd.page_id,
        payload: {},
      };
    case "page.set_background":
      return {
        command_id: commandId,
        type: "page.set_background",
        page_id: cmd.page_id,
        payload: cmd.background,
      };
    case "object.upsert":
      return {
        command_id: commandId,
        type: "object.upsert",
        page_id: cmd.page_id,
        payload: cmd.object,
      };
    case "object.upsert_many":
      return {
        command_id: commandId,
        type: "object.upsert_many",
        page_id: cmd.page_id,
        payload: { objects: cmd.objects },
      };
    case "object.patch":
      return {
        command_id: commandId,
        type: "object.patch",
        page_id: cmd.page_id,
        payload: { object_ids: cmd.object_ids, patch: cmd.patch },
      };
    case "object.delete":
      return {
        command_id: commandId,
        type: "object.delete",
        page_id: cmd.page_id,
        payload: { object_ids: cmd.object_ids },
      };
    case "permission.set_object":
      return {
        command_id: commandId,
        type: "permission.set_object",
        page_id: cmd.page_id,
        payload: { object_ids: cmd.object_ids, permissions: cmd.permissions },
      };
    default:
      return {
        command_id: commandId,
        type: cmd.type,
        page_id: "page_id" in cmd ? cmd.page_id : undefined,
        payload: cmd,
      };
  }
}

/**
 * Applies a server-sequenced WhiteboardOp deterministically onto a canonical WhiteboardDocument.
 */
export function applyServerOpToDocument(
  doc: WhiteboardDocument,
  op: WhiteboardOp | SerializedWhiteboardCommand,
): WhiteboardDocument {
  const cmd = "command" in op ? op.command : op;
  const pageId = cmd.page_id ?? "";
  const p = (cmd.payload ?? {}) as Record<string, unknown>;

  switch (cmd.type) {
    case "page.add":
      return applyWhiteboardCommand(doc, {
        type: "page.add",
        page: cmd.payload as WhiteboardPage,
      });
    case "page.rename":
      return applyWhiteboardCommand(doc, {
        type: "page.rename",
        page_id: pageId,
        name: String(p.name ?? "Page"),
      });
    case "page.delete":
      return applyWhiteboardCommand(doc, {
        type: "page.delete",
        page_id: pageId,
      });
    case "page.set_background":
      return applyWhiteboardCommand(doc, {
        type: "page.set_background",
        page_id: pageId,
        background: p as unknown as WhiteboardPage["background"],
      });
    case "object.upsert":
      return applyWhiteboardCommand(doc, {
        type: "object.upsert",
        page_id: pageId,
        object: cmd.payload as WhiteboardObject,
      });
    case "object.upsert_many":
      return applyWhiteboardCommand(doc, {
        type: "object.upsert_many",
        page_id: pageId,
        objects: (p.objects as WhiteboardObject[]) ?? [],
      });
    case "object.patch":
      return applyWhiteboardCommand(doc, {
        type: "object.patch",
        page_id: pageId,
        object_ids: (p.object_ids as string[]) ?? [],
        patch: (p.patch as Record<string, unknown>) ?? {},
      });
    case "object.delete":
      return applyWhiteboardCommand(doc, {
        type: "object.delete",
        page_id: pageId,
        object_ids: (p.object_ids as string[]) ?? [],
      });
    case "permission.set_object":
      return applyWhiteboardCommand(doc, {
        type: "permission.set_object",
        page_id: pageId,
        object_ids: Array.isArray(p.object_ids)
          ? (p.object_ids as string[])
          : p.object_id
            ? [String(p.object_id)]
            : [],
        permissions: p.permissions as WhiteboardObject["permissions"],
      });
    default:
      return doc;
  }
}

/**
 * Pure client-side capability hint aligned with Go's authoritative 6-mode rules.
 * Never treated as final security (Go enforces all rules server-side).
 */
export function canUserDrawInSessionMode(input: {
  isTeacherOrAdmin: boolean;
  mode: CollaborationMode;
  workspaceKind: WorkspaceKind;
  workspaceLocked: boolean;
  sessionEnded: boolean;
}): boolean {
  if (input.sessionEnded) return false;
  if (input.isTeacherOrAdmin) return true;
  if (input.workspaceLocked) return false;
  switch (input.mode) {
    case "teacher_only":
    case "learner_view_only":
      return false;
    case "learner_annotate":
    case "selected_objects":
      return input.workspaceKind === "main";
    case "individual_workspaces":
      return input.workspaceKind === "individual";
    case "group_workspaces":
      return input.workspaceKind === "group";
  }
}

interface PendingCommandItem {
  commandId: string;
  serialized: { command_id: string; type: string; page_id?: string; payload: unknown };
  cmd: WhiteboardCommand;
}

interface CollabClientCallbacks {
  onConnectionState?: (state: CollabConnectionState) => void;
  onSessionUpdated?: (session: WhiteboardSession) => void;
  onWorkspaceCreated?: (workspace: WhiteboardWorkspace) => void;
  onWorkspaceLocked?: (workspaceId: string, locked: boolean) => void;
  onDocumentSync?: (doc: WhiteboardDocument, seq: number) => void;
  onRemoteEphemeral?: (frame: {
    userId: string;
    kind: "cursor" | "ink_preview" | "text_focus";
    pageId: string;
    payload: Record<string, unknown>;
  }) => void;
  onActivityEvent?: (eventType: string, payload: Record<string, unknown>) => void;
  onPermissionRollback?: (message: string) => void;
}

const MAX_OFFLINE_QUEUE = 50;

/**
 * Reusable Collaboration Core frontend adapter managing Centrifugo WebSockets,
 * optimistic sequencing, bounded offline queue + permission-revocation rollback,
 * reconnect catch-up, and ~45ms throttled ephemeral frames.
 */
export class CollabClient {
  private readonly sessionId: string;
  private readonly callbacks: CollabClientCallbacks;
  private centrifuge: Centrifuge | null = null;
  private sessionSub: Subscription | null = null;
  private workspaceSub: Subscription | null = null;

  private activeWorkspaceId: string | null = null;
  private authoritativeSeq = 0;
  private authoritativeDoc: WhiteboardDocument | null = null;
  private pendingQueue: PendingCommandItem[] = [];
  private flushing = false;
  private disposed = false;

  private cachedTokens: CollabTokensResponse | null = null;
  private lastCursorAt = 0;
  private lastInkAt = 0;

  constructor(sessionId: string, callbacks: CollabClientCallbacks) {
    this.sessionId = sessionId;
    this.callbacks = callbacks;
  }

  public getSeq(): number {
    return this.authoritativeSeq;
  }

  public getPendingCount(): number {
    return this.pendingQueue.length;
  }

  public async connect(workspaceId: string, initialDoc: WhiteboardDocument, initialSeq: number): Promise<void> {
    this.activeWorkspaceId = workspaceId;
    this.authoritativeDoc = initialDoc;
    this.authoritativeSeq = initialSeq;

    try {
      const tokens = await mintSessionTokens(this.sessionId);
      if (this.disposed) return;
      this.cachedTokens = tokens;

      this.callbacks.onConnectionState?.("connecting");
      const client = new Centrifuge(tokens.ws_url, {
        token: tokens.connection_token,
        getToken: async () => {
          const fresh = await mintSessionTokens(this.sessionId);
          this.cachedTokens = fresh;
          return fresh.connection_token;
        },
      });

      client.on("connected", () => {
        this.callbacks.onConnectionState?.("connected");
        void this.flushQueue();
      });
      client.on("connecting", () => {
        this.callbacks.onConnectionState?.("reconnecting");
      });
      client.on("disconnected", () => {
        this.callbacks.onConnectionState?.("disconnected");
      });

      this.centrifuge = client;
      this.subscribeSessionChannel(tokens);
      this.subscribeWorkspaceChannel(workspaceId, tokens);
      client.connect();
    } catch {
      this.callbacks.onConnectionState?.("disconnected");
    }
  }

  public async switchWorkspace(workspace: WhiteboardWorkspace): Promise<void> {
    this.activeWorkspaceId = workspace.id;
    this.authoritativeDoc = workspace.document;
    this.authoritativeSeq = workspace.current_seq;
    this.pendingQueue = [];

    if (this.workspaceSub && this.centrifuge) {
      this.centrifuge.removeSubscription(this.workspaceSub);
      this.workspaceSub = null;
    }
    const tokens = await mintSessionTokens(this.sessionId).catch(() => this.cachedTokens);
    if (this.disposed || !tokens || !this.centrifuge) return;
    this.cachedTokens = tokens;
    this.subscribeWorkspaceChannel(workspace.id, tokens);
    await this.catchUpActiveWorkspace();
  }

  private subscribeSessionChannel(tokens: CollabTokensResponse): void {
    if (!this.centrifuge) return;
    const sub = this.centrifuge.newSubscription(tokens.session_channel, {
      token: tokens.session_token,
      getToken: async () => {
        const fresh = await mintSessionTokens(this.sessionId);
        this.cachedTokens = fresh;
        return fresh.session_token;
      },
    });
    sub.on("publication", (ctx) => {
      const msg = (ctx.data ?? {}) as { type?: string; payload?: Record<string, unknown> };
      if (msg.type === "session.mode_updated" || msg.type === "session.ended") {
        const sess = msg.payload?.session as WhiteboardSession | undefined;
        if (sess) this.callbacks.onSessionUpdated?.(sess);
      } else if (msg.type === "session.workspace_created") {
        const ws = msg.payload?.workspace as WhiteboardWorkspace | undefined;
        if (ws) this.callbacks.onWorkspaceCreated?.(ws);
      } else if (msg.type?.startsWith("activity.")) {
        this.callbacks.onActivityEvent?.(msg.type, msg.payload ?? {});
      }
    });
    sub.subscribe();
    this.sessionSub = sub;
  }

  private subscribeWorkspaceChannel(workspaceId: string, tokens: CollabTokensResponse): void {
    if (!this.centrifuge) return;
    const channel = tokens.workspace_channels[workspaceId];
    const token = tokens.workspace_tokens[workspaceId];
    if (!channel || !token) return;

    const sub = this.centrifuge.newSubscription(channel, {
      token,
      getToken: async () => {
        const fresh = await mintSessionTokens(this.sessionId);
        this.cachedTokens = fresh;
        return fresh.workspace_tokens[workspaceId] ?? "";
      },
    });

    sub.on("subscribed", () => {
      void this.catchUpActiveWorkspace();
    });

    sub.on("publication", (ctx) => {
      if (this.activeWorkspaceId !== workspaceId) return;
      const msg = (ctx.data ?? {}) as { type?: string; payload?: Record<string, unknown> };
      if (msg.type === "workspace.op") {
        const op = msg.payload?.op as WhiteboardOp | undefined;
        if (op) this.ingestServerOp(op);
      } else if (msg.type === "workspace.locked") {
        const locked = Boolean(msg.payload?.locked);
        this.callbacks.onWorkspaceLocked?.(workspaceId, locked);
      } else if (msg.type === "workspace.ephemeral") {
        const kind = msg.payload?.kind as "cursor" | "ink_preview" | "text_focus" | undefined;
        const userId = String(msg.payload?.user_id ?? "");
        const pageId = String(msg.payload?.page_id ?? "");
        const payload = (msg.payload?.payload as Record<string, unknown>) ?? {};
        if (kind && userId) {
          this.callbacks.onRemoteEphemeral?.({ userId, kind, pageId, payload });
        }
      }
    });

    sub.subscribe();
    this.workspaceSub = sub;
  }

  private ingestServerOp(op: WhiteboardOp): void {
    if (!this.authoritativeDoc) return;
    if (op.seq <= this.authoritativeSeq) return;

    if (op.seq > this.authoritativeSeq + 1) {
      // Gap detected — run authoritative catchup cleanly
      void this.catchUpActiveWorkspace();
      return;
    }

    this.authoritativeDoc = applyServerOpToDocument(this.authoritativeDoc, op);
    this.authoritativeSeq = op.seq;
    this.pendingQueue = this.pendingQueue.filter((q) => q.commandId !== op.command_id);
    this.emitEffectiveDocument();
  }

  private emitEffectiveDocument(): void {
    if (!this.authoritativeDoc) return;
    let effective = this.authoritativeDoc;
    for (const item of this.pendingQueue) {
      effective = applyWhiteboardCommand(effective, item.cmd);
    }
    this.callbacks.onDocumentSync?.(effective, this.authoritativeSeq);
  }

  public async catchUpActiveWorkspace(): Promise<void> {
    const wsId = this.activeWorkspaceId;
    if (!wsId || this.disposed) return;

    try {
      const catchup = await getWorkspaceCatchup(wsId, this.authoritativeSeq);
      if (this.activeWorkspaceId !== wsId || this.disposed) return;

      let nextDoc = catchup.workspace.document;
      if (
        this.authoritativeDoc &&
        catchup.tail_ops.length > 0 &&
        catchup.tail_ops[0].seq === this.authoritativeSeq + 1
      ) {
        nextDoc = this.authoritativeDoc;
        for (const op of catchup.tail_ops) {
          nextDoc = applyServerOpToDocument(nextDoc, op);
        }
      }

      this.authoritativeDoc = nextDoc;
      this.authoritativeSeq = catchup.current_seq;
      this.emitEffectiveDocument();
    } catch {
      // Keep current local state until next reconnect trigger
    }
  }

  public async submitCommand(cmd: WhiteboardCommand): Promise<void> {
    const wsId = this.activeWorkspaceId;
    if (!wsId || !this.authoritativeDoc) return;

    if (this.pendingQueue.length >= MAX_OFFLINE_QUEUE) {
      this.callbacks.onPermissionRollback?.("Offline edit queue limit reached (50 operations). Reconnect to sync.");
      return;
    }

    const commandId = createUuid();
    const serialized = serializeWhiteboardCommand(cmd, commandId);
    this.pendingQueue.push({ commandId, serialized, cmd });
    this.emitEffectiveDocument();

    await this.flushQueue();
  }

  public async flushQueue(): Promise<void> {
    if (this.flushing || !this.activeWorkspaceId || this.pendingQueue.length === 0) {
      return;
    }
    this.flushing = true;
    const wsId = this.activeWorkspaceId;
    try {
      while (this.pendingQueue.length > 0 && this.activeWorkspaceId === wsId && !this.disposed) {
        const next = this.pendingQueue[0];
        try {
          const result = await submitCollabCommand(wsId, next.serialized);
          this.pendingQueue.shift();
          this.authoritativeDoc = result.document;
          this.authoritativeSeq = result.current_seq;
          this.emitEffectiveDocument();
        } catch (err) {
          if (err instanceof AuthApiError && (err.status === 403 || err.status === 400 || err.status === 409)) {
            // Permission revoked or invalid while queued — roll back cleanly!
            this.pendingQueue.shift();
            this.emitEffectiveDocument();
            this.callbacks.onPermissionRollback?.(
              err.message || "Your pending board change was rejected because permissions changed.",
            );
          } else {
            // Network/transient outage — preserve remaining bounded queue until reconnect
            break;
          }
        }
      }
    } finally {
      this.flushing = false;
    }
  }

  public async undo(scope: "individual" | "global"): Promise<void> {
    if (!this.activeWorkspaceId) return;
    const res = await undoCollabWorkspace(this.activeWorkspaceId, scope);
    this.authoritativeDoc = res.document;
    this.authoritativeSeq = res.current_seq;
    this.emitEffectiveDocument();
  }

  public emitCursor(pageId: string, x: number, y: number, label: string, color: string): void {
    const now = Date.now();
    if (!this.activeWorkspaceId || now - this.lastCursorAt < 45) return;
    this.lastCursorAt = now;
    void broadcastCollabEphemeral(this.activeWorkspaceId, {
      kind: "cursor",
      page_id: pageId,
      payload: { x: Math.round(x), y: Math.round(y), label, color },
    }).catch(() => {});
  }

  public emitInkPreview(
    pageId: string,
    points: number[][],
    color: string,
    size: number,
    tool: "pen" | "highlighter",
    force = false,
  ): void {
    const now = Date.now();
    if (!this.activeWorkspaceId || (!force && now - this.lastInkAt < 45)) return;
    this.lastInkAt = now;
    void broadcastCollabEphemeral(this.activeWorkspaceId, {
      kind: "ink_preview",
      page_id: pageId,
      payload: { points, color, size, tool },
    }).catch(() => {});
  }

  public emitTextFocus(pageId: string, objectId: string | null, label: string): void {
    if (!this.activeWorkspaceId) return;
    void broadcastCollabEphemeral(this.activeWorkspaceId, {
      kind: "text_focus",
      page_id: pageId,
      payload: { object_id: objectId, label },
    }).catch(() => {});
  }

  public disconnect(): void {
    this.disposed = true;
    if (this.centrifuge) {
      this.centrifuge.disconnect();
      this.centrifuge = null;
    }
    this.sessionSub?.unsubscribe();
    this.sessionSub = null;
    this.workspaceSub = null;
  }
}
