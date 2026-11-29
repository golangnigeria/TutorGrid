import { API_URL } from "@/config/env";
import { AuthApiError } from "@/lib/auth";
import type { MalwareScanStatus } from "@/lib/resources";

export type DensityMode = "early_learners" | "primary" | "middle" | "high_school";
export type LessonStatus = "draft" | "published" | "archived";
export type StageTag =
  | "introduction"
  | "explanation"
  | "demonstration"
  | "guided_practice"
  | "independent_practice"
  | "assessment"
  | "conclusion";

export type BlockType = "rich_text" | "resource_attachment";

export interface CurriculumMapping {
  framework: string;
  code: string;
  label: string;
}

export interface InstructionalMeta {
  learning_objectives: string[];
  expected_outcomes: string[];
  prerequisites: string[];
  teaching_methodology: string;
  assessment_criteria: string[];
  teacher_prep_notes: string;
  curriculum_mappings: CurriculumMapping[];
}

export interface Lesson {
  id: string;
  tenant_id: string;
  created_by_user_id: string;
  updated_by_user_id: string;
  title: string;
  description: string;
  subject: string;
  grade_band: string;
  age_range: string;
  topic: string;
  subtopics: string[];
  estimated_duration_minutes?: number | null;
  density_mode: DensityMode;
  instructional_meta: InstructionalMeta;
  status: LessonStatus;
  draft_revision: number;
  latest_published_version_number: number;
  created_at: string;
  updated_at: string;
}

export interface LessonSection {
  id: string;
  tenant_id?: string;
  lesson_id?: string;
  parent_section_id?: string | null;
  title: string;
  stage_tag?: StageTag | null;
  estimated_minutes?: number | null;
  position: number;
  created_at?: string;
  updated_at?: string;
}

export interface TiptapJSONDoc {
  type: "doc";
  content?: Array<Record<string, unknown>>;
}

export interface ResourceAttachmentPayload {
  resource_id: string;
  caption: string;
  presentation_cue: string;
  filename: string;
  content_type: string;
  size_bytes: number;
}

export interface LessonBlock {
  id: string;
  tenant_id?: string;
  lesson_id?: string;
  section_id: string;
  block_type: BlockType;
  schema_version: number;
  position: number;
  payload: TiptapJSONDoc | ResourceAttachmentPayload;
  created_at?: string;
  updated_at?: string;
}

export interface ResourceRefInfo {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  malware_scan_status: MalwareScanStatus;
  available: boolean;
}

export interface LessonListItem {
  lesson: Lesson;
  can_edit: boolean;
}

export interface LessonDocument {
  lesson: Lesson;
  sections: LessonSection[];
  blocks: LessonBlock[];
  resource_availability: Record<string, ResourceRefInfo>;
  can_edit: boolean;
}

export interface CreateLessonInput {
  title: string;
  description?: string;
  subject?: string;
  grade_band?: string;
  age_range?: string;
  topic?: string;
  subtopics?: string[];
  estimated_duration_minutes?: number | null;
  density_mode?: DensityMode;
  instructional_meta?: Partial<InstructionalMeta>;
}

export interface SaveLessonDraftInput {
  expected_draft_revision: number;
  title: string;
  description: string;
  subject: string;
  grade_band: string;
  age_range: string;
  topic: string;
  subtopics: string[];
  estimated_duration_minutes?: number | null;
  density_mode: DensityMode;
  instructional_meta: InstructionalMeta;
  sections: Array<{
    id: string;
    parent_section_id?: string | null;
    title: string;
    stage_tag?: StageTag | null;
    estimated_minutes?: number | null;
    position: number;
  }>;
  blocks: Array<{
    id: string;
    section_id: string;
    block_type: BlockType;
    schema_version: number;
    position: number;
    payload: TiptapJSONDoc | ResourceAttachmentPayload;
  }>;
}

export const DENSITY_MODE_OPTIONS: Array<{
  value: DensityMode;
  label: string;
  subtitle: string;
}> = [
  { value: "early_learners", label: "Early Learners", subtitle: "Pre-K – Grade 2" },
  { value: "primary", label: "Primary", subtitle: "Grades 3 – 5" },
  { value: "middle", label: "Middle School", subtitle: "Grades 6 – 8" },
  { value: "high_school", label: "High School", subtitle: "Grades 9 – 12" },
];

export const STAGE_TAG_OPTIONS: Array<{ value: StageTag; label: string }> = [
  { value: "introduction", label: "Introduction" },
  { value: "explanation", label: "Explanation" },
  { value: "demonstration", label: "Demonstration" },
  { value: "guided_practice", label: "Guided Practice" },
  { value: "independent_practice", label: "Independent Practice" },
  { value: "assessment", label: "Assessment" },
  { value: "conclusion", label: "Conclusion" },
];

export function stageTagLabel(tag?: StageTag | null): string {
  if (!tag) return "";
  return STAGE_TAG_OPTIONS.find((opt) => opt.value === tag)?.label ?? tag;
}

export function densityModeLabel(mode: DensityMode): string {
  const found = DENSITY_MODE_OPTIONS.find((opt) => opt.value === mode);
  return found ? `${found.label} (${found.subtitle})` : mode;
}

export function emptyRichTextDoc(): TiptapJSONDoc {
  return {
    type: "doc",
    content: [{ type: "paragraph" }],
  };
}

export function emptyInstructionalMeta(): InstructionalMeta {
  return {
    learning_objectives: [],
    expected_outcomes: [],
    prerequisites: [],
    teaching_methodology: "",
    assessment_criteria: [],
    teacher_prep_notes: "",
    curriculum_mappings: [],
  };
}

export function generateStudioId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function requestLessonJSON<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    ...init,
  });

  const payload = (await response.json().catch(() => ({}))) as T & {
    code?: string;
    message?: string;
    error?: { code?: string; message?: string };
  };

  if (!response.ok) {
    throw new AuthApiError(
      response.status,
      payload.error?.code ?? payload.code ?? "REQUEST_FAILED",
      payload.error?.message ?? payload.message ?? `Request failed (HTTP ${response.status})`,
    );
  }

  return payload;
}

export function listLessons(params?: {
  search?: string;
  subject?: string;
  grade_band?: string;
  status?: string;
  limit?: number;
  offset?: number;
}): Promise<{ lessons: LessonListItem[] }> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set("search", params.search.trim());
  if (params?.subject?.trim()) qs.set("subject", params.subject.trim());
  if (params?.grade_band?.trim()) qs.set("grade_band", params.grade_band.trim());
  if (params?.status?.trim()) qs.set("status", params.status.trim());
  if (params?.limit) qs.set("limit", String(params.limit));
  if (params?.offset) qs.set("offset", String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestLessonJSON<{ lessons: LessonListItem[] }>(`/api/v1/lessons${suffix}`);
}

export function createLesson(input: CreateLessonInput): Promise<LessonDocument> {
  return requestLessonJSON<LessonDocument>("/api/v1/lessons", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getLesson(lessonId: string): Promise<LessonDocument> {
  return requestLessonJSON<LessonDocument>(`/api/v1/lessons/${encodeURIComponent(lessonId)}`);
}

export function saveLessonDraft(
  lessonId: string,
  input: SaveLessonDraftInput,
): Promise<LessonDocument> {
  return requestLessonJSON<LessonDocument>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/draft`,
    {
      method: "PUT",
      body: JSON.stringify(input),
    },
  );
}

export function duplicateLesson(lessonId: string): Promise<LessonDocument> {
  return requestLessonJSON<LessonDocument>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/duplicate`,
    { method: "POST" },
  );
}

export function archiveLesson(lessonId: string): Promise<{ lesson: Lesson }> {
  return requestLessonJSON<{ lesson: Lesson }>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/archive`,
    { method: "POST" },
  );
}

export function unarchiveLesson(lessonId: string): Promise<{ lesson: Lesson }> {
  return requestLessonJSON<{ lesson: Lesson }>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/unarchive`,
    { method: "POST" },
  );
}

export function deleteLesson(lessonId: string): Promise<{ status: string }> {
  return requestLessonJSON<{ status: string }>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}`,
    { method: "DELETE" },
  );
}
