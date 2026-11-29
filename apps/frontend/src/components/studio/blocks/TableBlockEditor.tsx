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
    <div className="space-y-3 rounded-xl border border-[#F3F0E8]/12 bg-[#101411]/75 p-4">
      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[#A6B0A8]">
            {headers.length} cols · {rows.length} rows
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={headers.length >= MAX_COLS}
              onClick={addColumn}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#F3F0E8]/14 bg-[#181F1A] px-2.5 py-1 text-[11px] font-medium text-[#E3E1D8] hover:border-[#8FAF94]/45 disabled:opacity-40"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Column
            </button>
            <button
              type="button"
              disabled={rows.length >= MAX_ROWS}
              onClick={addRow}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#8FAF94]/35 bg-[#8FAF94]/14 px-2.5 py-1 text-[11px] font-medium text-[#8FAF94] hover:bg-[#8FAF94]/24 disabled:opacity-40"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Row
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-[#F3F0E8]/12">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-[#181F1A]">
            <tr>
              {headers.map((h, cIdx) => (
                <th
                  key={cIdx}
                  className="border-b border-r border-[#F3F0E8]/10 px-2.5 py-2 font-semibold text-[#F3F0E8] last:border-r-0"
                >
                  {editable ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        aria-label={`Column ${cIdx + 1} header`}
                        value={h}
                        onChange={(e) => updateHeader(cIdx, e.target.value)}
                        className="w-full min-w-[80px] bg-transparent text-xs font-semibold text-[#F3F0E8] focus-visible:outline-none"
                      />
                      {headers.length > 1 && (
                        <button
                          type="button"
                          title="Remove column"
                          onClick={() => removeColumn(cIdx)}
                          className="cursor-pointer text-[#7E8A80] hover:text-[#F4C2C2]"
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
              {editable && <th className="w-8 border-b border-[#F3F0E8]/10 px-1.5" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F3F0E8]/10 bg-[#101411]/60">
            {rows.map((row, rIdx) => (
              <tr key={rIdx}>
                {headers.map((_, cIdx) => (
                  <td
                    key={cIdx}
                    className="border-r border-[#F3F0E8]/10 px-2.5 py-1.5 text-[#E3E1D8] last:border-r-0"
                  >
                    {editable ? (
                      <input
                        type="text"
                        aria-label={`Row ${rIdx + 1} column ${cIdx + 1}`}
                        value={row[cIdx] ?? ""}
                        onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                        className="w-full min-w-[80px] bg-transparent text-xs text-[#E3E1D8] placeholder:text-[#6E7A70] focus-visible:outline-none"
                        placeholder="—"
                      />
                    ) : (
                      row[cIdx] || "—"
                    )}
                  </td>
                ))}
                {editable && (
                  <td className="px-1.5 text-center">
                    <button
                      type="button"
                      title="Remove row"
                      onClick={() => removeRow(rIdx)}
                      className="cursor-pointer text-[#7E8A80] hover:text-[#F4C2C2]"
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
          className="w-full rounded-lg border border-[#F3F0E8]/10 bg-[#181F1A]/80 px-2.5 py-1.5 text-xs text-[#E3E1D8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
        />
      ) : (
        payload.caption && <p className="text-xs text-[#A6B0A8]">{payload.caption}</p>
      )}
    </div>
  );
}
