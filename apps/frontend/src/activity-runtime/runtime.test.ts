import { describe, expect, it } from "bun:test";
import {
  computeRunAnalyticsSummary,
  computeSummitTierPreview,
  evaluatePreviewDiagramLabel,
  evaluatePreviewFillBlank,
  evaluatePreviewMemoryMatch,
  evaluatePreviewQuickQuiz,
  evaluatePreviewSortMatch,
} from "./contracts";
import {
  createStarterDiagramLabelConfig,
  createStarterFillBlankConfig,
  createStarterMemoryMatchConfig,
  createStarterQuickQuizConfig,
  createStarterSortMatchConfig,
  type ActivityResponseRecord,
} from "@/lib/activities";

describe("activity-runtime declarative evaluation & analytics", () => {
  it("evaluates quick_quiz answers accurately in preview mode", () => {
    const cfg = createStarterQuickQuizConfig();
    const res = evaluatePreviewQuickQuiz(cfg, { q1: "b", q2: "b", q3: "a" });
    expect(res.score).toBe(10);
    expect(res.maxScore).toBe(30);
    expect(res.correctCount).toBe(1);
    expect(res.isCorrect).toBe(false);

    const perfect = evaluatePreviewQuickQuiz(cfg, { q1: "b", q2: "a", q3: "b" });
    expect(perfect.score).toBe(30);
    expect(perfect.correctCount).toBe(3);
    expect(perfect.isCorrect).toBe(true);
  });

  it("evaluates sort_match placements accurately in preview mode", () => {
    const cfg = createStarterSortMatchConfig();
    const res = evaluatePreviewSortMatch(cfg, {
      i1: "linear",
      i2: "quadratic",
      i3: "linear",
      i4: "quadratic",
    });
    expect(res.score).toBe(40);
    expect(res.maxScore).toBe(40);
    expect(res.correctCount).toBe(4);
    expect(res.isCorrect).toBe(true);
  });

  it("evaluates fill_blank with case insensitivity and numeric tolerance", () => {
    const cfg = createStarterFillBlankConfig();
    const res = evaluatePreviewFillBlank(cfg, {
      b1: "SOLAR",
      b2: "chloroplasts",
      b3: "glucose",
    });
    expect(res.score).toBe(30);
    expect(res.maxScore).toBe(30);
    expect(res.correctCount).toBe(3);
    expect(res.isCorrect).toBe(true);

    const numericCfg = {
      ...cfg,
      blanks: [
        {
          id: "n1",
          accepted_answers: ["3.14"],
          numeric_tolerance: 0.02,
          case_sensitive: false,
        },
      ],
    };
    const withinTolerance = evaluatePreviewFillBlank(numericCfg, { n1: "3.15" });
    expect(withinTolerance.isCorrect).toBe(true);
    const outOfTolerance = evaluatePreviewFillBlank(numericCfg, { n1: "3.20" });
    expect(outOfTolerance.isCorrect).toBe(false);
  });

  it("evaluates memory_match matched pairs accurately in preview mode", () => {
    const cfg = createStarterMemoryMatchConfig();
    const partial = evaluatePreviewMemoryMatch(cfg, 2);
    expect(partial.score).toBe(30);
    expect(partial.maxScore).toBe(60);
    expect(partial.isCorrect).toBe(false);

    const complete = evaluatePreviewMemoryMatch(cfg, 4);
    expect(complete.score).toBe(60);
    expect(complete.isCorrect).toBe(true);
  });

  it("evaluates diagram_label hotspot pins accurately in preview mode", () => {
    const cfg = createStarterDiagramLabelConfig();
    const res = evaluatePreviewDiagramLabel(cfg, {
      pin1: "Nucleus",
      pin2: "Chloroplast",
      pin3: "Central Vacuole",
      pin4: "Cell Wall",
    });
    expect(res.score).toBe(60);
    expect(res.maxScore).toBe(60);
    expect(res.correctCount).toBe(4);
    expect(res.isCorrect).toBe(true);
  });

  it("computes Mastery Summit climb percentage against teacher mastery goal", () => {
    expect(computeSummitTierPreview(0, 5, 80)).toBe(0);
    expect(computeSummitTierPreview(2, 5, 80)).toBe(50);
    expect(computeSummitTierPreview(4, 5, 80)).toBe(100);
    expect(computeSummitTierPreview(5, 5, 80)).toBe(100);
  });

  it("computes participant-latest run analytics without double-counting retries", () => {
    const mockResponses: ActivityResponseRecord[] = [
      {
        id: "r1",
        tenant_id: "t1",
        run_id: "run1",
        participant_user_id: "u1",
        participant_name: "Alice",
        idempotency_key: "k1",
        attempt_number: 1,
        response: {},
        score: 10,
        max_score: 20,
        is_correct: false,
        duration_ms: 4000,
        submitted_at: "2026-11-30T10:00:00Z",
      },
      {
        id: "r2",
        tenant_id: "t1",
        run_id: "run1",
        participant_user_id: "u1",
        participant_name: "Alice",
        idempotency_key: "k2",
        attempt_number: 2,
        response: {},
        score: 20,
        max_score: 20,
        is_correct: true,
        duration_ms: 3000,
        submitted_at: "2026-11-30T10:01:00Z",
      },
      {
        id: "r3",
        tenant_id: "t1",
        run_id: "run1",
        participant_user_id: "u2",
        participant_name: "Ben",
        idempotency_key: "k3",
        attempt_number: 1,
        response: {},
        score: 10,
        max_score: 20,
        is_correct: false,
        duration_ms: 5000,
        submitted_at: "2026-11-30T10:02:00Z",
      },
    ];

    const summary = computeRunAnalyticsSummary(mockResponses);
    expect(summary.totalSubmissions).toBe(3);
    expect(summary.uniqueParticipants).toBe(2);
    expect(summary.perfectCount).toBe(1);
    expect(summary.averagePercent).toBe(75);
  });
});
