import { memo, useEffect, useMemo, useRef, useState } from "react";
import katex from "katex";
import { CheckCircle2, HelpCircle, RotateCcw, Send, XCircle } from "lucide-react";
import type {
  ActivityResponseRecord,
  ActivityRunState,
  FillBlankConfig,
} from "@/lib/activities";
import type { DensityMode } from "@/lib/lessons";
import { evaluatePreviewFillBlank } from "./contracts";

interface FillBlankPlayerProps {
  config: FillBlankConfig;
  densityMode: DensityMode;
  state: ActivityRunState;
  mode: "preview" | "live";
  canSubmit: boolean;
  submitting?: boolean;
  latestResponse?: ActivityResponseRecord | null;
  onSubmit?: (answers: Record<string, string>, durationMs: number) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInlineKatex(text: string): string {
  const parts = text.split(/(\$[^$]+\$)/g);
  return parts
    .map((part) => {
      if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
        try {
          return katex.renderToString(part.slice(1, -1), {
            displayMode: false,
            throwOnError: false,
            strict: "ignore",
            trust: false,
          });
        } catch {
          return escapeHtml(part);
        }
      }
      return escapeHtml(part);
    })
    .join("");
}

const InlineText = memo(function InlineText({ text }: { text: string }) {
  const html = useMemo(() => renderInlineKatex(text), [text]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
});

export function FillBlankPlayer({
  config,
  densityMode,
  state,
  mode,
  canSubmit,
  submitting = false,
  latestResponse,
  onSubmit,
}: FillBlankPlayerProps) {
  const [answers, setAnswers] = useState<Record<string, string>>(
    () => latestResponse?.response?.answers ?? {},
  );
  const [activeBlankId, setActiveBlankId] = useState<string>(
    () => config.blanks?.[0]?.id ?? "",
  );
  const [previewSubmitted, setPreviewSubmitted] = useState(false);
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    if (latestResponse?.response?.answers) {
      setAnswers(latestResponse.response.answers);
    }
  }, [latestResponse?.id, latestResponse?.response?.answers]);

  const wordBank = useMemo(() => {
    if (!config.use_word_bank) return [];
    if (config.word_bank_choices && config.word_bank_choices.length > 0) {
      return config.word_bank_choices;
    }
    const pool = [
      ...(config.blanks ?? []).map((b) => b.accepted_answers?.[0] ?? "").filter(Boolean),
      ...(config.word_bank_distractors ?? []),
    ];
    return Array.from(new Set(pool)).sort((a, b) => a.localeCompare(b));
  }, [config.blanks, config.use_word_bank, config.word_bank_choices, config.word_bank_distractors]);

  const previewResult = useMemo(
    () => evaluatePreviewFillBlank(config, answers),
    [answers, config],
  );

  const isYoung = densityMode === "early_learners" || densityMode === "primary";
  const isDisabled =
    state !== "active" ||
    !canSubmit ||
    submitting ||
    (!config.allow_retry &&
      (mode === "preview" ? previewSubmitted : Boolean(latestResponse)));

  const showFeedback =
    state === "reviewing" ||
    (mode === "preview" && previewSubmitted) ||
    (mode === "live" && Boolean(latestResponse));

  const blankMap = useMemo(() => {
    const m = new Map<string, (typeof config.blanks)[number]>();
    for (const b of config.blanks ?? []) m.set(b.id, b);
    return m;
  }, [config]);

  const tokens = useMemo(() => {
    const passage = config.passage || "";
    return passage.split(/(\{\{[^}]+\}\})/g);
  }, [config.passage]);

  const isBlankCorrect = (blankId: string): boolean | null => {
    const slot = blankMap.get(blankId);
    if (!slot?.accepted_answers?.length) return null;
    const val = (answers[blankId] ?? "").trim();
    if (!val) return false;
    return slot.accepted_answers.some((acc) => {
      if (slot.case_sensitive ? val === acc : val.toLowerCase() === acc.toLowerCase()) {
        return true;
      }
      if (slot.numeric_tolerance !== undefined && slot.numeric_tolerance !== null) {
        const n1 = Number(val);
        const n2 = Number(acc);
        if (!Number.isNaN(n1) && !Number.isNaN(n2) && Math.abs(n1 - n2) <= slot.numeric_tolerance) {
          return true;
        }
      }
      return false;
    });
  };

  const handlePickWord = (word: string) => {
    if (isDisabled) return;
    const targetId =
      activeBlankId ||
      (config.blanks ?? []).find((b) => !(answers[b.id] ?? "").trim())?.id ||
      config.blanks?.[0]?.id;
    if (!targetId) return;
    setPreviewSubmitted(false);
    const nextAnswers = { ...answers, [targetId]: word };
    setAnswers(nextAnswers);
    // Advance focus to next unfilled blank
    const nextEmpty = (config.blanks ?? []).find(
      (b) => b.id !== targetId && !(nextAnswers[b.id] ?? "").trim(),
    );
    if (nextEmpty) setActiveBlankId(nextEmpty.id);
  };

  const handleSubmit = () => {
    if (isDisabled) return;
    if (mode === "preview") setPreviewSubmitted(true);
    onSubmit?.(answers, Math.max(0, Date.now() - startedAtRef.current));
  };

  const handleReset = () => {
    setAnswers({});
    setPreviewSubmitted(false);
    setActiveBlankId(config.blanks?.[0]?.id ?? "");
    startedAtRef.current = Date.now();
  };

  const filledCount = (config.blanks ?? []).filter(
    (b) => (answers[b.id] ?? "").trim().length > 0,
  ).length;

  return (
    <div className="flex h-full flex-col justify-between gap-3 overflow-y-auto p-3.5 text-foreground">
      <div className="space-y-3">
        {config.instructions && (
          <div className="rounded-xl border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
            {config.instructions}
          </div>
        )}

        {/* Word Bank Chips */}
        {config.use_word_bank && wordBank.length > 0 && (
          <div className="rounded-xl border border-primary/25 bg-background p-2.5">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
              Word Bank: click to fill the highlighted blank
            </p>
            <div className="flex flex-wrap gap-1.5">
              {wordBank.map((word) => {
                const used = Object.values(answers).some(
                  (v) => v.trim().toLowerCase() === word.toLowerCase(),
                );
                return (
                  <button
                    key={word}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handlePickWord(word)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-default ${
                      used
                        ? "border-primary/35 bg-primary/15 text-primary"
                        : "border-border bg-card text-foreground hover:border-ochre/60 hover:bg-secondary"
                    }`}
                  >
                    {word}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Cloze Passage Card */}
        <div
          className={`rounded-2xl border border-border bg-background p-4 leading-loose text-foreground ${
            isYoung ? "text-base" : "text-sm"
          }`}
        >
          {tokens.map((tok, idx) => {
            if (tok.startsWith("{{") && tok.endsWith("}}")) {
              const bid = tok.slice(2, -2).trim();
              const slot = blankMap.get(bid);
              if (!slot) return <span key={idx}>{tok}</span>;
              const val = answers[bid] ?? "";
              const focused = activeBlankId === bid;
              const verdict = showFeedback ? isBlankCorrect(bid) : null;

              return (
                <span key={`${bid}-${idx}`} className="mx-1 inline-flex items-center gap-1 align-baseline">
                  <input
                    type="text"
                    value={val}
                    disabled={isDisabled}
                    onFocus={() => setActiveBlankId(bid)}
                    onChange={(e) => {
                      setPreviewSubmitted(false);
                      setAnswers((prev) => ({ ...prev, [bid]: e.target.value }));
                    }}
                    placeholder={slot.hint ? slot.hint : `Blank ${bid}`}
                    aria-label={`Blank ${bid}`}
                    style={{ width: `${Math.max(110, Math.min(220, (val.length + 5) * 9))}px` }}
                    className={`rounded-lg border px-2.5 py-0.5 text-center font-medium outline-none transition-colors ${
                      isYoung ? "text-sm" : "text-xs"
                    } ${
                      verdict === true
                        ? "border-primary bg-primary/20 text-foreground"
                        : verdict === false
                          ? "border-destructive bg-destructive/20 text-destructive"
                          : focused
                            ? "border-ochre bg-card text-foreground"
                            : "border-border bg-card/90 text-foreground"
                    }`}
                  />
                  {verdict === true && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  )}
                  {verdict === false && (
                    <XCircle className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                  )}
                </span>
              );
            }
            return <InlineText key={idx} text={tok} />;
          })}
        </div>

        {/* Optional Hints & Review Explanations */}
        {(config.blanks ?? []).some((b) => b.hint || (showFeedback && (b.explanation || b.accepted_answers?.length))) && (
          <div className="space-y-1.5">
            {(config.blanks ?? []).map((b, i) => {
              const showSol = showFeedback && (b.accepted_answers?.length || b.explanation);
              if (!b.hint && !showSol) return null;
              return (
                <div
                  key={b.id}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-white/8 bg-background px-3 py-1.5 text-[11px] text-muted-foreground"
                >
                  <HelpCircle className="h-3 w-3 shrink-0 text-ochre" />
                  <span className="font-medium text-foreground">Blank {i + 1}:</span>
                  {b.hint && <span>{b.hint}</span>}
                  {showSol && b.accepted_answers?.[0] && (
                    <span className="rounded bg-primary/18 px-1.5 py-0.5 font-medium text-primary">
                      Answer: {b.accepted_answers[0]}
                    </span>
                  )}
                  {showSol && b.explanation && (
                    <span className="text-primary">: {b.explanation}</span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
        <div className="text-xs text-muted-foreground">
          {mode === "preview" && previewSubmitted ? (
            <span className="font-semibold text-primary">
              Preview Score: {previewResult.score} / {previewResult.maxScore} (
              {previewResult.correctCount}/{previewResult.totalCount})
            </span>
          ) : latestResponse ? (
            <span className="font-semibold text-primary">
              Submitted Score: {latestResponse.score} / {latestResponse.max_score} · Attempt #
              {latestResponse.attempt_number}
            </span>
          ) : (
            <span>
              {filledCount} / {config.blanks?.length ?? 0} blanks filled
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {config.allow_retry && state === "active" && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
          {state === "active" && canSubmit && (
            <button
              type="button"
              disabled={isDisabled || filledCount === 0}
              onClick={handleSubmit}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? "Checking..." : "Submit Blanks"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

