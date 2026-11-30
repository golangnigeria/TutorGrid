import type {
  CodeSnippetPayload,
  LessonBlock,
  LessonBlockPayload,
  MathEquationPayload,
  ResourceAttachmentPayload,
  ResourceRefInfo,
  TablePayload,
  TeacherNotePayload,
  TiptapJSONDoc,
  WorkedExamplePayload,
} from "@/lib/lessons";
import { RichTextBlockEditor } from "@/components/studio/RichTextBlockEditor";
import { ResourceAttachmentBlockCard } from "@/components/studio/ResourceAttachmentBlockCard";
import { MathEquationBlockEditor } from "@/components/studio/blocks/MathEquationBlockEditor";
import { CodeSnippetBlockEditor } from "@/components/studio/blocks/CodeSnippetBlockEditor";
import { TableBlockEditor } from "@/components/studio/blocks/TableBlockEditor";
import { WorkedExampleBlockEditor } from "@/components/studio/blocks/WorkedExampleBlockEditor";
import { TeacherNoteBlockEditor } from "@/components/studio/blocks/TeacherNoteBlockEditor";

interface BlockRendererProps {
  block: LessonBlock;
  editable: boolean;
  audience?: "teacher" | "learner";
  resourceAvailability: Record<string, ResourceRefInfo>;
  onChangePayload?: (next: LessonBlockPayload) => void;
  onReplaceAttachment?: () => void;
}

const noop = () => {};

export function BlockRenderer({
  block,
  editable,
  audience = "teacher",
  resourceAvailability,
  onChangePayload = noop,
  onReplaceAttachment = noop,
}: BlockRendererProps) {
  if (audience === "learner" && block.block_type === "teacher_note") {
    return null;
  }

  switch (block.block_type) {
    case "rich_text":
      return (
        <RichTextBlockEditor
          value={block.payload as TiptapJSONDoc}
          editable={editable}
          onChange={(next) => onChangePayload(next)}
        />
      );
    case "resource_attachment": {
      const payload = block.payload as ResourceAttachmentPayload;
      return (
        <ResourceAttachmentBlockCard
          payload={payload}
          availability={resourceAvailability[payload.resource_id]}
          editable={editable}
          audience={audience}
          onChange={(next) => onChangePayload(next)}
          onReplaceFile={onReplaceAttachment}
        />
      );
    }
    case "math_equation":
      return (
        <MathEquationBlockEditor
          payload={block.payload as MathEquationPayload}
          editable={editable}
          onChange={(next) => onChangePayload(next)}
        />
      );
    case "code_snippet":
      return (
        <CodeSnippetBlockEditor
          payload={block.payload as CodeSnippetPayload}
          editable={editable}
          onChange={(next) => onChangePayload(next)}
        />
      );
    case "table":
      return (
        <TableBlockEditor
          payload={block.payload as TablePayload}
          editable={editable}
          onChange={(next) => onChangePayload(next)}
        />
      );
    case "worked_example":
      return (
        <WorkedExampleBlockEditor
          payload={block.payload as WorkedExamplePayload}
          editable={editable}
          onChange={(next) => onChangePayload(next)}
        />
      );
    case "teacher_note":
      return (
        <TeacherNoteBlockEditor
          payload={block.payload as TeacherNotePayload}
          editable={editable}
          onChange={(next) => onChangePayload(next)}
        />
      );
    default:
      return null;
  }
}
