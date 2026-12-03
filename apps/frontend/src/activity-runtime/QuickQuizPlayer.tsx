import { memo, useEffect, useMemo, useRef, useState } from "react";
import katex from "katex";
import { CheckCircle2, Clock, RotateCcw, Send, XCircle } from "lucide-react";
import type {
  ActivityResponseRecord,
  ActivityRunState,
  QuickQuizConfig,
} from "@/lib/activities";
import type { DensityMode } from "@/lib/lessons";
import { evaluatePreviewQuickQuiz } from "./contracts";

interface QuickQuizPlayerProps {
  config: QuickQuizConfig;
  densityMode: DensityMode;
  state: ActivityRunState;
  mode: "preview" | "live";
  canSubmit: boolean;
  submitting?: boolean;
  latestResponse?: ActivityResponseRecord | null;
  onSubmit?: (answers: Record<string, string>, durationMs: number) => void;
}

function renderInlineKatexText(text: string): string {
  // Split around $...$ safely; render KaTeX with trust: false (OD-06 / XSS hardened)
  const parts = text.split(/(\$[^$]+\$)/g);
  return parts
    .map((part) => {
      if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
        const latex = part.slice(1, -1);
        try {
          return katex.renderToString(latex, {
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

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const InlineMathText = memo(function InlineMathText({ text }: { text: string }) {
  const html = useMemo(() => renderInlineKatexText(text), [text]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
});

export function QuickQuizPlayer({
  config,
  densityMode,
  state,
  mode,
  canSubmit,
  submitting = false,
  latestResponse,
  onSubmit,
}: QuickQuizPlayerProps) {
  const [answers, setAnswers] = useState<Record<string, string>>(
    () => latestResponse?.response?.answers ?? {},
  );
  const [previewSubmitted, setPreviewSubmitted] = useState(false);
  const startedAtRef = useRef(Date.now());
  const [remainingSec, setRemainingSec] = useState<number>(
    config.time_limit_seconds || 0,
  );

  useEffect(() => {
    if (latestResponse?.response?.answers) {
      setAnswers(latestResponse.response.answers);
    }
  }, [latestResponse?.id, latestResponse?.response?.answers]);

  useEffect(() => {
    setRemainingSec(config.time_limit_seconds || 0);
  }, [config.time_limit_seconds]);

  useEffect(() => {
    if (state !== "active" || !config.time_limit_seconds || remainingSec <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setRemainingSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [config.time_limit_seconds, remainingSec, state]);

  const previewResult = useMemo(
    () => evaluatePreviewQuickQuiz(config, answers),
    [answers, config],
  );

  const isYoung = densityMode === "early_learners" || densityMode === "primary";
  const isDisabled =
    state !== "active" ||
    !canSubmit ||
    submitting ||
    (Boolean(config.time_limit_seconds) && remainingSec === 0) ||
    (!config.allow_retry &&
      (mode === "preview" ? previewSubmitted : Boolean(latestResponse)));

  const showFeedback =
    state === "reviewing" ||
    (mode === "preview" && previewSubmitted && config.show_immediate_feedback) ||
    (mode === "live" && Boolean(latestResponse) && config.show_immediate_feedback);

  const handleSubmit = () => {
    if (isDisabled) return;
    if (mode === "preview") {
      setPreviewSubmitted(true);
    }
    onSubmit?.(answers, Math.max(0, Date.now() - startedAtRef.current));
  };

  const handleReset = () => {
    setAnswers({});
    setPreviewSubmitted(false);
    startedAtRef.current = Date.now();
  };

  return (
    <div className="flex h-full flex-col justify-between gap-3 overflow-y-auto p-3.5 text-foreground">
      <div className="space-y-3">
        {config.instructions && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
            <span>{config.instructions}</span>
            {Boolean(config.time_limit_seconds) && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-ochre/35 bg-ochre/12 px-2 py-0.5 text-[11px] font-medium tabular-nums text-ochre">
                <Clock className="h-3 w-3" />
                {Math.floor(remainingSec / 60)}:
                {String(remainingSec % 60).padStart(2, "0")}
              </span>
            )}
          </div>
        )}

        {(config.questions ?? []).map((q, qIdx) => {
          const picked = answers[q.id];
          const isQCorrect =
            Boolean(q.correct_option_id) && picked === q.correct_option_id;
          return (
            <div
              key={q.id}
              className="rounded-xl border border-border bg-background p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <p
                  className={`font-medium text-foreground ${
                    isYoung ? "text-sm leading-relaxed" : "text-xs leading-relaxed"
                  }`}
                >
                  <span className="mr-1.5 font-semibold text-primary">
                    {qIdx + 1}.
                  </span>
                  <InlineMathText text={q.prompt} />
                </p>
                <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                  {q.points} pts
                </span>
              </div>

              <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                {(q.options ?? []).map((opt) => {
                  const selected = picked === opt.id;
                  const revealCorrect =
                    showFeedback && q.correct_option_id === opt.id;
                  const revealWrong =
                    showFeedback &&
                    selected &&
                    Boolean(q.correct_option_id) &&
                    q.correct_option_id !== opt.id;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => {
                        setPreviewSubmitted(false);
                        setAnswers((prev) => ({ ...prev, [q.id]: opt.id }));
                      }}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 text-left transition-colors disabled:cursor-default ${
                        isYoung ? "py-2.5 text-sm" : "py-2 text-xs"
                      } ${
                        revealCorrect
                          ? "border-primary bg-primary/22 text-foreground"
                          : revealWrong
                            ? "border-destructive bg-destructive/20 text-foreground"
                            : selected
                              ? "border-ochre bg-ochre/18 text-foreground"
                              : "border-border bg-card text-foreground hover:border-primary/45"
                      }`}
                    >
                      <InlineMathText text={opt.label} />
                      {revealCorrect && (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" />
                      )}
                      {revealWrong && (
                        <XCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
                      )}
                    </button>
                  );
                })}
              </div>

              {showFeedback && q.explanation && (
                <p
                  className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                    isQCorrect
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-ochre/30 bg-ochre/10 text-ochre"
                  }`}
                >
                  <InlineMathText text={q.explanation} />
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer Actions & Result Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
        <div className="text-xs text-muted-foreground">
          {mode === "preview" && previewSubmitted ? (
            <span className="font-semibold text-primary">
              Preview Score: {previewResult.score} / {previewResult.maxScore} (
              {previewResult.correctCount}/{previewResult.totalCount})
            </span>
          ) : latestResponse ? (
            <span className="font-semibold text-primary">
              Submitted Score: {latestResponse.score} /{" "}
              {latestResponse.max_score} · Attempt #{latestResponse.attempt_number}
            </span>
          ) : (
            <span>
              {Object.keys(answers).length} / {config.questions.length} answered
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
              disabled={isDisabled || Object.keys(answers).length === 0}
              onClick={handleSubmit}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? "Checking..." : "Submit Check"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
