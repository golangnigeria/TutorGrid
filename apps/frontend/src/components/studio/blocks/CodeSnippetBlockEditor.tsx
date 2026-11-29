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
    <div className="space-y-3 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/78 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {editable ? (
            <>
              <select
                aria-label="Code language"
                value={payload.language}
                onChange={(e) => onChange({ ...payload, language: e.target.value })}
                className="min-h-8 rounded-lg border border-[#F3F0E8]/14 bg-[#181F1A] px-2.5 py-1 text-xs text-[#F3F0E8] focus-visible:border-[#8FAF94] focus-visible:outline-none"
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
                className="min-h-8 w-44 rounded-lg border border-[#F3F0E8]/14 bg-[#181F1A] px-2.5 py-1 font-mono text-xs text-[#E3E1D8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
              />
            </>
          ) : (
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-md border border-[#8FAF94]/30 bg-[#8FAF94]/12 px-2 py-0.5 font-mono text-[11px] text-[#8FAF94]">
                {payload.language}
              </span>
              {payload.filename && (
                <span className="font-mono text-[#E3E1D8]">{payload.filename}</span>
              )}
            </div>
          )}
        </div>

        {editable && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#A6B0A8]">
            <input
              type="checkbox"
              checked={payload.show_line_numbers}
              onChange={(e) =>
                onChange({ ...payload, show_line_numbers: e.target.checked })
              }
              className="accent-[#8FAF94]"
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
          className="w-full rounded-xl border border-[#F3F0E8]/14 bg-[#141A16] p-3 font-mono text-xs leading-relaxed text-[#F3F0E8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
        />
      )}

      {codeText.trim() !== "" && (
        <div className="overflow-x-auto rounded-xl border border-[#F3F0E8]/10 bg-[#0D110E] p-3">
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
                      <span className="table-cell select-none pr-3 text-right text-[11px] text-[#6E7A70]">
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
