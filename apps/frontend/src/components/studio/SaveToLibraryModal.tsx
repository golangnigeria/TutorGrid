import { type FormEvent, useEffect, useState } from "react";
import { BookmarkPlus, Globe, Lock, X } from "lucide-react";
import { toast } from "sonner";
import { AuthApiError } from "@/lib/auth";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import {
  createReusableItem,
  type LessonSnapshot,
  type ReusableBlockPayload,
  type ReusableItemType,
  type ReusableScope,
  type ReusableSectionPayload,
} from "@/lib/lessons";

export interface SaveToLibraryTarget {
  itemType: ReusableItemType;
  defaultTitle: string;
  defaultDescription: string;
  defaultSubject: string;
  defaultGradeBand: string;
  payload: LessonSnapshot | ReusableSectionPayload | ReusableBlockPayload;
}

interface SaveToLibraryModalProps {
  target: SaveToLibraryTarget | null;
  onClose: () => void;
  onSaved?: () => void;
}

function targetHeading(itemType: ReusableItemType): string {
  switch (itemType) {
    case "lesson_template":
      return "Save Lesson as Reusable Template";
    case "section":
      return "Save Section to Reusable Library";
    case "block":
      return "Save Content Block to Reusable Library";
  }
}

export function SaveToLibraryModal({ target, onClose, onSaved }: SaveToLibraryModalProps) {
  const [scope, setScope] = useState<ReusableScope>("personal");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState("");
  const [gradeBand, setGradeBand] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    setScope("personal");
    setTitle(target.defaultTitle);
    setDescription(target.defaultDescription);
    setSubject(target.defaultSubject);
    setGradeBand(target.defaultGradeBand);
    setTags([]);
    setTagDraft("");
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [target, saving, onClose]);

  if (!target) return null;

  const commitTags = (raw: string) => {
    const pieces = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (pieces.length === 0) return;
    setTags((prev) => {
      const next = [...prev];
      for (const p of pieces) {
        if (next.length >= 15) break;
        if (!next.some((x) => x.toLowerCase() === p.toLowerCase())) {
          next.push(p);
        }
      }
      return next;
    });
    setTagDraft("");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Please enter a title for this library item.");
      return;
    }

    const finalTags = [...tags];
    if (tagDraft.trim()) {
      for (const p of tagDraft
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)) {
        if (finalTags.length < 15 && !finalTags.some((x) => x.toLowerCase() === p.toLowerCase())) {
          finalTags.push(p);
        }
      }
    }

    setSaving(true);
    try {
      await createReusableItem({
        item_type: target.itemType,
        scope,
        title: title.trim(),
        description: description.trim(),
        subject: subject.trim(),
        grade_band: gradeBand.trim(),
        tags: finalTags,
        payload: target.payload,
      });
      toast.success(
        scope === "workspace"
          ? `Saved "${title.trim()}" to Workspace Library`
          : `Saved "${title.trim()}" to Personal Library`,
      );
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to save to library.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <OverlayPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-to-library-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#101411]/78 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-lg rounded-2xl border border-[#F3F0E8]/16 bg-[#181F1A] p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookmarkPlus className="h-5 w-5 text-[#8FAF94]" aria-hidden="true" />
            <h2
              id="save-to-library-title"
              className="font-display text-lg font-semibold text-[#F3F0E8]"
            >
              {targetHeading(target.itemType)}
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            aria-label="Close save to library dialog"
            onClick={onClose}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#F3F0E8]/14 text-[#A6B0A8] hover:bg-[#222B24] hover:text-[#F3F0E8]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-1.5 text-xs text-[#A6B0A8]">
          Saved copies are independent snapshots — editing this lesson later will not alter the
          library item.
        </p>

        <div className="mt-4 space-y-3.5">
          {/* Scope Selector */}
          <div>
            <span className="block text-xs font-medium text-[#E3E1D8]">Visibility Scope</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScope("personal")}
                className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  scope === "personal"
                    ? "border-[#D6C29F]/60 bg-[#D6C29F]/14 text-[#F3F0E8]"
                    : "border-[#F3F0E8]/12 bg-[#101411]/70 text-[#A6B0A8] hover:border-[#F3F0E8]/24"
                }`}
              >
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D6C29F]" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold">Personal</p>
                  <p className="text-[10px] text-[#A6B0A8]">Private to your account</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setScope("workspace")}
                className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  scope === "workspace"
                    ? "border-[#8FAF94]/60 bg-[#8FAF94]/16 text-[#F3F0E8]"
                    : "border-[#F3F0E8]/12 bg-[#101411]/70 text-[#A6B0A8] hover:border-[#F3F0E8]/24"
                }`}
              >
                <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8FAF94]" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold">Workspace Shared</p>
                  <p className="text-[10px] text-[#A6B0A8]">All teachers in workspace</p>
                </div>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#E3E1D8]">Library Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Warm-Up Phonics Drill"
              className="mt-1 w-full rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/85 px-3 py-2 text-sm text-[#F3F0E8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#E3E1D8]">
              Description (optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="When and how should teachers reuse this?"
              className="mt-1 w-full rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/85 px-3 py-2 text-xs text-[#F3F0E8] placeholder:text-[#6E7A70] focus-visible:border-[#8FAF94] focus-visible:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#E3E1D8]">Subject</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Mathematics"
                className="mt-1 w-full rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/85 px-3 py-1.5 text-xs text-[#F3F0E8] focus-visible:border-[#8FAF94] focus-visible:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#E3E1D8]">Grade / Level</label>
              <input
                type="text"
                value={gradeBand}
                onChange={(e) => setGradeBand(e.target.value)}
                placeholder="Grades 3-5"
                className="mt-1 w-full rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/85 px-3 py-1.5 text-xs text-[#F3F0E8] focus-visible:border-[#8FAF94] focus-visible:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#E3E1D8]">
              Tags (press Enter or comma)
            </label>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 rounded-xl border border-[#F3F0E8]/16 bg-[#101411]/85 px-2.5 py-1.5">
              {tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-2 py-0.5 text-[11px] text-[#8FAF94]"
                >
                  #{t}
                  <button
                    type="button"
                    aria-label={`Remove tag ${t}`}
                    onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
                    className="cursor-pointer text-[#8FAF94] hover:text-[#F3F0E8]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
              <input
                type="text"
                value={tagDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.includes(",")) {
                    commitTags(val);
                  } else {
                    setTagDraft(val);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitTags(tagDraft);
                  }
                }}
                onBlur={() => commitTags(tagDraft)}
                placeholder={tags.length === 0 ? "e.g., warmup, rubric, lab" : "Add tag..."}
                className="min-w-[110px] flex-1 bg-transparent py-0.5 text-xs text-[#F3F0E8] placeholder:text-[#6E7A70] focus-visible:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-9 cursor-pointer rounded-xl border border-[#F3F0E8]/14 px-4 py-1.5 text-xs font-medium text-[#A6B0A8] hover:text-[#F3F0E8]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-9 cursor-pointer rounded-xl bg-[#8FAF94] px-4 py-1.5 text-xs font-semibold text-[#101411] hover:bg-[#A3C2A8] disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save Copy to Library"}
          </button>
        </div>
      </form>
      </div>
    </OverlayPortal>
  );
}
