import type {
  ActivityRefPayload,
  CodeSnippetPayload,
  LessonBlock,
  LessonBlockPayload,
  MathEquationPayload,
  ResourceAttachmentPayload,
  ResourceRefInfo,
  TablePayload,
  TeacherNotePayload,
  TiptapJSONDoc,
  WhiteboardRefPayload,
  WorkedExamplePayload,
} from "@/lib/lessons";
import { RichTextBlockEditor } from "@/components/studio/RichTextBlockEditor";
import { ResourceAttachmentBlockCard } from "@/components/studio/ResourceAttachmentBlockCard";
import { MathEquationBlockEditor } from "@/components/studio/blocks/MathEquationBlockEditor";
import { CodeSnippetBlockEditor } from "@/components/studio/blocks/CodeSnippetBlockEditor";
import { TableBlockEditor } from "@/components/studio/blocks/TableBlockEditor";
import { WorkedExampleBlockEditor } from "@/components/studio/blocks/WorkedExampleBlockEditor";
import { TeacherNoteBlockEditor } from "@/components/studio/blocks/TeacherNoteBlockEditor";
import { WhiteboardRefBlockCard } from "@/components/studio/blocks/WhiteboardRefBlockCard";
import { ActivityRefBlockCard } from "@/components/studio/blocks/ActivityRefBlockCard";

interface BlockRendererProps {
  block: LessonBlock;
  lessonId?: string;
  editable: boolean;
  audience?: "teacher" | "learner";
  resourceAvailability: Record<string, ResourceRefInfo>;
  onChangePayload?: (next: LessonBlockPayload) => void;
  onReplaceAttachment?: () => void;
  onReplaceWhiteboard?: () => void;
  onReplaceActivity?: () => void;
}

const noop = () => {};

export function BlockRenderer({
  block,
  lessonId,
  editable,
  audience = "teacher",
  resourceAvailability,
  onChangePayload = noop,
  onReplaceAttachment = noop,
  onReplaceWhiteboard,
  onReplaceActivity,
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
    case "whiteboard_ref":
      return (
        <WhiteboardRefBlockCard
          payload={block.payload as WhiteboardRefPayload}
          lessonId={lessonId}
          editable={editable}
          audience={audience}
          onChange={(next) => onChangePayload(next)}
          onReplaceBoard={onReplaceWhiteboard}
        />
      );
    case "activity_ref":
      return (
        <ActivityRefBlockCard
          payload={block.payload as ActivityRefPayload}
          lessonId={lessonId}
          editable={editable}
          audience={audience}
          onChange={(next) => onChangePayload(next)}
          onReplaceActivity={onReplaceActivity}
        />
      );
    default:
      return null;
  }
}
