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
    <div className="flex h-full flex-col justify-between gap-3 overflow-y-auto p-3.5 text-[#F3F0E8]">
      <div className="space-y-3">
        {config.instructions && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#101411]/65 px-3 py-2 text-xs text-[#A6B0A8]">
            <span>{config.instructions}</span>
            {Boolean(config.time_limit_seconds) && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#D6C29F]/35 bg-[#D6C29F]/12 px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#D6C29F]">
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
              className="rounded-xl border border-white/10 bg-[#101411]/75 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <p
                  className={`font-medium text-[#F3F0E8] ${
                    isYoung ? "text-sm leading-relaxed" : "text-xs leading-relaxed"
                  }`}
                >
                  <span className="mr-1.5 font-semibold text-[#8FAF94]">
                    {qIdx + 1}.
                  </span>
                  <InlineMathText text={q.prompt} />
                </p>
                <span className="shrink-0 text-[10px] tabular-nums text-[#A6B0A8]">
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
                          ? "border-[#8FAF94] bg-[#8FAF94]/22 text-[#F3F0E8]"
                          : revealWrong
                            ? "border-[#D47A6A] bg-[#D47A6A]/20 text-[#F3F0E8]"
                            : selected
                              ? "border-[#D6C29F] bg-[#D6C29F]/18 text-[#F3F0E8]"
                              : "border-white/10 bg-[#181F1A]/85 text-[#D8DDD8] hover:border-[#8FAF94]/45"
                      }`}
                    >
                      <InlineMathText text={opt.label} />
                      {revealCorrect && (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#8FAF94]" />
                      )}
                      {revealWrong && (
                        <XCircle className="h-3.5 w-3.5 shrink-0 text-[#D47A6A]" />
                      )}
                    </button>
                  );
                })}
              </div>

              {showFeedback && q.explanation && (
                <p
                  className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                    isQCorrect
                      ? "border-[#8FAF94]/30 bg-[#8FAF94]/10 text-[#C9E4CE]"
                      : "border-[#D6C29F]/30 bg-[#D6C29F]/10 text-[#D6C29F]"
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
        <div className="text-xs text-[#A6B0A8]">
          {mode === "preview" && previewSubmitted ? (
            <span className="font-semibold text-[#8FAF94]">
              Preview Score: {previewResult.score} / {previewResult.maxScore} (
              {previewResult.correctCount}/{previewResult.totalCount})
            </span>
          ) : latestResponse ? (
            <span className="font-semibold text-[#8FAF94]">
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
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/12 bg-[#101411]/70 px-2.5 py-1.5 text-[11px] text-[#A6B0A8] hover:text-[#F3F0E8]"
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
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#8FAF94] px-3 py-1.5 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8] disabled:opacity-45"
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
