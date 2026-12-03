import { API_URL } from "@/config/env";
import { AuthApiError } from "@/lib/auth";
import type { ResourceRefInfo } from "@/lib/lessons";
import type {
  WhiteboardDensityMode,
  WhiteboardDocument,
  WhiteboardStatus,
  WhiteboardTemplate,
  WhiteboardTheme,
} from "@/whiteboard/core/schema";

export interface WhiteboardBoard {
  id: string;
  tenant_id: string;
  created_by_user_id: string;
  updated_by_user_id: string;
  lesson_id?: string | null;
  source_lesson_version_id?: string | null;
  source_lesson_version_number?: number | null;
  title: string;
  description: string;
  subject: string;
  grade_band: string;
  density_mode: WhiteboardDensityMode;
  schema_version: number;
  status: WhiteboardStatus;
  draft_revision: number;
  latest_published_version_number: number;
  latest_published_version_id?: string | null;
  page_count: number;
  object_count: number;
  created_at: string;
  updated_at: string;
}

export interface WhiteboardListItem {
  board: WhiteboardBoard;
  can_edit: boolean;
}

export interface WhiteboardBoardDetail {
  board: WhiteboardBoard;
  document: WhiteboardDocument;
  resource_availability?: Record<string, ResourceRefInfo>;
  can_edit: boolean;
}

export interface WhiteboardSnapshot {
  title: string;
  description: string;
  subject: string;
  grade_band: string;
  density_mode: WhiteboardDensityMode;
  document: WhiteboardDocument;
}

export interface WhiteboardVersionSummary {
  id: string;
  tenant_id: string;
  board_id: string;
  version_number: number;
  published_by_user_id: string;
  change_summary: string;
  snapshot_schema_version: number;
  created_at: string;
}

export interface WhiteboardVersionDetail {
  version: WhiteboardVersionSummary;
  snapshot: WhiteboardSnapshot;
  resource_availability?: Record<string, ResourceRefInfo>;
}

export interface CreateWhiteboardInput {
  title: string;
  description?: string;
  subject?: string;
  grade_band?: string;
  density_mode?: WhiteboardDensityMode;
  lesson_id?: string | null;
  source_lesson_version_id?: string | null;
  source_lesson_version_number?: number | null;
  template?: WhiteboardTemplate;
  theme?: WhiteboardTheme;
  document?: WhiteboardDocument;
}

export interface SaveWhiteboardDraftInput {
  expected_draft_revision: number;
  title: string;
  description: string;
  subject: string;
  grade_band: string;
  density_mode: WhiteboardDensityMode;
  lesson_id?: string | null;
  source_lesson_version_id?: string | null;
  source_lesson_version_number?: number | null;
  document: WhiteboardDocument;
}

async function wbRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let code = "REQUEST_FAILED";
    try {
      const payload = (await response.json()) as {
        message?: string;
        code?: string;
      };
      if (payload.message) message = payload.message;
      if (payload.code) code = payload.code;
    } catch {
      // Ignore non-JSON error body
    }
    throw new AuthApiError(response.status, code, message);
  }

  return (await response.json()) as T;
}

export async function listWhiteboards(params?: {
  search?: string;
  subject?: string;
  grade_band?: string;
  status?: string;
  lesson_id?: string;
  limit?: number;
  offset?: number;
}): Promise<WhiteboardListItem[]> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set("search", params.search);
  if (params?.subject) qs.set("subject", params.subject);
  if (params?.grade_band) qs.set("grade_band", params.grade_band);
  if (params?.status) qs.set("status", params.status);
  if (params?.lesson_id) qs.set("lesson_id", params.lesson_id);
  if (params?.limit) qs.set("limit", String(params.limit));
  if (params?.offset) qs.set("offset", String(params.offset));
  const query = qs.toString();
  const data = await wbRequest<{ boards: WhiteboardListItem[] }>(
    `/api/v1/whiteboards${query ? `?${query}` : ""}`,
  );
  return data.boards ?? [];
}

export async function createWhiteboard(
  input: CreateWhiteboardInput,
): Promise<WhiteboardBoardDetail> {
  return wbRequest<WhiteboardBoardDetail>("/api/v1/whiteboards", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function getWhiteboard(
  boardId: string,
): Promise<WhiteboardBoardDetail> {
  return wbRequest<WhiteboardBoardDetail>(`/api/v1/whiteboards/${boardId}`);
}

export async function saveWhiteboardDraft(
  boardId: string,
  input: SaveWhiteboardDraftInput,
): Promise<WhiteboardBoardDetail> {
  return wbRequest<WhiteboardBoardDetail>(
    `/api/v1/whiteboards/${boardId}/draft`,
    {
      method: "PUT",
      body: JSON.stringify(input),
    },
  );
}

export async function publishWhiteboard(
  boardId: string,
  input: { expected_draft_revision?: number; change_summary?: string },
): Promise<{ board: WhiteboardBoard; version: WhiteboardVersionSummary }> {
  return wbRequest<{ board: WhiteboardBoard; version: WhiteboardVersionSummary }>(
    `/api/v1/whiteboards/${boardId}/publish`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export async function listWhiteboardVersions(
  boardId: string,
): Promise<WhiteboardVersionSummary[]> {
  const data = await wbRequest<{ versions: WhiteboardVersionSummary[] }>(
    `/api/v1/whiteboards/${boardId}/versions`,
  );
  return data.versions ?? [];
}

export async function getWhiteboardVersion(
  boardId: string,
  versionNumber: number,
): Promise<WhiteboardVersionDetail> {
  return wbRequest<WhiteboardVersionDetail>(
    `/api/v1/whiteboards/${boardId}/versions/${versionNumber}`,
  );
}

export async function restoreWhiteboardVersion(
  boardId: string,
  versionNumber: number,
  expectedDraftRevision: number,
): Promise<WhiteboardBoardDetail> {
  return wbRequest<WhiteboardBoardDetail>(
    `/api/v1/whiteboards/${boardId}/versions/${versionNumber}/restore`,
    {
      method: "POST",
      body: JSON.stringify({ expected_draft_revision: expectedDraftRevision }),
    },
  );
}

export async function duplicateWhiteboard(
  boardId: string,
): Promise<WhiteboardBoardDetail> {
  return wbRequest<WhiteboardBoardDetail>(
    `/api/v1/whiteboards/${boardId}/duplicate`,
    {
      method: "POST",
    },
  );
}

export async function archiveWhiteboard(
  boardId: string,
): Promise<WhiteboardBoard> {
  const data = await wbRequest<{ board: WhiteboardBoard }>(
    `/api/v1/whiteboards/${boardId}/archive`,
    { method: "POST" },
  );
  return data.board;
}

export async function unarchiveWhiteboard(
  boardId: string,
): Promise<WhiteboardBoard> {
  const data = await wbRequest<{ board: WhiteboardBoard }>(
    `/api/v1/whiteboards/${boardId}/unarchive`,
    { method: "POST" },
  );
  return data.board;
}

export async function deleteWhiteboard(boardId: string): Promise<void> {
  await wbRequest<{ status: string }>(`/api/v1/whiteboards/${boardId}`, {
    method: "DELETE",
  });
}
