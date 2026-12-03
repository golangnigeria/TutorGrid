import { Highlight, themes } from "prism-react-renderer";
import { CODE_LANGUAGE_OPTIONS, type CodeSnippetPayload } from "@/lib/lessons";

interface CodeSnippetBlockEditorProps {
  payload: CodeSnippetPayload;
  editable: boolean;
  onChange: (next: CodeSnippetPayload) => void;
}

function mapPrismLanguage(lang: string): string {
  switch (lang) {
    case "plaintext":
    case "pseudocode":
    case "matlab":
    case "r":
      return "clike";
    case "csharp":
      return "clike";
    case "html":
      return "markup";
    default:
      return lang;
  }
}

export function CodeSnippetBlockEditor({
  payload,
  editable,
  onChange,
}: CodeSnippetBlockEditorProps) {
  const codeText = payload.code || "";

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {editable ? (
            <>
              <select
                aria-label="Code language"
                value={payload.language}
                onChange={(e) => onChange({ ...payload, language: e.target.value })}
                className="min-h-8 rounded-lg border border-border bg-card px-2.5 py-1 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
              >
                {CODE_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <input
                type="text"
                aria-label="Optional filename"
                value={payload.filename}
                onChange={(e) => onChange({ ...payload, filename: e.target.value })}
                placeholder="filename.py (optional)"
                className="min-h-8 w-44 rounded-lg border border-border bg-card px-2.5 py-1 font-mono text-xs text-foreground/90 placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
              />
            </>
          ) : (
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-md border border-primary/30 bg-primary/12 px-2 py-0.5 font-mono text-[11px] text-primary">
                {payload.language}
              </span>
              {payload.filename && (
                <span className="font-mono text-foreground/90">{payload.filename}</span>
              )}
            </div>
          )}
        </div>

        {editable && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
            <input
              type="checkbox"
              checked={payload.show_line_numbers}
              onChange={(e) =>
                onChange({ ...payload, show_line_numbers: e.target.checked })
              }
              className="accent-primary"
            />
            Line numbers
          </label>
        )}
      </div>

      {editable && (
        <textarea
          rows={5}
          spellCheck={false}
          aria-label="Code snippet source"
          value={codeText}
          onChange={(e) => onChange({ ...payload, code: e.target.value })}
          placeholder="Write or paste example code..."
          className="w-full rounded-xl border border-border bg-muted/75 p-3 font-mono text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
        />
      )}

      {codeText.trim() !== "" && (
        <div className="overflow-x-auto rounded-xl border border-border bg-[#0D110E] p-3">
          <Highlight
            theme={themes.nightOwl}
            code={codeText}
            language={mapPrismLanguage(payload.language)}
          >
            {({ tokens, getLineProps, getTokenProps }) => (
              <pre className="m-0 font-mono text-xs leading-relaxed">
                {tokens.map((line, i) => (
                  <div key={i} {...getLineProps({ line })} className="table-row">
                    {payload.show_line_numbers && (
                      <span className="table-cell select-none pr-3 text-right text-[11px] text-muted-foreground">
                        {i + 1}
                      </span>
                    )}
                    <span className="table-cell">
                      {line.map((token, key) => (
                        <span key={key} {...getTokenProps({ token })} />
                      ))}
                    </span>
                  </div>
                ))}
              </pre>
            )}
          </Highlight>
        </div>
      )}
    </div>
  );
}
