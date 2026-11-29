import { ArrowDown, ArrowUp, CheckCircle2, Plus, Trash2 } from "lucide-react";
import type { WorkedExamplePayload, WorkedExampleStep } from "@/lib/lessons";
import { KaTeXFormula } from "@/components/studio/blocks/MathEquationBlockEditor";

interface WorkedExampleBlockEditorProps {
  payload: WorkedExamplePayload;
  editable: boolean;
  onChange: (next: WorkedExamplePayload) => void;
}

export function WorkedExampleBlockEditor({
  payload,
  editable,
  onChange,
}: WorkedExampleBlockEditorProps) {
  const steps = payload.steps ?? [];

  const updateStep = (idx: number, patch: Partial<WorkedExampleStep>) => {
    const next = steps.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChange({ ...payload, steps: next });
  };

  const addStep = () => {
    if (steps.length >= 20) return;
    onChange({
      ...payload,
      steps: [...steps, { label: `Step ${steps.length + 1}`, explanation: "", latex: "" }],
    });
  };

  const moveStep = (idx: number, dir: "up" | "down") => {
    const target = dir === "up" ? idx - 1 : idx + 1;
    if (target < 0 || target >= steps.length) return;
    const copy = [...steps];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    onChange({ ...payload, steps: copy });
  };

  const removeStep = (idx: number) => {
    onChange({ ...payload, steps: steps.filter((_, i) => i !== idx) });
  };

  return (
    <div className="space-y-3 rounded-xl border border-[#8FAF94]/25 bg-[#101411]/75 p-4">
      {/* Problem Prompt */}
      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#8FAF94]">
          Problem / Prompt
        </label>
        {editable ? (
          <textarea
            rows={2}
            value={payload.prompt}
            onChange={(e) => onChange({ ...payload, prompt: e.target.value })}
            placeholder="State the worked example problem or sentence to analyze..."
            className="mt-1 w-full rounded-xl border border-[#F3F0E8]/14 bg-[#181F1A]/90 px-3 py-2 text-xs text-[#F3F0E8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
          />
        ) : (
          <p className="mt-1 text-sm font-medium text-[#F3F0E8]">
            {payload.prompt || "Worked example"}
          </p>
        )}
      </div>

      {/* Ordered Steps */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[#A6B0A8]">
            Guided Steps ({steps.length})
          </span>
          {editable && (
            <button
              type="button"
              disabled={steps.length >= 20}
              onClick={addStep}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#8FAF94]/35 bg-[#8FAF94]/14 px-2.5 py-1 text-[11px] font-medium text-[#8FAF94] hover:bg-[#8FAF94]/24 disabled:opacity-40"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Add Step
            </button>
          )}
        </div>

        {steps.map((step, idx) => (
          <div
            key={idx}
            className="space-y-2 rounded-xl border border-[#F3F0E8]/10 bg-[#181F1A]/82 p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#8FAF94]/40 bg-[#8FAF94]/15 text-[10px] font-semibold text-[#8FAF94]">
                  {idx + 1}
                </span>
                {editable ? (
                  <input
                    type="text"
                    aria-label={`Step ${idx + 1} title`}
                    value={step.label}
                    onChange={(e) => updateStep(idx, { label: e.target.value })}
                    placeholder={`Step ${idx + 1}`}
                    className="w-full bg-transparent text-xs font-semibold text-[#F3F0E8] focus-visible:outline-none"
                  />
                ) : (
                  <span className="text-xs font-semibold text-[#F3F0E8]">
                    {step.label || `Step ${idx + 1}`}
                  </span>
                )}
              </div>

              {editable && (
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveStep(idx, "up")}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[#A6B0A8] hover:bg-[#222B24] disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === steps.length - 1}
                    onClick={() => moveStep(idx, "down")}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[#A6B0A8] hover:bg-[#222B24] disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeStep(idx)}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[#F4C2C2] hover:bg-[#D97373]/18"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {editable ? (
              <div className="space-y-1.5">
                <textarea
                  rows={2}
                  aria-label={`Step ${idx + 1} explanation`}
                  value={step.explanation}
                  onChange={(e) => updateStep(idx, { explanation: e.target.value })}
                  placeholder="Explain the reasoning for this step..."
                  className="w-full rounded-lg border border-[#F3F0E8]/10 bg-[#101411]/80 px-2.5 py-1.5 text-xs text-[#E3E1D8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
                />
                <input
                  type="text"
                  aria-label={`Step ${idx + 1} optional LaTeX`}
                  value={step.latex}
                  onChange={(e) => updateStep(idx, { latex: e.target.value })}
                  placeholder="Optional LaTeX formula (e.g., 2x = 8)"
                  className="w-full rounded-lg border border-[#F3F0E8]/10 bg-[#101411]/80 px-2.5 py-1 font-mono text-[11px] text-[#D6C29F] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
                />
              </div>
            ) : (
              step.explanation && (
                <p className="text-xs leading-relaxed text-[#E3E1D8]">{step.explanation}</p>
              )
            )}

            {step.latex.trim() !== "" && (
              <div className="rounded-lg border border-[#8FAF94]/18 bg-[#101411]/75 px-3 py-1.5">
                <KaTeXFormula latex={step.latex} displayMode={false} />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Final Answer */}
      <div className="rounded-xl border border-[#8FAF94]/35 bg-[#8FAF94]/10 p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#8FAF94]">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Final Answer / Takeaway
        </div>
        {editable ? (
          <input
            type="text"
            aria-label="Final answer"
            value={payload.final_answer}
            onChange={(e) => onChange({ ...payload, final_answer: e.target.value })}
            placeholder="e.g., x = 2 or x = 3"
            className="mt-1.5 w-full rounded-lg border border-[#8FAF94]/25 bg-[#101411]/85 px-2.5 py-1.5 text-xs font-medium text-[#F3F0E8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
          />
        ) : (
          <p className="mt-1 text-xs font-semibold text-[#F3F0E8]">
            {payload.final_answer || "—"}
          </p>
        )}
      </div>
    </div>
  );
}
