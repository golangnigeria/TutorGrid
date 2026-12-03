import { API_URL } from "@/config/env";
import { AuthApiError } from "@/lib/auth";
import type { ResourceRefInfo } from "@/lib/lessons";
import type { WhiteboardBoardDetail } from "@/lib/whiteboards";
import type { WhiteboardDocument } from "@/whiteboard/core/schema";

export type CollaborationMode =
  | "teacher_only"
  | "learner_view_only"
  | "learner_annotate"
  | "selected_objects"
  | "individual_workspaces"
  | "group_workspaces";

export type WorkspaceKind = "main" | "individual" | "group";
export type WhiteboardSessionStatus = "active" | "paused" | "ended";

export interface MediaTokenResult {
  url: string;
  room_name: string;
  identity: string;
  token: string;
  expires_at: number;
}

export interface WhiteboardSession {
  id: string;
  tenant_id: string;
  source_board_id?: string | null;
  source_version_id?: string | null;
  source_version_number?: number | null;
  host_user_id: string;
  title: string;
  collaboration_mode: CollaborationMode;
  status: WhiteboardSessionStatus;
  active_page_id: string;
  follow_teacher: boolean;
  main_workspace_id?: string | null;
  livekit_room_name?: string;
  created_at: string;
  updated_at: string;
  ended_at?: string | null;
}

export interface WhiteboardWorkspace {
  id: string;
  tenant_id: string;
  session_id: string;
  workspace_kind: WorkspaceKind;
  owner_user_id?: string | null;
  group_label: string;
  member_user_ids: string[];
  current_seq: number;
  snapshot_seq: number;
  schema_version: number;
  document: WhiteboardDocument;
  locked: boolean;
  created_at: string;
  updated_at: string;
}

export interface SerializedWhiteboardCommand {
  id: string;
  type: string;
  page_id?: string;
  payload: unknown;
}

export interface WhiteboardOp {
  id: string;
  tenant_id: string;
  workspace_id: string;
  seq: number;
  actor_user_id: string;
  actor_role: string;
  command_id: string;
  command_type: string;
  page_id: string;
  command: SerializedWhiteboardCommand;
  hlc_ts: string;
  reverted_by_seq?: number | null;
  created_at: string;
}

export interface WhiteboardCollabSnapshot {
  id: string;
  tenant_id: string;
  workspace_id: string;
  snapshot_seq: number;
  schema_version: number;
  document: WhiteboardDocument;
  created_at: string;
}

export interface CollabSessionDetail {
  session: WhiteboardSession;
  workspaces: WhiteboardWorkspace[];
  resource_availability: Record<string, ResourceRefInfo>;
  can_manage: boolean;
}

export interface CollabTokensResponse {
  ws_url: string;
  connection_token: string;
  session_channel: string;
  session_token: string;
  workspace_tokens: Record<string, string>;
  workspace_channels: Record<string, string>;
  expires_in_seconds: number;
  media?: MediaTokenResult | null;
}

export interface CollabCatchupResponse {
  workspace: WhiteboardWorkspace;
  snapshot?: WhiteboardCollabSnapshot | null;
  tail_ops: WhiteboardOp[];
  current_seq: number;
}

export interface CollabCommandResult {
  op: WhiteboardOp;
  deduplicated: boolean;
  current_seq: number;
  document: WhiteboardDocument;
}

async function collabRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    ...init,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = (await response.json().catch(() => ({}))) as T & {
    code?: string;
    message?: string;
    error?: { code?: string; message?: string };
  };

  if (!response.ok) {
    throw new AuthApiError(
      response.status,
      payload.error?.code ?? payload.code ?? "REQUEST_FAILED",
      payload.error?.message ??
        payload.message ??
        `Request failed (HTTP ${response.status})`,
    );
  }
  return payload;
}

export function launchBoardSession(
  boardId: string,
  input?: {
    version_number?: number;
    title?: string;
    collaboration_mode?: CollaborationMode;
  },
): Promise<CollabSessionDetail> {
  return collabRequest<CollabSessionDetail>(
    `/api/v1/whiteboards/${encodeURIComponent(boardId)}/sessions`,
    {
      method: "POST",
      body: JSON.stringify(input ?? {}),
    },
  );
}

export function listBoardSessions(
  boardId: string,
): Promise<{ sessions: WhiteboardSession[] }> {
  return collabRequest<{ sessions: WhiteboardSession[] }>(
    `/api/v1/whiteboards/${encodeURIComponent(boardId)}/sessions`,
  );
}

export function getCollabSession(sessionId: string): Promise<CollabSessionDetail> {
  return collabRequest<CollabSessionDetail>(
    `/api/v1/collab/sessions/${encodeURIComponent(sessionId)}`,
  );
}

export function updateSessionMode(
  sessionId: string,
  input: {
    collaboration_mode: CollaborationMode;
    active_page_id?: string;
    follow_teacher?: boolean;
  },
): Promise<{ session: WhiteboardSession }> {
  return collabRequest<{ session: WhiteboardSession }>(
    `/api/v1/collab/sessions/${encodeURIComponent(sessionId)}/mode`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}

export function createSessionWorkspace(
  sessionId: string,
  input: {
    workspace_kind: "individual" | "group";
    owner_user_id?: string;
    group_label?: string;
    member_user_ids?: string[];
  },
): Promise<{ workspace: WhiteboardWorkspace }> {
  return collabRequest<{ workspace: WhiteboardWorkspace }>(
    `/api/v1/collab/sessions/${encodeURIComponent(sessionId)}/workspaces`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function setWorkspaceLocked(
  workspaceId: string,
  locked: boolean,
): Promise<{ workspace: WhiteboardWorkspace }> {
  return collabRequest<{ workspace: WhiteboardWorkspace }>(
    `/api/v1/collab/workspaces/${encodeURIComponent(workspaceId)}/lock`,
    {
      method: "POST",
      body: JSON.stringify({ locked }),
    },
  );
}

export function endCollabSession(
  sessionId: string,
): Promise<{ session: WhiteboardSession }> {
  return collabRequest<{ session: WhiteboardSession }>(
    `/api/v1/collab/sessions/${encodeURIComponent(sessionId)}/end`,
    { method: "POST" },
  );
}

export function saveSessionCopyBack(
  sessionId: string,
  input: { workspace_id: string; title?: string },
): Promise<WhiteboardBoardDetail> {
  return collabRequest<WhiteboardBoardDetail>(
    `/api/v1/collab/sessions/${encodeURIComponent(sessionId)}/save-back`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function mintSessionTokens(
  sessionId: string,
): Promise<CollabTokensResponse> {
  return collabRequest<CollabTokensResponse>(
    `/api/v1/collab/sessions/${encodeURIComponent(sessionId)}/tokens`,
    { method: "POST" },
  );
}

export function getWorkspaceCatchup(
  workspaceId: string,
  sinceSeq = 0,
): Promise<CollabCatchupResponse> {
  return collabRequest<CollabCatchupResponse>(
    `/api/v1/collab/workspaces/${encodeURIComponent(workspaceId)}/catchup?since_seq=${sinceSeq}`,
  );
}

export function submitCollabCommand(
  workspaceId: string,
  input: {
    command_id: string;
    type: string;
    page_id?: string;
    payload: unknown;
  },
): Promise<CollabCommandResult> {
  return collabRequest<CollabCommandResult>(
    `/api/v1/collab/workspaces/${encodeURIComponent(workspaceId)}/commands`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function undoCollabWorkspace(
  workspaceId: string,
  scope: "individual" | "global" = "individual",
): Promise<CollabCommandResult> {
  return collabRequest<CollabCommandResult>(
    `/api/v1/collab/workspaces/${encodeURIComponent(workspaceId)}/undo`,
    {
      method: "POST",
      body: JSON.stringify({ scope }),
    },
  );
}

export function broadcastCollabEphemeral(
  workspaceId: string,
  input: {
    kind: "cursor" | "ink_preview" | "text_focus";
    page_id: string;
    payload: unknown;
  },
): Promise<void> {
  return collabRequest<void>(
    `/api/v1/collab/workspaces/${encodeURIComponent(workspaceId)}/ephemeral`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}
