import { API_URL } from "@/config/env";
import { AuthApiError } from "@/lib/auth";
import type { DensityMode } from "@/lib/lessons";

export type ActivityType =
  | "quick_quiz"
  | "sort_match"
  | "fill_blank"
  | "memory_match"
  | "diagram_label";

export type ActivityStatus = "draft" | "published" | "archived";
export type ActivityRunState =
  | "ready"
  | "active"
  | "paused"
  | "ended"
  | "reviewing";
export type ActivityInteractionMode =
  | "teacher_only"
  | "selected_learners"
  | "all_learners";
export type ActivityHostType = "whiteboard" | "standalone";
export type ActivityGameplayMode =
  | "classic_focus"
  | "live_arena"
  | "mastery_summit";
export type ActivityPacingMode = "self_paced" | "teacher_paced";
export type ActivityPowerUpType =
  | "fifty_fifty"
  | "double_points"
  | "streak_shield"
  | "time_freeze";

export type DiagramPresetId =
  | "plant_cell"
  | "water_cycle"
  | "human_heart"
  | "coordinate_quadrants"
  | "solar_system"
  | "custom_image";

export interface QuizOption {
  id: string;
  label: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: QuizOption[];
  correct_option_id?: string;
  explanation?: string;
  points: number;
}

export interface QuickQuizConfig {
  instructions: string;
  allow_retry: boolean;
  show_immediate_feedback: boolean;
  time_limit_seconds?: number;
  questions: QuizQuestion[];
}

export interface SortMatchCategory {
  id: string;
  label: string;
  color: string;
}

export interface SortMatchItem {
  id: string;
  label: string;
  target_category_id?: string;
  hint?: string;
}

export interface SortMatchConfig {
  instructions: string;
  mode: "categorize" | "match_pairs";
  allow_retry: boolean;
  points_per_item: number;
  categories: SortMatchCategory[];
  items: SortMatchItem[];
}

export interface FillBlankSlot {
  id: string;
  accepted_answers?: string[];
  case_sensitive: boolean;
  numeric_tolerance?: number | null;
  hint?: string;
  explanation?: string;
}

export interface FillBlankConfig {
  instructions: string;
  passage: string;
  use_word_bank: boolean;
  word_bank_choices?: string[];
  word_bank_distractors?: string[];
  allow_retry: boolean;
  points_per_blank: number;
  blanks: FillBlankSlot[];
}

export interface MemoryMatchPair {
  id: string;
  card_a: string;
  card_b: string;
  hint?: string;
}

export interface MemoryMatchRedactedCard {
  card_id: string;
  label: string;
  side: "a" | "b";
}

export interface MemoryMatchConfig {
  instructions: string;
  allow_retry: boolean;
  points_per_pair: number;
  show_hints: boolean;
  pairs?: MemoryMatchPair[];
  cards?: MemoryMatchRedactedCard[];
}

export interface DiagramLabelPin {
  id: string;
  x_percent: number;
  y_percent: number;
  correct_label?: string;
  hint?: string;
}

export interface DiagramLabelConfig {
  instructions: string;
  allow_retry: boolean;
  points_per_pin: number;
  diagram_preset: DiagramPresetId;
  background_resource_id?: string | null;
  label_bank?: string[];
  distractor_labels?: string[];
  pins: DiagramLabelPin[];
}

export type ActivityConfig =
  | QuickQuizConfig
  | SortMatchConfig
  | FillBlankConfig
  | MemoryMatchConfig
  | DiagramLabelConfig;

export interface Activity {
  id: string;
  tenant_id: string;
  created_by_user_id: string;
  updated_by_user_id: string;
  title: string;
  description: string;
  activity_type: ActivityType;
  subject: string;
  grade_band: string;
  density_mode: DensityMode;
  schema_version: number;
  status: ActivityStatus;
  draft_revision: number;
  latest_published_version_number: number;
  latest_published_version_id?: string | null;
  config: ActivityConfig;
  created_at: string;
  updated_at: string;
}

export interface ActivityDetail {
  activity: Activity;
  can_edit: boolean;
}

export interface ActivityVersionSummary {
  id: string;
  tenant_id: string;
  activity_id: string;
  version_number: number;
  published_by_user_id: string;
  change_summary: string;
  snapshot_schema_version: number;
  created_at: string;
}

export interface ActivitySnapshot {
  title: string;
  description: string;
  activity_type: ActivityType;
  subject: string;
  grade_band: string;
  density_mode: DensityMode;
  schema_version: number;
  config: ActivityConfig;
}

export interface ActivityVersionDetail {
  version: ActivityVersionSummary;
  snapshot: ActivitySnapshot;
}

export interface ActivityRun {
  id: string;
  tenant_id: string;
  activity_id: string;
  activity_version_id?: string | null;
  launched_by_user_id: string;
  host_type: ActivityHostType;
  host_id?: string | null;
  host_object_id?: string | null;
  activity_type: ActivityType;
  title: string;
  density_mode: DensityMode;
  state: ActivityRunState;
  interaction_mode: ActivityInteractionMode;
  allowed_participant_ids: string[];
  gameplay_mode: ActivityGameplayMode;
  pacing_mode: ActivityPacingMode;
  mastery_goal_percent: number;
  powerups_enabled: boolean;
  show_leaderboard: boolean;
  time_limit_seconds: number;
  current_step_index: number;
  join_code?: string;
  config_snapshot: ActivityConfig;
  started_at?: string | null;
  paused_at?: string | null;
  ended_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityParticipantPowerUp {
  type: ActivityPowerUpType;
  quantity: number;
}

export interface ActivityRunParticipant {
  id: string;
  tenant_id: string;
  run_id: string;
  user_id: string;
  display_name: string;
  game_points: number;
  raw_score: number;
  max_raw_score: number;
  accuracy_percent: number;
  current_streak: number;
  best_streak: number;
  summit_tier: number;
  completed_step_ids: string[];
  step_outcomes: Record<string, boolean>;
  redemption_queue: string[];
  powerups: ActivityParticipantPowerUp[];
  active_powerup: string;
  finished_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityItemHeatmap {
  step_id: string;
  label: string;
  attempts: number;
  correct_count: number;
  accuracy_percent: number;
}

export interface ActivityResponseRecord {
  id: string;
  tenant_id: string;
  run_id: string;
  participant_user_id: string;
  participant_name?: string;
  idempotency_key: string;
  attempt_number: number;
  response: {
    answers?: Record<string, string>;
    placements?: Record<string, string>;
    matched_pairs?: [string, string][];
    moves?: number;
    labels?: Record<string, string>;
  };
  score: number;
  max_score: number;
  is_correct: boolean;
  duration_ms: number;
  submitted_at: string;
}

export interface ActivityRunDetail {
  run: ActivityRun;
  can_manage: boolean;
  can_submit: boolean;
  my_responses: ActivityResponseRecord[];
  my_participant?: ActivityRunParticipant | null;
  participants?: ActivityRunParticipant[];
  heatmap?: ActivityItemHeatmap[];
  response_count: number;
  total_steps: number;
}

export interface ActivityRunTokensResponse {
  ws_url: string;
  connection_token: string;
  run_channel: string;
  run_token: string;
  expires_in_seconds: number;
}

export interface SubmitActivityStepResult {
  step_id: string;
  is_correct: boolean;
  points_earned: number;
  raw_points_earned: number;
  max_step_points: number;
  shield_absorbed: boolean;
  earned_powerup?: ActivityPowerUpType | "";
  correct_answer?: string;
  explanation?: string;
  deduplicated: boolean;
  participant: ActivityRunParticipant;
}

export interface ActivatePowerUpResult {
  powerup: ActivityPowerUpType;
  eliminated_option_ids?: string[];
  time_bonus_seconds?: number;
  participant: ActivityRunParticipant;
}

export const ACTIVITY_TYPE_META: Record<
  ActivityType,
  {
    label: string;
    shortLabel: string;
    engineTag: string;
    description: string;
  }
> = {
  quick_quiz: {
    label: "Quick Quiz",
    shortLabel: "Quiz",
    engineTag: "DOM + KaTeX",
    description:
      "Multi-choice mastery checks with math formulas, hints, explanations, and 50-50 power-ups.",
  },
  sort_match: {
    label: "Sort & Match",
    shortLabel: "Sort & Match",
    engineTag: "PixiJS v8",
    description:
      "Interactive PixiJS drag-and-drop categorization and concept matching.",
  },
  fill_blank: {
    label: "Fill-in-the-Blank",
    shortLabel: "Cloze",
    engineTag: "DOM + Word Bank",
    description:
      "Cloze passages with exact text, numeric tolerance, or clickable word banks.",
  },
  memory_match: {
    label: "Memory & Concept Match",
    shortLabel: "Memory",
    engineTag: "PixiJS v8",
    description:
      "Animated PixiJS card-flip matching for vocabulary, phonics, formulas, and definitions.",
  },
  diagram_label: {
    label: "Interactive Diagram",
    shortLabel: "Diagram",
    engineTag: "Hotspot Pins",
    description:
      "Label built-in STEM diagrams or workspace images by pinning terms onto hotspots.",
  },
};

export const GAMEPLAY_MODE_META: Record<
  ActivityGameplayMode,
  { label: string; badge: string; tagline: string; description: string }
> = {
  classic_focus: {
    label: "Classic Focus",
    badge: "Calm",
    tagline: "Calm self-paced practice with zero timer or leaderboard pressure.",
    description:
      "Calm self-paced practice with zero timer or leaderboard pressure.",
  },
  live_arena: {
    label: "Live Arena",
    badge: "Streaks",
    tagline: "Streaks, speed bonuses, live leaderboard & optional teacher pacing.",
    description:
      "Streaks, speed bonuses, live leaderboard & optional teacher pacing.",
  },
  mastery_summit: {
    label: "Mastery Summit",
    badge: "PixiJS Climb",
    tagline: "PixiJS alpine climb with mastery goals, spaced redemption & Power-Ups.",
    description:
      "PixiJS alpine climb with mastery goals, spaced redemption & Power-Ups.",
  },
};

async function requestActivityJSON<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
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

export function listActivities(params?: {
  search?: string;
  activity_type?: ActivityType;
  status?: string;
}): Promise<{ activities: ActivityDetail[] }> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set("search", params.search.trim());
  if (params?.activity_type) qs.set("activity_type", params.activity_type);
  if (params?.status) qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestActivityJSON<{ activities: ActivityDetail[] }>(
    `/api/v1/activities${suffix}`,
  );
}

export function createActivity(input: {
  title: string;
  description?: string;
  activity_type: ActivityType;
  subject?: string;
  grade_band?: string;
  density_mode?: DensityMode;
  config: ActivityConfig;
}): Promise<ActivityDetail> {
  return requestActivityJSON<ActivityDetail>("/api/v1/activities", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getActivity(activityId: string): Promise<ActivityDetail> {
  return requestActivityJSON<ActivityDetail>(
    `/api/v1/activities/${encodeURIComponent(activityId)}`,
  );
}

export function saveActivityDraft(
  activityId: string,
  input: {
    expected_draft_revision: number;
    title: string;
    description: string;
    subject: string;
    grade_band: string;
    density_mode: DensityMode;
    config: ActivityConfig;
  },
): Promise<ActivityDetail> {
  return requestActivityJSON<ActivityDetail>(
    `/api/v1/activities/${encodeURIComponent(activityId)}/draft`,
    {
      method: "PUT",
      body: JSON.stringify(input),
    },
  );
}

export function publishActivity(
  activityId: string,
  input: { expected_draft_revision: number; change_summary?: string },
): Promise<{ activity: Activity; version: ActivityVersionSummary }> {
  return requestActivityJSON<{
    activity: Activity;
    version: ActivityVersionSummary;
  }>(`/api/v1/activities/${encodeURIComponent(activityId)}/publish`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listActivityVersions(
  activityId: string,
): Promise<{ versions: ActivityVersionSummary[] }> {
  return requestActivityJSON<{ versions: ActivityVersionSummary[] }>(
    `/api/v1/activities/${encodeURIComponent(activityId)}/versions`,
  );
}

export function getActivityVersion(
  activityId: string,
  versionNumber: number,
): Promise<ActivityVersionDetail> {
  return requestActivityJSON<ActivityVersionDetail>(
    `/api/v1/activities/${encodeURIComponent(activityId)}/versions/${versionNumber}`,
  );
}

export function restoreActivityVersion(
  activityId: string,
  versionNumber: number,
  expectedDraftRevision: number,
): Promise<ActivityDetail> {
  return requestActivityJSON<ActivityDetail>(
    `/api/v1/activities/${encodeURIComponent(activityId)}/versions/${versionNumber}/restore`,
    {
      method: "POST",
      body: JSON.stringify({ expected_draft_revision: expectedDraftRevision }),
    },
  );
}

export function duplicateActivity(activityId: string): Promise<ActivityDetail> {
  return requestActivityJSON<ActivityDetail>(
    `/api/v1/activities/${encodeURIComponent(activityId)}/duplicate`,
    { method: "POST" },
  );
}

export function archiveActivity(
  activityId: string,
): Promise<{ activity: Activity }> {
  return requestActivityJSON<{ activity: Activity }>(
    `/api/v1/activities/${encodeURIComponent(activityId)}/archive`,
    { method: "POST" },
  );
}

export function unarchiveActivity(
  activityId: string,
): Promise<{ activity: Activity }> {
  return requestActivityJSON<{ activity: Activity }>(
    `/api/v1/activities/${encodeURIComponent(activityId)}/unarchive`,
    { method: "POST" },
  );
}

export function deleteActivity(activityId: string): Promise<void> {
  return requestActivityJSON<void>(
    `/api/v1/activities/${encodeURIComponent(activityId)}`,
    { method: "DELETE" },
  );
}

export function launchActivityRun(input: {
  activity_id: string;
  activity_version_id?: string | null;
  host_type: ActivityHostType;
  host_id?: string | null;
  host_object_id?: string | null;
  interaction_mode?: ActivityInteractionMode;
  allowed_participant_ids?: string[];
  gameplay_mode?: ActivityGameplayMode;
  pacing_mode?: ActivityPacingMode;
  mastery_goal_percent?: number;
  powerups_enabled?: boolean;
  show_leaderboard?: boolean;
  time_limit_seconds?: number;
  start_immediately?: boolean;
}): Promise<ActivityRunDetail> {
  return requestActivityJSON<ActivityRunDetail>("/api/v1/activity-runs", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listHostActivityRuns(params: {
  host_type: ActivityHostType;
  host_id: string;
  host_object_id?: string;
}): Promise<{ runs: ActivityRun[] }> {
  const qs = new URLSearchParams({
    host_type: params.host_type,
    host_id: params.host_id,
  });
  if (params.host_object_id) qs.set("host_object_id", params.host_object_id);
  return requestActivityJSON<{ runs: ActivityRun[] }>(
    `/api/v1/activity-runs?${qs.toString()}`,
  );
}

export function listActiveActivityRuns(): Promise<{ runs: ActivityRun[] }> {
  return requestActivityJSON<{ runs: ActivityRun[] }>(
    "/api/v1/activity-runs/active",
  );
}

export function getActivityRunByCode(code: string): Promise<ActivityRunDetail> {
  return requestActivityJSON<ActivityRunDetail>(
    `/api/v1/activity-runs/by-code/${encodeURIComponent(code.trim().toUpperCase())}`,
  );
}

export function getActivityRun(runId: string): Promise<ActivityRunDetail> {
  return requestActivityJSON<ActivityRunDetail>(
    `/api/v1/activity-runs/${encodeURIComponent(runId)}`,
  );
}

export function mintActivityRunTokens(
  runId: string,
): Promise<ActivityRunTokensResponse> {
  return requestActivityJSON<ActivityRunTokensResponse>(
    `/api/v1/activity-runs/${encodeURIComponent(runId)}/tokens`,
    { method: "POST" },
  );
}

export function transitionActivityRunState(
  runId: string,
  state: ActivityRunState,
): Promise<{ run: ActivityRun }> {
  return requestActivityJSON<{ run: ActivityRun }>(
    `/api/v1/activity-runs/${encodeURIComponent(runId)}/state`,
    {
      method: "POST",
      body: JSON.stringify({ state }),
    },
  );
}

export function advanceActivityRunStep(
  runId: string,
  stepIndex?: number,
): Promise<{ run: ActivityRun }> {
  return requestActivityJSON<{ run: ActivityRun }>(
    `/api/v1/activity-runs/${encodeURIComponent(runId)}/advance`,
    {
      method: "POST",
      body: JSON.stringify(
        stepIndex !== undefined ? { step_index: stepIndex } : {},
      ),
    },
  );
}

export function updateActivityRunPermissions(
  runId: string,
  input: {
    interaction_mode: ActivityInteractionMode;
    allowed_participant_ids?: string[];
  },
): Promise<{ run: ActivityRun }> {
  return requestActivityJSON<{ run: ActivityRun }>(
    `/api/v1/activity-runs/${encodeURIComponent(runId)}/permissions`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}

export function submitActivityStep(
  runId: string,
  input: {
    idempotency_key: string;
    step_id: string;
    is_redemption?: boolean;
    duration_ms: number;
    answer: Record<string, unknown>;
  },
): Promise<SubmitActivityStepResult> {
  return requestActivityJSON<SubmitActivityStepResult>(
    `/api/v1/activity-runs/${encodeURIComponent(runId)}/step`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function activateActivityPowerUp(
  runId: string,
  input: {
    powerup: ActivityPowerUpType;
    step_id?: string;
  },
): Promise<ActivatePowerUpResult> {
  return requestActivityJSON<ActivatePowerUpResult>(
    `/api/v1/activity-runs/${encodeURIComponent(runId)}/powerup`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function submitActivityResponse(
  runId: string,
  input: {
    idempotency_key: string;
    duration_ms: number;
    response: {
      answers?: Record<string, string>;
      placements?: Record<string, string>;
      matched_pairs?: [string, string][];
      moves?: number;
      labels?: Record<string, string>;
    };
  },
): Promise<{ response: ActivityResponseRecord; deduplicated: boolean }> {
  return requestActivityJSON<{
    response: ActivityResponseRecord;
    deduplicated: boolean;
  }>(`/api/v1/activity-runs/${encodeURIComponent(runId)}/responses`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listActivityRunResponses(
  runId: string,
): Promise<{ responses: ActivityResponseRecord[] }> {
  return requestActivityJSON<{ responses: ActivityResponseRecord[] }>(
    `/api/v1/activity-runs/${encodeURIComponent(runId)}/responses`,
  );
}

// --- Curated Pre-K–12 Starter Config Factories (All 5 Declarative Types) ---

export function createStarterQuickQuizConfig(): QuickQuizConfig {
  return {
    instructions: "Choose the best answer for each question.",
    allow_retry: true,
    show_immediate_feedback: true,
    time_limit_seconds: 0,
    questions: [
      {
        id: "q1",
        prompt: "What is the slope of the linear equation $y = 3x - 4$?",
        options: [
          { id: "a", label: "-4" },
          { id: "b", label: "3" },
          { id: "c", label: "4" },
          { id: "d", label: "1/3" },
        ],
        correct_option_id: "b",
        explanation: "In slope-intercept form $y = mx + b$, $m = 3$ is the slope.",
        points: 10,
      },
      {
        id: "q2",
        prompt: "Where does $y = 3x - 4$ cross the y-axis?",
        options: [
          { id: "a", label: "(0, -4)" },
          { id: "b", label: "(0, 3)" },
          { id: "c", label: "(-4, 0)" },
          { id: "d", label: "(3, 0)" },
        ],
        correct_option_id: "a",
        explanation: "Substituting $x = 0$ gives $y = -4$, so the y-intercept is $(0, -4)$.",
        points: 10,
      },
      {
        id: "q3",
        prompt: "If $f(x) = 3x - 4$, what is $f(5)$?",
        options: [
          { id: "a", label: "9" },
          { id: "b", label: "11" },
          { id: "c", label: "15" },
          { id: "d", label: "19" },
        ],
        correct_option_id: "b",
        explanation: "$3(5) - 4 = 15 - 4 = 11$.",
        points: 10,
      },
    ],
  };
}

export function createStarterSortMatchConfig(): SortMatchConfig {
  return {
    instructions: "Drag each expression card into its matching mathematical family.",
    mode: "categorize",
    allow_retry: true,
    points_per_item: 10,
    categories: [
      { id: "linear", label: "Linear Equations", color: "#8FAF94" },
      { id: "quadratic", label: "Quadratic Equations", color: "#D6C29F" },
    ],
    items: [
      { id: "i1", label: "y = 2x + 5", target_category_id: "linear" },
      { id: "i2", label: "y = x^2 - 9", target_category_id: "quadratic" },
      { id: "i3", label: "3x + y = 7", target_category_id: "linear" },
      { id: "i4", label: "y = -2x^2 + 4x", target_category_id: "quadratic" },
    ],
  };
}

export function createStarterFillBlankConfig(): FillBlankConfig {
  return {
    instructions: "Complete the scientific explanation using the word bank or typed answers.",
    passage:
      "During photosynthesis, plant cells use {{b1}} energy inside the {{b2}} to convert water and carbon dioxide into {{b3}} and oxygen.",
    use_word_bank: true,
    word_bank_distractors: ["mitochondria", "nitrogen"],
    allow_retry: true,
    points_per_blank: 10,
    blanks: [
      {
        id: "b1",
        accepted_answers: ["light", "solar"],
        case_sensitive: false,
        hint: "Comes from the sun",
        explanation: "Chlorophyll absorbs solar/light energy to drive photosynthesis.",
      },
      {
        id: "b2",
        accepted_answers: ["chloroplast", "chloroplasts"],
        case_sensitive: false,
        hint: "Green organelle in plant cells",
        explanation: "Photosynthesis takes place inside chloroplasts.",
      },
      {
        id: "b3",
        accepted_answers: ["glucose", "sugar"],
        case_sensitive: false,
        hint: "Simple carbohydrate energy source",
        explanation: "Plants synthesize glucose (C6H12O6) as stored chemical energy.",
      },
    ],
  };
}

export function createStarterMemoryMatchConfig(): MemoryMatchConfig {
  return {
    instructions: "Flip two cards to match each physics formula with what it measures.",
    allow_retry: true,
    points_per_pair: 15,
    show_hints: true,
    pairs: [
      { id: "p1", card_a: "F = m · a", card_b: "Newton's 2nd Law", hint: "Force, mass & acceleration" },
      { id: "p2", card_a: "v = d / t", card_b: "Average Speed", hint: "Distance over time" },
      { id: "p3", card_a: "V = I · R", card_b: "Ohm's Law", hint: "Voltage, current & resistance" },
      { id: "p4", card_a: "KE = ½mv²", card_b: "Kinetic Energy", hint: "Energy of motion" },
    ],
  };
}

export function createStarterDiagramLabelConfig(): DiagramLabelConfig {
  return {
    instructions: "Select a label and place it onto each numbered hotspot on the Plant Cell.",
    allow_retry: true,
    points_per_pin: 15,
    diagram_preset: "plant_cell",
    distractor_labels: ["Flagellum"],
    pins: [
      { id: "pin1", x_percent: 48, y_percent: 42, correct_label: "Nucleus", hint: "Controls cell activities & stores DNA" },
      { id: "pin2", x_percent: 26, y_percent: 64, correct_label: "Chloroplast", hint: "Site of photosynthesis" },
      { id: "pin3", x_percent: 70, y_percent: 58, correct_label: "Central Vacuole", hint: "Large water & nutrient storage sac" },
      { id: "pin4", x_percent: 16, y_percent: 25, correct_label: "Cell Wall", hint: "Rigid outer protective boundary" },
    ],
  };
}

export function createStarterConfigForType(type: ActivityType): ActivityConfig {
  switch (type) {
    case "quick_quiz":
      return createStarterQuickQuizConfig();
    case "sort_match":
      return createStarterSortMatchConfig();
    case "fill_blank":
      return createStarterFillBlankConfig();
    case "memory_match":
      return createStarterMemoryMatchConfig();
    case "diagram_label":
      return createStarterDiagramLabelConfig();
  }
}
