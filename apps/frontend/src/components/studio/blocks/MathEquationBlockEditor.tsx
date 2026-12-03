import { useMemo } from "react";
import katex from "katex";
import type { MathEquationPayload } from "@/lib/lessons";

interface KaTeXFormulaProps {
  latex: string;
  displayMode?: boolean;
  emptyPlaceholder?: string;
}

// Strictly enforces trust: false per ADR 0007 (OD-06) so untrusted LaTeX commands
// (\href, \htmlClass, etc.) cannot inject executable HTML or scripts.
export function KaTeXFormula({
  latex,
  displayMode = true,
  emptyPlaceholder = "Enter LaTeX to preview equation...",
}: KaTeXFormulaProps) {
  const renderedHTML = useMemo(() => {
    const trimmed = latex.trim();
    if (!trimmed) return "";
    return katex.renderToString(trimmed, {
      displayMode,
      throwOnError: false,
      strict: "ignore",
      trust: false,
      errorColor: "#F4C2C2",
    });
  }, [latex, displayMode]);

  if (!renderedHTML) {
    return <p className="text-xs italic text-muted-foreground">{emptyPlaceholder}</p>;
  }

  return (
    <div
      className="tutorgrid-katex overflow-x-auto"
      dangerouslySetInnerHTML={{ __html: renderedHTML }}
    />
  );
}

const STEM_SNIPPETS: Array<{ label: string; snippet: string }> = [
  { label: "a/b", snippet: "\\frac{a}{b}" },
  { label: "√x", snippet: "\\sqrt{x}" },
  { label: "x²", snippet: "x^{2}" },
  { label: "±", snippet: "\\pm" },
  { label: "∑", snippet: "\\sum_{i=1}^{n}" },
  { label: "∫", snippet: "\\int_{a}^{b}" },
  { label: "≤", snippet: "\\leq" },
  { label: "≠", snippet: "\\neq" },
  { label: "π", snippet: "\\pi" },
  { label: "θ", snippet: "\\theta" },
];

interface MathEquationBlockEditorProps {
  payload: MathEquationPayload;
  editable: boolean;
  onChange: (next: MathEquationPayload) => void;
}

export function MathEquationBlockEditor({
  payload,
  editable,
  onChange,
}: MathEquationBlockEditorProps) {
  const insertSnippet = (snippet: string) => {
    const base = payload.latex;
    const spacer = base && !base.endsWith(" ") ? " " : "";
    onChange({ ...payload, latex: `${base}${spacer}${snippet}` });
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4">
      {editable && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {STEM_SNIPPETS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => insertSnippet(item.snippet)}
                  className="cursor-pointer rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-foreground/90 hover:border-primary/45 hover:text-primary"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-0.5 text-[11px]">
              {(["block", "inline"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChange({ ...payload, display_mode: mode })}
                  className={`cursor-pointer rounded-md px-2 py-0.5 capitalize transition-colors ${
                    payload.display_mode === mode
                      ? "bg-primary/22 text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            aria-label="LaTeX equation"
            value={payload.latex}
            onChange={(e) => onChange({ ...payload, latex: e.target.value })}
            placeholder="e.g., \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
            className="w-full rounded-xl border border-border bg-card/90 px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
          />
        </div>
      )}

      {/* Live KaTeX Preview Surface */}
      <div
        className={`rounded-xl border border-primary/22 bg-muted/65 px-4 py-3 ${
          payload.display_mode === "block" ? "text-center" : "text-left"
        }`}
      >
        <KaTeXFormula
          latex={payload.latex}
          displayMode={payload.display_mode === "block"}
        />
      </div>

      {editable ? (
        <input
          type="text"
          aria-label="Equation caption"
          value={payload.caption}
          onChange={(e) => onChange({ ...payload, caption: e.target.value })}
          placeholder="Optional equation caption or formula name..."
          className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground/90 placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
        />
      ) : (
        payload.caption && (
          <p className="text-center text-xs text-muted-foreground">{payload.caption}</p>
        )
      )}
    </div>
  );
}
