import { API_URL } from "@/config/env";
import { AuthApiError } from "@/lib/auth";
import type { MalwareScanStatus } from "@/lib/resources";
import type { ActivityGameplayMode, ActivityType } from "@/lib/activities";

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

export type BlockType =
  | "rich_text"
  | "resource_attachment"
  | "math_equation"
  | "code_snippet"
  | "table"
  | "worked_example"
  | "teacher_note"
  | "whiteboard_ref"
  | "activity_ref";

export type TeacherNoteType = "prep" | "pacing" | "differentiation" | "answer_key";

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
  latest_published_version_id?: string | null;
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

export interface MathEquationPayload {
  latex: string;
  display_mode: "block" | "inline";
  caption: string;
}

export interface CodeSnippetPayload {
  language: string;
  code: string;
  filename: string;
  show_line_numbers: boolean;
}

export interface TablePayload {
  headers: string[];
  rows: string[][];
  caption: string;
}

export interface WorkedExampleStep {
  label: string;
  explanation: string;
  latex: string;
}

export interface WorkedExamplePayload {
  prompt: string;
  steps: WorkedExampleStep[];
  final_answer: string;
}

export interface TeacherNotePayload {
  note_type: TeacherNoteType;
  body: TiptapJSONDoc;
}

export interface WhiteboardRefPayload {
  board_id: string;
  title: string;
  page_count: number;
  caption: string;
  presentation_cue: string;
}

export interface ActivityRefPayload {
  activity_id: string;
  activity_version_id?: string | null;
  activity_type: ActivityType;
  title: string;
  default_gameplay_mode?: ActivityGameplayMode;
  caption?: string;
}

export type LessonBlockPayload =
  | TiptapJSONDoc
  | ResourceAttachmentPayload
  | MathEquationPayload
  | CodeSnippetPayload
  | TablePayload
  | WorkedExamplePayload
  | TeacherNotePayload
  | WhiteboardRefPayload
  | ActivityRefPayload;

export interface LessonBlock {
  id: string;
  tenant_id?: string;
  lesson_id?: string;
  section_id: string;
  block_type: BlockType;
  schema_version: number;
  position: number;
  payload: LessonBlockPayload;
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

export interface LessonSnapshot {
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
  sections: LessonSection[];
  blocks: LessonBlock[];
}

export interface LessonVersionSummary {
  id: string;
  tenant_id: string;
  lesson_id: string;
  version_number: number;
  published_by_user_id: string;
  change_summary: string;
  snapshot_schema_version: number;
  created_at: string;
}

export interface LessonVersionDetail {
  version: LessonVersionSummary;
  snapshot: LessonSnapshot;
  resource_availability: Record<string, ResourceRefInfo>;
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
    payload: LessonBlockPayload;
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

export const CODE_LANGUAGE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "python", label: "Python" },
  { value: "javascript", label: "JavaScript" },
  { value: "typescript", label: "TypeScript" },
  { value: "go", label: "Go" },
  { value: "java", label: "Java" },
  { value: "c", label: "C" },
  { value: "cpp", label: "C++" },
  { value: "csharp", label: "C#" },
  { value: "sql", label: "SQL" },
  { value: "html", label: "HTML" },
  { value: "css", label: "CSS" },
  { value: "json", label: "JSON" },
  { value: "bash", label: "Bash / Shell" },
  { value: "rust", label: "Rust" },
  { value: "ruby", label: "Ruby" },
  { value: "r", label: "R" },
  { value: "matlab", label: "MATLAB" },
  { value: "pseudocode", label: "Pseudocode" },
  { value: "plaintext", label: "Plain Text" },
];

export const TEACHER_NOTE_TYPE_OPTIONS: Array<{ value: TeacherNoteType; label: string }> = [
  { value: "prep", label: "Preparation" },
  { value: "pacing", label: "Pacing Cue" },
  { value: "differentiation", label: "Differentiation" },
  { value: "answer_key", label: "Answer Key" },
];

export function stageTagLabel(tag?: StageTag | null): string {
  if (!tag) return "";
  return STAGE_TAG_OPTIONS.find((opt) => opt.value === tag)?.label ?? tag;
}

export function densityModeLabel(mode: DensityMode): string {
  const found = DENSITY_MODE_OPTIONS.find((opt) => opt.value === mode);
  return found ? `${found.label} (${found.subtitle})` : mode;
}

export function blockTypeLabel(blockType: BlockType): string {
  switch (blockType) {
    case "rich_text":
      return "Rich Text";
    case "resource_attachment":
      return "Reference Attachment";
    case "math_equation":
      return "Math Equation (KaTeX)";
    case "code_snippet":
      return "Code Snippet";
    case "table":
      return "Structured Table";
    case "worked_example":
      return "Worked Example";
    case "teacher_note":
      return "Teacher Only Note";
    case "whiteboard_ref":
      return "Educational Whiteboard";
    case "activity_ref":
      return "Activity / Game";
  }
}

export function emptyRichTextDoc(): TiptapJSONDoc {
  return {
    type: "doc",
    content: [{ type: "paragraph" }],
  };
}

export function defaultMathEquationPayload(): MathEquationPayload {
  return {
    latex: "",
    display_mode: "block",
    caption: "",
  };
}

export function defaultCodeSnippetPayload(): CodeSnippetPayload {
  return {
    language: "python",
    code: "",
    filename: "",
    show_line_numbers: true,
  };
}

export function defaultTablePayload(): TablePayload {
  return {
    headers: ["Column 1", "Column 2"],
    rows: [
      ["", ""],
      ["", ""],
    ],
    caption: "",
  };
}

export function defaultWorkedExamplePayload(): WorkedExamplePayload {
  return {
    prompt: "",
    steps: [{ label: "Step 1", explanation: "", latex: "" }],
    final_answer: "",
  };
}

export function defaultTeacherNotePayload(): TeacherNotePayload {
  return {
    note_type: "prep",
    body: emptyRichTextDoc(),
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

export function publishLesson(
  lessonId: string,
  input: { expected_draft_revision: number; change_summary: string },
): Promise<{ lesson: Lesson; version: LessonVersionSummary }> {
  return requestLessonJSON<{ lesson: Lesson; version: LessonVersionSummary }>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/publish`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function listLessonVersions(
  lessonId: string,
): Promise<{ versions: LessonVersionSummary[] }> {
  return requestLessonJSON<{ versions: LessonVersionSummary[] }>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/versions`,
  );
}

export function getLessonVersion(
  lessonId: string,
  versionNumber: number,
): Promise<LessonVersionDetail> {
  return requestLessonJSON<LessonVersionDetail>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/versions/${versionNumber}`,
  );
}

export function restoreLessonVersion(
  lessonId: string,
  versionNumber: number,
  expectedDraftRevision: number,
): Promise<LessonDocument> {
  return requestLessonJSON<LessonDocument>(
    `/api/v1/lessons/${encodeURIComponent(lessonId)}/versions/${versionNumber}/restore`,
    {
      method: "POST",
      body: JSON.stringify({ expected_draft_revision: expectedDraftRevision }),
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

// --- Slice 4c: Curated Templates & Reusable Library ---

export type ReusableItemType = "lesson_template" | "section" | "block";
export type ReusableScope = "personal" | "workspace";

export interface ReusableSectionPayload {
  sections: LessonSection[];
  blocks: LessonBlock[];
}

export interface ReusableBlockPayload {
  block_type: BlockType;
  schema_version: number;
  payload: LessonBlockPayload;
}

export interface ReusableLibraryItem {
  id: string;
  tenant_id: string;
  created_by_user_id: string;
  item_type: ReusableItemType;
  scope: ReusableScope;
  title: string;
  description: string;
  subject: string;
  grade_band: string;
  tags: string[];
  schema_version: number;
  payload: LessonSnapshot | ReusableSectionPayload | ReusableBlockPayload;
  created_at: string;
  updated_at: string;
}

export interface ReusableLibraryListItem {
  item: ReusableLibraryItem;
  can_manage: boolean;
}

export interface CuratedStarterTemplate {
  slug: string;
  title: string;
  description: string;
  subject: string;
  grade_band: string;
  density_mode: DensityMode;
  estimated_duration_minutes: number;
  section_count: number;
  tags: string[];
}

export interface CreateLessonFromTemplateInput {
  curated_slug?: string;
  reusable_item_id?: string;
  title?: string;
}

export interface CreateReusableItemInput {
  item_type: ReusableItemType;
  scope: ReusableScope;
  title: string;
  description?: string;
  subject?: string;
  grade_band?: string;
  tags?: string[];
  payload: LessonSnapshot | ReusableSectionPayload | ReusableBlockPayload;
}

export interface UpdateReusableItemInput {
  scope?: ReusableScope;
  title?: string;
  description?: string;
  subject?: string;
  grade_band?: string;
  tags?: string[];
}

export function listCuratedTemplates(): Promise<{ templates: CuratedStarterTemplate[] }> {
  return requestLessonJSON<{ templates: CuratedStarterTemplate[] }>(
    "/api/v1/reusable-library/curated-templates",
  );
}

export function createLessonFromTemplate(
  input: CreateLessonFromTemplateInput,
): Promise<LessonDocument> {
  return requestLessonJSON<LessonDocument>("/api/v1/lessons/from-template", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listReusableItems(params?: {
  item_type?: ReusableItemType | "";
  scope?: ReusableScope | "";
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<{ items: ReusableLibraryListItem[] }> {
  const qs = new URLSearchParams();
  if (params?.item_type) qs.set("item_type", params.item_type);
  if (params?.scope) qs.set("scope", params.scope);
  if (params?.search?.trim()) qs.set("search", params.search.trim());
  if (params?.limit) qs.set("limit", String(params.limit));
  if (params?.offset) qs.set("offset", String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestLessonJSON<{ items: ReusableLibraryListItem[] }>(
    `/api/v1/reusable-library${suffix}`,
  );
}

export function createReusableItem(
  input: CreateReusableItemInput,
): Promise<ReusableLibraryListItem> {
  return requestLessonJSON<ReusableLibraryListItem>("/api/v1/reusable-library", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateReusableItem(
  itemId: string,
  input: UpdateReusableItemInput,
): Promise<ReusableLibraryListItem> {
  return requestLessonJSON<ReusableLibraryListItem>(
    `/api/v1/reusable-library/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}

export function deleteReusableItem(itemId: string): Promise<{ status: string }> {
  return requestLessonJSON<{ status: string }>(
    `/api/v1/reusable-library/${encodeURIComponent(itemId)}`,
    { method: "DELETE" },
  );
}

/**
 * Deep-copies a saved reusable section payload with fresh studio UUIDs so
 * inserting into a lesson never mutates the library item or collides with existing IDs.
 */
export function cloneReusableSectionForInsert(
  payload: ReusableSectionPayload,
  nextRootPosition: number,
): { sections: LessonSection[]; blocks: LessonBlock[]; firstRootId: string | null } {
  const cloned = JSON.parse(JSON.stringify(payload)) as ReusableSectionPayload;
  const idMap = new Map<string, string>();

  for (const sec of cloned.sections) {
    idMap.set(sec.id, generateStudioId());
  }

  let rootOffset = 0;
  const roots = cloned.sections
    .filter((s) => !s.parent_section_id)
    .sort((a, b) => a.position - b.position);
  const children = cloned.sections
    .filter((s) => Boolean(s.parent_section_id))
    .sort((a, b) => a.position - b.position);

  const newSections: LessonSection[] = [];
  for (const r of roots) {
    newSections.push({
      id: idMap.get(r.id)!,
      parent_section_id: null,
      title: r.title,
      stage_tag: r.stage_tag ?? null,
      estimated_minutes: r.estimated_minutes ?? null,
      position: nextRootPosition + rootOffset,
    });
    rootOffset += 1;
  }

  const childCounters = new Map<string, number>();
  for (const ch of children) {
    const mappedParent = ch.parent_section_id ? idMap.get(ch.parent_section_id) ?? null : null;
    if (!mappedParent) continue;
    const pos = childCounters.get(mappedParent) ?? 0;
    childCounters.set(mappedParent, pos + 1);
    newSections.push({
      id: idMap.get(ch.id)!,
      parent_section_id: mappedParent,
      title: ch.title,
      stage_tag: ch.stage_tag ?? null,
      estimated_minutes: ch.estimated_minutes ?? null,
      position: pos,
    });
  }

  const blockCounters = new Map<string, number>();
  const newBlocks: LessonBlock[] = [];
  for (const blk of [...cloned.blocks].sort((a, b) => a.position - b.position)) {
    const mappedSec = idMap.get(blk.section_id);
    if (!mappedSec) continue;
    const pos = blockCounters.get(mappedSec) ?? 0;
    blockCounters.set(mappedSec, pos + 1);
    newBlocks.push({
      id: generateStudioId(),
      section_id: mappedSec,
      block_type: blk.block_type,
      schema_version: blk.schema_version || 1,
      position: pos,
      payload: blk.payload,
    });
  }

  return {
    sections: newSections,
    blocks: newBlocks,
    firstRootId: newSections[0]?.id ?? null,
  };
}

/**
 * Deep-copies a saved reusable block payload with a brand-new UUID for the target section.
 */
export function cloneReusableBlockForInsert(
  payload: ReusableBlockPayload,
  sectionId: string,
  nextPosition: number,
): LessonBlock {
  const cloned = JSON.parse(JSON.stringify(payload)) as ReusableBlockPayload;
  return {
    id: generateStudioId(),
    section_id: sectionId,
    block_type: cloned.block_type,
    schema_version: cloned.schema_version || 1,
    position: nextPosition,
    payload: cloned.payload,
  };
}
