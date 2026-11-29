import { EyeOff } from "lucide-react";
import {
  TEACHER_NOTE_TYPE_OPTIONS,
  emptyRichTextDoc,
  type TeacherNotePayload,
  type TeacherNoteType,
} from "@/lib/lessons";
import { RichTextBlockEditor } from "@/components/studio/RichTextBlockEditor";

interface TeacherNoteBlockEditorProps {
  payload: TeacherNotePayload;
  editable: boolean;
  onChange: (next: TeacherNotePayload) => void;
}

export function TeacherNoteBlockEditor({
  payload,
  editable,
  onChange,
}: TeacherNoteBlockEditorProps) {
  const noteType = payload.note_type || "prep";
  const body = payload.body?.type === "doc" ? payload.body : emptyRichTextDoc();

  const noteLabel =
    TEACHER_NOTE_TYPE_OPTIONS.find((opt) => opt.value === noteType)?.label ?? "Preparation";

  return (
    <div className="space-y-2.5 rounded-xl border border-[#D6C29F]/35 bg-[#D6C29F]/7 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <EyeOff className="h-3.5 w-3.5 text-[#D6C29F]" aria-hidden="true" />
          <span className="text-[11px] font-semibold text-[#D6C29F]">
            Teacher Only — Hidden from Learners
          </span>
        </div>

        {editable ? (
          <select
            aria-label="Teacher note category"
            value={noteType}
            onChange={(e) =>
              onChange({
                ...payload,
                note_type: e.target.value as TeacherNoteType,
              })
            }
            className="min-h-7 rounded-lg border border-[#D6C29F]/30 bg-[#101411]/90 px-2 py-0.5 text-[11px] font-medium text-[#D6C29F] focus-visible:border-[#D6C29F] focus-visible:outline-none"
          >
            {TEACHER_NOTE_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="rounded-full border border-[#D6C29F]/30 bg-[#101411]/80 px-2 py-0.5 text-[10px] font-medium text-[#D6C29F]">
            {noteLabel}
          </span>
        )}
      </div>

      <RichTextBlockEditor
        value={body}
        editable={editable}
        placeholder="Write private teacher guidance, answer keys, pacing cues, or differentiation notes..."
        onChange={(nextBody) => onChange({ ...payload, body: nextBody })}
      />
    </div>
  );
}
