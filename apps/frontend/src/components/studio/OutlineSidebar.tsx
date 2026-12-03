import { ArrowDown, ArrowUp, Clock, CornerDownRight, Plus, Trash2 } from "lucide-react";
import { stageTagLabel, type LessonBlock, type LessonSection } from "@/lib/lessons";

interface OutlineSidebarProps {
  sections: LessonSection[];
  blocks: LessonBlock[];
  activeSectionId: string | null;
  editable: boolean;
  onSelectSection: (sectionId: string) => void;
  onAddRootSection: () => void;
  onAddSubsection: (parentSectionId: string) => void;
  onMoveSection: (sectionId: string, direction: "up" | "down") => void;
  onDeleteSection: (sectionId: string) => void;
}

export function OutlineSidebar({
  sections,
  blocks,
  activeSectionId,
  editable,
  onSelectSection,
  onAddRootSection,
  onAddSubsection,
  onMoveSection,
  onDeleteSection,
}: OutlineSidebarProps) {
  const roots = sections
    .filter((s) => !s.parent_section_id)
    .sort((a, b) => a.position - b.position);

  const childrenOf = (parentId: string) =>
    sections
      .filter((s) => s.parent_section_id === parentId)
      .sort((a, b) => a.position - b.position);

  const blockCountFor = (sectionId: string) =>
    blocks.filter((b) => b.section_id === sectionId).length;

  const totalMinutes = sections.reduce((sum, s) => sum + (s.estimated_minutes ?? 0), 0);

  return (
    <aside
      aria-label="Lesson outline"
      className="flex h-full flex-col rounded-2xl border border-border bg-card p-3.5 backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-border">
        <div>
          <h2 className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
            Lesson Outline
          </h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {roots.length} {roots.length === 1 ? "section" : "sections"}
            {totalMinutes > 0 ? ` · ${totalMinutes} min` : ""}
          </p>
        </div>
        {editable && (
          <button
            type="button"
            onClick={onAddRootSection}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-primary/35 bg-primary/14 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/24"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Section
          </button>
        )}
      </div>

      <div className="mt-2.5 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        {roots.map((root, rootIdx) => {
          const subs = childrenOf(root.id);
          const rootActive = activeSectionId === root.id;
          return (
            <div key={root.id} className="space-y-1">
              <div
                className={`group rounded-xl border transition-colors ${
                  rootActive
                    ? "border-primary/45 bg-primary/14"
                    : "border-transparent bg-background hover:border-foreground/25"
                }`}
              >
                <div className="flex items-start gap-1.5 p-2">
                  <button
                    type="button"
                    onClick={() => onSelectSection(root.id)}
                    className="min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-primary">
                        {rootIdx + 1}.
                      </span>
                      <span className="truncate text-xs font-medium text-foreground">
                        {root.title}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                      {root.stage_tag && (
                        <span className="rounded-full border border-border bg-card px-1.5 py-0.5 text-ochre">
                          {stageTagLabel(root.stage_tag)}
                        </span>
                      )}
                      {typeof root.estimated_minutes === "number" && root.estimated_minutes > 0 && (
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                          {root.estimated_minutes}m
                        </span>
                      )}
                      <span>{blockCountFor(root.id)} blk</span>
                    </div>
                  </button>

                  {editable && (
                    <div className="flex shrink-0 items-center gap-0.5 opacity-80 group-hover:opacity-100">
                      <button
                        type="button"
                        title="Add subsection"
                        onClick={() => onAddSubsection(root.id)}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-primary hover:bg-secondary"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Move up"
                        disabled={rootIdx === 0}
                        onClick={() => onMoveSection(root.id, "up")}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        title="Move down"
                        disabled={rootIdx === roots.length - 1}
                        onClick={() => onMoveSection(root.id, "down")}
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                      {roots.length > 1 && (
                        <button
                          type="button"
                          title="Delete section"
                          onClick={() => onDeleteSection(root.id)}
                          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-destructive hover:bg-destructive/18"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {subs.length > 0 && (
                <div className="ml-3 space-y-1 border-l border-border pl-2">
                  {subs.map((sub, subIdx) => {
                    const subActive = activeSectionId === sub.id;
                    return (
                      <div
                        key={sub.id}
                        className={`group flex items-start gap-1.5 rounded-lg border p-1.5 transition-colors ${
                          subActive
                            ? "border-primary/40 bg-primary/12"
                            : "border-transparent bg-background hover:border-foreground/25"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectSection(sub.id)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-1">
                            <CornerDownRight
                              className="h-3 w-3 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <span className="truncate text-[11px] font-medium text-foreground/90">
                              {sub.title}
                            </span>
                          </div>
                          <div className="mt-0.5 ml-4 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                            {typeof sub.estimated_minutes === "number" &&
                              sub.estimated_minutes > 0 && <span>{sub.estimated_minutes}m</span>}
                            <span>{blockCountFor(sub.id)} blk</span>
                          </div>
                        </button>

                        {editable && (
                          <div className="flex shrink-0 items-center gap-0.5 opacity-80 group-hover:opacity-100">
                            <button
                              type="button"
                              title="Move subsection up"
                              disabled={subIdx === 0}
                              onClick={() => onMoveSection(sub.id, "up")}
                              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-secondary disabled:opacity-30"
                            >
                              <ArrowUp className="h-2.5 w-2.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              title="Move subsection down"
                              disabled={subIdx === subs.length - 1}
                              onClick={() => onMoveSection(sub.id, "down")}
                              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-secondary disabled:opacity-30"
                            >
                              <ArrowDown className="h-2.5 w-2.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              title="Delete subsection"
                              onClick={() => onDeleteSection(sub.id)}
                              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-destructive hover:bg-destructive/18"
                            >
                              <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
