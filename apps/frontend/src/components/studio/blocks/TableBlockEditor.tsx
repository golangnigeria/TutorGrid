import { Plus, Trash2 } from "lucide-react";
import type { TablePayload } from "@/lib/lessons";

interface TableBlockEditorProps {
  payload: TablePayload;
  editable: boolean;
  onChange: (next: TablePayload) => void;
}

const MAX_COLS = 12;
const MAX_ROWS = 50;

export function TableBlockEditor({ payload, editable, onChange }: TableBlockEditorProps) {
  const headers = payload.headers.length > 0 ? payload.headers : ["Column 1"];
  const rows = payload.rows ?? [];

  const updateHeader = (colIdx: number, val: string) => {
    const nextHeaders = [...headers];
    nextHeaders[colIdx] = val;
    onChange({ ...payload, headers: nextHeaders, rows });
  };

  const updateCell = (rowIdx: number, colIdx: number, val: string) => {
    const nextRows = rows.map((row, r) => {
      if (r !== rowIdx) return row;
      const copy = [...row];
      while (copy.length < headers.length) copy.push("");
      copy[colIdx] = val;
      return copy;
    });
    onChange({ ...payload, headers, rows: nextRows });
  };

  const addColumn = () => {
    if (headers.length >= MAX_COLS) return;
    const nextHeaders = [...headers, `Column ${headers.length + 1}`];
    const nextRows = rows.map((row) => [...row, ""]);
    onChange({ ...payload, headers: nextHeaders, rows: nextRows });
  };

  const removeColumn = (colIdx: number) => {
    if (headers.length <= 1) return;
    const nextHeaders = headers.filter((_, i) => i !== colIdx);
    const nextRows = rows.map((row) => row.filter((_, i) => i !== colIdx));
    onChange({ ...payload, headers: nextHeaders, rows: nextRows });
  };

  const addRow = () => {
    if (rows.length >= MAX_ROWS) return;
    onChange({ ...payload, headers, rows: [...rows, headers.map(() => "")] });
  };

  const removeRow = (rowIdx: number) => {
    onChange({ ...payload, headers, rows: rows.filter((_, i) => i !== rowIdx) });
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4">
      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">
            {headers.length} cols · {rows.length} rows
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={headers.length >= MAX_COLS}
              onClick={addColumn}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground/90 hover:border-primary/45 disabled:opacity-40"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Column
            </button>
            <button
              type="button"
              disabled={rows.length >= MAX_ROWS}
              onClick={addRow}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-primary/35 bg-primary/14 px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-primary/24 disabled:opacity-40"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Row
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-card">
            <tr>
              {headers.map((h, cIdx) => (
                <th
                  key={cIdx}
                  className="border-b border-r border-border px-2.5 py-2 font-semibold text-foreground last:border-r-0"
                >
                  {editable ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        aria-label={`Column ${cIdx + 1} header`}
                        value={h}
                        onChange={(e) => updateHeader(cIdx, e.target.value)}
                        className="w-full min-w-[80px] bg-transparent text-xs font-semibold text-foreground focus-visible:outline-none"
                      />
                      {headers.length > 1 && (
                        <button
                          type="button"
                          title="Remove column"
                          onClick={() => removeColumn(cIdx)}
                          className="cursor-pointer text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ) : (
                    h
                  )}
                </th>
              ))}
              {editable && <th className="w-8 border-b border-border px-1.5" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-background">
            {rows.map((row, rIdx) => (
              <tr key={rIdx}>
                {headers.map((_, cIdx) => (
                  <td
                    key={cIdx}
                    className="border-r border-border px-2.5 py-1.5 text-foreground/90 last:border-r-0"
                  >
                    {editable ? (
                      <input
                        type="text"
                        aria-label={`Row ${rIdx + 1} column ${cIdx + 1}`}
                        value={row[cIdx] ?? ""}
                        onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                        className="w-full min-w-[80px] bg-transparent text-xs text-foreground/90 placeholder:text-muted-foreground focus-visible:outline-none"
                        placeholder="-"
                      />
                    ) : (
                      row[cIdx] || "-"
                    )}
                  </td>
                ))}
                {editable && (
                  <td className="px-1.5 text-center">
                    <button
                      type="button"
                      title="Remove row"
                      onClick={() => removeRow(rIdx)}
                      className="cursor-pointer text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editable ? (
        <input
          type="text"
          aria-label="Table caption"
          value={payload.caption}
          onChange={(e) => onChange({ ...payload, caption: e.target.value })}
          placeholder="Optional table caption..."
          className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground/90 placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
        />
      ) : (
        payload.caption && <p className="text-xs text-muted-foreground">{payload.caption}</p>
      )}
    </div>
  );
}
