import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  CheckCircle2,
  Clock,
  Download,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Layers,
  LayoutTemplate,
  Loader2,
  Plus,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import {
  AuthApiError,
  acceptMyInvitation,
  fetchCurrentMembers,
  fetchMyPendingInvitations,
  type MeResponse,
  type Role,
  type UserPendingInvitation,
} from "@/lib/auth";
import {
  DENSITY_MODE_OPTIONS,
  createLesson,
  createLessonFromTemplate,
  densityModeLabel,
  listCuratedTemplates,
  listLessons,
  listReusableItems,
  type CuratedStarterTemplate,
  type DensityMode,
  type LessonListItem,
} from "@/lib/lessons";
import {
  getResourceDownloadURL,
  listResources,
  type ResourceItem,
} from "@/lib/resources";
import { TemplateGalleryModal } from "@/components/studio/TemplateGalleryModal";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

interface WorkspaceViewProps {
  me: MeResponse;
  onRefreshMe: () => Promise<void>;
}

function roleBadgeClass(role: Role): string {
  switch (role) {
    case "org_admin":
    case "platform_admin":
      return "border-ochre/40 bg-ochre/12 text-ochre";
    case "teacher":
      return "border-primary/40 bg-primary/12 text-primary";
    default:
      return "border-border bg-secondary text-foreground/90";
  }
}

function formatCompactDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const diffMs = Date.now() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins >= 0 && diffMins < 1) return "Just now";
  if (diffMins >= 1 && diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours >= 1 && diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays > 1 && diffDays < 7) return `${diffDays}d ago`;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "2-digit" }),
  });
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function firstNameOf(displayName: string): string {
  const trimmed = displayName.trim();
  if (!trimmed) return "there";
  return trimmed.split(/\s+/)[0] ?? trimmed;
}

function ResourceFileIcon({ mime }: { mime: string }) {
  if (mime.startsWith("image/")) {
    return <FileImage className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
  }
  if (mime.includes("presentation") || mime.includes("powerpoint")) {
    return <FileSpreadsheet className="h-3.5 w-3.5 text-ochre" aria-hidden="true" />;
  }
  return <FileText className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
}

export function WorkspaceView({ me, onRefreshMe }: WorkspaceViewProps) {
  const navigate = useNavigate();
  const activeMembership =
    me.memberships.find((m) => m.tenant_id === me.active_tenant_id) ?? null;

  const isLearner = activeMembership?.role === "learner";
  const canAuthor = Boolean(activeMembership && !isLearner);

  const [myPendingInvites, setMyPendingInvites] = useState<UserPendingInvitation[]>([]);
  const [acceptingMyInviteId, setAcceptingMyInviteId] = useState<string | null>(null);

  // Live workspace data
  const [lessons, setLessons] = useState<LessonListItem[]>([]);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [reusableCount, setReusableCount] = useState<number>(0);
  const [memberCount, setMemberCount] = useState<number>(0);
  const [curatedTemplates, setCuratedTemplates] = useState<CuratedStarterTemplate[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [launchingSlug, setLaunchingSlug] = useState<string | null>(null);
  const [downloadingResourceId, setDownloadingResourceId] = useState<string | null>(null);

  const [templateGalleryOpen, setTemplateGalleryOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [gradeBand, setGradeBand] = useState("");
  const [densityMode, setDensityMode] = useState<DensityMode>("middle");

  const loadDashboard = useCallback(async () => {
    if (!canAuthor) {
      setLessons([]);
      setResources([]);
      setReusableCount(0);
      setMemberCount(0);
      setCuratedTemplates([]);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [lessonsRes, resourcesRes, reusableRes, membersRes, curatedRes] =
        await Promise.allSettled([
          listLessons({ limit: 50 }),
          listResources({ limit: 20 }),
          listReusableItems({ limit: 50 }),
          fetchCurrentMembers(),
          listCuratedTemplates(),
        ]);

      if (lessonsRes.status === "fulfilled") {
        setLessons(lessonsRes.value.lessons);
      } else {
        setLoadError(
          lessonsRes.reason instanceof AuthApiError
            ? lessonsRes.reason.message
            : "Unable to load workspace lessons.",
        );
      }
      if (resourcesRes.status === "fulfilled") {
        setResources(resourcesRes.value.resources);
      }
      if (reusableRes.status === "fulfilled") {
        setReusableCount(reusableRes.value.items.length);
      }
      if (membersRes.status === "fulfilled") {
        setMemberCount(membersRes.value.members.length);
      }
      if (curatedRes.status === "fulfilled") {
        setCuratedTemplates(curatedRes.value.templates);
      }
    } finally {
      setLoading(false);
    }
  }, [canAuthor]);

  useEffect(() => {
    void loadDashboard();
    void (async () => {
      try {
        const res = await fetchMyPendingInvitations();
        setMyPendingInvites(res.invitations);
      } catch {
        // Non-fatal
      }
    })();
  }, [loadDashboard, me.active_tenant_id]);

  const handleAcceptMyInvite = async (inv: UserPendingInvitation) => {
    setAcceptingMyInviteId(inv.id);
    try {
      const res = await acceptMyInvitation(inv.id);
      toast.success(`Joined ${res.membership.tenant_name}`, {
        description: `Switched active space as ${res.membership.role}.`,
      });
      setMyPendingInvites((prev) => prev.filter((item) => item.id !== inv.id));
      await onRefreshMe();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to accept invitation.");
    } finally {
      setAcceptingMyInviteId(null);
    }
  };

  const handleQuickLaunchTemplate = async (tpl: CuratedStarterTemplate) => {
    if (launchingSlug) return;
    setLaunchingSlug(tpl.slug);
    try {
      const created = await createLessonFromTemplate({ curated_slug: tpl.slug });
      toast.success(`Started "${created.lesson.title}"`);
      navigate(`/lessons/${created.lesson.id}`);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to start from blueprint.");
      setLaunchingSlug(null);
    }
  };

  const handleDownloadResource = async (resItem: ResourceItem) => {
    setDownloadingResourceId(resItem.id);
    try {
      const res = await getResourceDownloadURL(resItem.id);
      const link = document.createElement("a");
      link.href = res.download_url;
      link.download = res.filename;
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to prepare download link.");
    } finally {
      setDownloadingResourceId(null);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Please enter a lesson title.");
      return;
    }
    setCreating(true);
    try {
      const created = await createLesson({
        title: title.trim(),
        subject: subject.trim(),
        grade_band: gradeBand.trim(),
        density_mode: densityMode,
      });
      toast.success(`Created "${created.lesson.title}"`);
      setCreateOpen(false);
      setTitle("");
      setSubject("");
      setGradeBand("");
      navigate(`/lessons/${created.lesson.id}`);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to create lesson.");
    } finally {
      setCreating(false);
    }
  };

  // Derived real workspace metrics
  const publishedCount = lessons.filter((l) => l.lesson.latest_published_version_number > 0).length;
  const draftOnlyCount = lessons.length - publishedCount;
  const totalResourceBytes = resources.reduce((sum, r) => sum + (r.size_bytes || 0), 0);

  const spotlightLesson =
    lessons.find((l) => l.can_edit) ?? lessons[0] ?? null;
  const recentList = spotlightLesson
    ? lessons.filter((l) => l.lesson.id !== spotlightLesson.lesson.id).slice(0, 5)
    : [];
  const featuredBlueprints = curatedTemplates
    .filter((t) => t.slug !== "blank-studio")
    .slice(0, 4);
  const recentFiles = resources.slice(0, 4);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 30 }}
      className="space-y-4"
    >
      {/* Pending Invitations Banner */}
      {myPendingInvites.length > 0 && (
        <section className="rounded-2xl border border-ochre/35 bg-card p-4 backdrop-blur-md">
          <p className="text-[11px] font-semibold tracking-wider text-ochre uppercase">
            Pending Invitations for You
          </p>
          <ul className="mt-2.5 space-y-2">
            {myPendingInvites.map((inv) => (
              <li
                key={inv.id}
                className="flex flex-col gap-2.5 rounded-xl border border-border bg-background px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-display text-sm font-semibold text-foreground">
                    {inv.tenant_name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Invited as <span className="text-primary">{inv.role}</span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={acceptingMyInviteId !== null}
                  onClick={() => void handleAcceptMyInvite(inv)}
                  className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {acceptingMyInviteId === inv.id ? "Joining..." : "Accept & Join"}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Slim Welcome & Primary Actions Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              Welcome back, {firstNameOf(me.user.display_name)}
            </h1>
            {activeMembership && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${roleBadgeClass(activeMembership.role)}`}
              >
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {activeMembership.role}
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {activeMembership
              ? activeMembership.tenant_name
              : "Select a Teaching Space in the top-left switcher to get started."}
          </p>
        </div>

        {canAuthor && (
          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              whileTap={{ scale: 0.985 }}
              type="button"
              onClick={() => setTemplateGalleryOpen(true)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-medium text-foreground backdrop-blur-md transition-colors hover:border-primary/50 hover:text-primary"
            >
              <LayoutTemplate className="h-3.5 w-3.5 text-ochre" aria-hidden="true" />
              <span>From Template</span>
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.985 }}
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Lesson</span>
            </motion.button>
          </div>
        )}
      </div>

      {canAuthor ? (
        <>
          {/* Row 1: 4 Live Workspace Pulse Tiles */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Link
              to="/lessons"
              className="group rounded-2xl border border-border bg-card p-3.5 backdrop-blur-md transition-colors hover:border-primary/45"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-muted-foreground">Lessons</span>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-primary/25 bg-primary/12 text-primary">
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-foreground">
                {loading ? "-" : lessons.length}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {publishedCount} published · {draftOnlyCount} drafts
              </p>
            </Link>

            <Link
              to="/resources"
              className="group rounded-2xl border border-border bg-card p-3.5 backdrop-blur-md transition-colors hover:border-ochre/45"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-muted-foreground">Resources</span>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-ochre/25 bg-ochre/10 text-ochre">
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-foreground">
                {loading ? "-" : resources.length}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {resources.length > 0 ? `${formatBytes(totalResourceBytes)} stored` : "Upload PDFs & slides"}
              </p>
            </Link>

            <button
              type="button"
              onClick={() => setTemplateGalleryOpen(true)}
              className="group cursor-pointer rounded-2xl border border-border bg-card p-3.5 text-left backdrop-blur-md transition-colors hover:border-primary/45"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-muted-foreground">Saved Library</span>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-primary/25 bg-primary/12 text-primary">
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-foreground">
                {loading ? "-" : reusableCount}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                Templates, sections &amp; blocks
              </p>
            </button>

            <Link
              to="/settings?tab=members"
              className="group rounded-2xl border border-border bg-card p-3.5 backdrop-blur-md transition-colors hover:border-ochre/45"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-muted-foreground">Team</span>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-ochre/25 bg-ochre/10 text-ochre">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-foreground">
                {loading ? "-" : memberCount}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {memberCount === 1 ? "1 workspace member" : `${memberCount} workspace members`}
              </p>
            </Link>
          </div>

          {loadError && (
            <p
              role="alert"
              className="rounded-xl border border-destructive/40 bg-card px-4 py-3 text-xs text-destructive"
            >
              {loadError}
            </p>
          )}

          {/* Row 2: Asymmetric 2-Column Bento Workspace */}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            {/* Left Column: Continue Authoring Spotlight + Recent Lessons */}
            <div className="space-y-4">
              {/* Continue Authoring Spotlight */}
              {spotlightLesson ? (
                <section className="rounded-2xl border border-primary/28 bg-card p-5 backdrop-blur-md">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold tracking-wider text-primary uppercase">
                      Continue Authoring
                    </span>
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      {spotlightLesson.lesson.latest_published_version_number > 0 ? (
                        <span className="rounded-full border border-primary/35 bg-primary/12 px-2 py-0.5 text-[10px] font-semibold text-primary">
                          Published · v{spotlightLesson.lesson.latest_published_version_number}
                        </span>
                      ) : (
                        <span className="rounded-full border border-ochre/28 bg-ochre/10 px-2 py-0.5 text-[10px] font-medium text-ochre">
                          Draft
                        </span>
                      )}
                      <span className="text-muted-foreground">
                        {formatCompactDate(spotlightLesson.lesson.updated_at)}
                      </span>
                    </div>
                  </div>

                  <h2 className="mt-2.5 font-display text-lg font-semibold text-foreground sm:text-xl">
                    {spotlightLesson.lesson.title}
                  </h2>

                  {spotlightLesson.lesson.description && (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {spotlightLesson.lesson.description}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    {spotlightLesson.lesson.subject && (
                      <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary">
                        {spotlightLesson.lesson.subject}
                      </span>
                    )}
                    {spotlightLesson.lesson.grade_band && (
                      <span className="rounded-full border border-border bg-background px-2 py-0.5 text-foreground/90">
                        {spotlightLesson.lesson.grade_band}
                      </span>
                    )}
                    <span className="rounded-full border border-border bg-background px-2 py-0.5 text-muted-foreground">
                      {densityModeLabel(spotlightLesson.lesson.density_mode)}
                    </span>
                    {typeof spotlightLesson.lesson.estimated_duration_minutes === "number" &&
                      spotlightLesson.lesson.estimated_duration_minutes > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {spotlightLesson.lesson.estimated_duration_minutes}m
                        </span>
                      )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
                    <Link
                      to={`/lessons/${spotlightLesson.lesson.id}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                    >
                      <span>{spotlightLesson.can_edit ? "Resume in Studio" : "Open Lesson"}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/lessons"
                      className="inline-flex h-8 items-center gap-1 rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
                    >
                      <span>All Lessons</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </div>
                </section>
              ) : !loading ? (
                <section className="rounded-2xl border border-primary/28 bg-card p-6 backdrop-blur-md">
                  <span className="text-[10px] font-semibold tracking-wider text-primary uppercase">
                    Get Started
                  </span>
                  <h2 className="mt-2 font-display text-xl font-semibold text-foreground">
                    Build your first structured lesson
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    Combine 2-level outlines, rich text, KaTeX equations, code snippets, worked
                    examples, teacher notes, and reference files inside Lesson Studio.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      New Lesson
                    </button>
                    <button
                      type="button"
                      onClick={() => setTemplateGalleryOpen(true)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-medium text-foreground hover:border-primary/45"
                    >
                      <LayoutTemplate className="h-3.5 w-3.5 text-ochre" aria-hidden="true" />
                      Browse Blueprints
                    </button>
                  </div>
                </section>
              ) : (
                <section className="rounded-2xl border border-border bg-card p-6 text-xs text-muted-foreground backdrop-blur-md">
                  Loading your active lesson...
                </section>
              )}

              {/* Recent Lessons List */}
              <section className="overflow-hidden rounded-2xl border border-border bg-card backdrop-blur-md">
                <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/75 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <h2 className="text-[11px] font-semibold tracking-wider text-foreground/90 uppercase">
                      Recent Lessons
                    </h2>
                  </div>
                  <Link
                    to="/lessons"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:text-primary"
                  >
                    <span>View all</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>

                {recentList.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                    {spotlightLesson
                      ? "Your additional workspace lessons will appear here as you create them."
                      : "No recent lessons yet."}
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {recentList.map((item) => {
                      const l = item.lesson;
                      const isPublished = l.latest_published_version_number > 0;
                      return (
                        <li
                          key={l.id}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-secondary"
                        >
                          <div className="min-w-0 flex-1">
                            <Link
                              to={`/lessons/${l.id}`}
                              className="block truncate text-xs font-medium text-foreground hover:text-primary"
                            >
                              {l.title}
                            </Link>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                              {l.subject && <span className="text-primary">{l.subject}</span>}
                              {l.subject && l.grade_band && <span>·</span>}
                              {l.grade_band && <span>{l.grade_band}</span>}
                              {(l.subject || l.grade_band) && <span>·</span>}
                              <span>{formatCompactDate(l.updated_at)}</span>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {isPublished ? (
                              <span className="hidden rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary sm:inline-flex">
                                v{l.latest_published_version_number}
                              </span>
                            ) : (
                              <span className="hidden rounded-full border border-ochre/25 bg-ochre/10 px-2 py-0.5 text-[10px] text-ochre sm:inline-flex">
                                Draft
                              </span>
                            )}
                            <Link
                              to={`/lessons/${l.id}`}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-primary/35 bg-primary/12 px-2.5 text-[11px] font-medium text-primary hover:bg-primary/22"
                            >
                              {item.can_edit ? "Open" : "View"}
                            </Link>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>

            {/* Right Column: 1-Click Starter Blueprints + Recent Resource Files */}
            <div className="space-y-4">
              {/* Quick-Start Starter Blueprints */}
              <section className="overflow-hidden rounded-2xl border border-border bg-card backdrop-blur-md">
                <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/75 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <LayoutTemplate className="h-3.5 w-3.5 text-ochre" aria-hidden="true" />
                    <h2 className="text-[11px] font-semibold tracking-wider text-foreground/90 uppercase">
                      Quick-Start Blueprints
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTemplateGalleryOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-ochre hover:underline"
                  >
                    <span>Gallery</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>

                <div className="divide-y divide-border">
                  {featuredBlueprints.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                      {loading ? "Loading blueprints..." : "Open Gallery to browse templates."}
                    </p>
                  ) : (
                    featuredBlueprints.map((tpl) => {
                      const isLaunching = launchingSlug === tpl.slug;
                      return (
                        <button
                          key={tpl.slug}
                          type="button"
                          disabled={launchingSlug !== null}
                          onClick={() => void handleQuickLaunchTemplate(tpl)}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-secondary disabled:opacity-60"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-foreground">
                              {tpl.title}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                              <span className="text-primary">{tpl.subject}</span>
                              <span>·</span>
                              <span>{tpl.grade_band}</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Layers className="h-2.5 w-2.5" aria-hidden="true" />
                                {tpl.section_count}
                              </span>
                            </div>
                          </div>
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-primary">
                            {isLaunching ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </section>

              {/* Recent Resource Library Files */}
              <section className="overflow-hidden rounded-2xl border border-border bg-card backdrop-blur-md">
                <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/75 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <h2 className="text-[11px] font-semibold tracking-wider text-foreground/90 uppercase">
                      Recent Reference Files
                    </h2>
                  </div>
                  <Link
                    to="/resources"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:text-primary"
                  >
                    <span>Manage</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>

                {recentFiles.length === 0 ? (
                  <div className="px-4 py-6 text-center">
                    <p className="text-xs text-muted-foreground">No reference files uploaded yet.</p>
                    <Link
                      to="/resources"
                      className="mt-2.5 inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 text-[11px] font-medium text-foreground/90 hover:border-primary/45"
                    >
                      Upload PDF, Slides or Image
                    </Link>
                  </div>
                ) : (
                  <ul className="divide-y divide-border">
                    {recentFiles.map((file) => (
                      <li
                        key={file.id}
                        className="flex items-center justify-between gap-2.5 px-4 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
                            <ResourceFileIcon mime={file.content_type} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-foreground">
                              {file.filename}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {formatBytes(file.size_bytes)} ·{" "}
                              {file.malware_scan_status === "clean" ? "Scanned" : "Unscanned"}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          title="Download reference attachment"
                          aria-label={`Download ${file.filename}`}
                          disabled={downloadingResourceId === file.id}
                          onClick={() => void handleDownloadResource(file)}
                          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:border-primary/45 hover:text-primary disabled:opacity-50"
                        >
                          {downloadingResourceId === file.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </>
      ) : (
        <section className="rounded-2xl border border-border bg-card p-6 backdrop-blur-md">
          <h2 className="font-display text-lg font-semibold text-foreground">
            {activeMembership ? activeMembership.tenant_name : "No Active Teaching Space"}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {activeMembership
              ? "You are signed in as a learner in this teaching space. Published lessons and interactive activities will appear here once Live Classroom sessions are launched by your teacher."
              : "Use the Teaching Spaces switcher at the top left or visit Settings to select or create a workspace."}
          </p>
          <div className="mt-4">
            <Link
              to="/settings"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-medium text-foreground hover:border-primary/45"
            >
              <Settings className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Workspace &amp; Account Settings
            </Link>
          </div>
        </section>
      )}

      {/* Quick Create Lesson Modal */}
      {createOpen && (
        <OverlayPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dashboard-create-lesson-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-background p-4 backdrop-blur-sm"
          >
            <form
              onSubmit={(e) => void handleCreateSubmit(e)}
              className="w-full max-w-md rounded-2xl border border-border bg-card p-6"
            >
              <div className="flex items-center justify-between">
                <h2
                  id="dashboard-create-lesson-title"
                  className="font-display text-lg font-semibold text-foreground"
                >
                  Create New Lesson
                </h2>
                <button
                  type="button"
                  aria-label="Close create lesson modal"
                  onClick={() => setCreateOpen(false)}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-foreground/90">
                    Lesson Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Equivalent Fractions & Visual Models"
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-foreground/90">Subject</label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Mathematics"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-foreground/90">
                      Grade / Level
                    </label>
                    <input
                      type="text"
                      value={gradeBand}
                      onChange={(e) => setGradeBand(e.target.value)}
                      placeholder="Grades 3-5"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground/90">
                    Age-Appropriate Density Mode
                  </label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {DENSITY_MODE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDensityMode(opt.value)}
                        className={`cursor-pointer rounded-xl border p-2 text-left transition-colors ${
                          densityMode === opt.value
                            ? "border-primary/60 bg-primary/16 text-foreground"
                            : "border-border bg-background text-muted-foreground hover:border-foreground/25"
                        }`}
                      >
                        <p className="text-xs font-semibold">{opt.label}</p>
                        <p className="text-[10px] text-muted-foreground">{opt.subtitle}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="min-h-9 cursor-pointer rounded-xl border border-border px-4 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="min-h-9 cursor-pointer rounded-xl bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                >
                  {creating ? "Creating..." : "Create & Open Studio"}
                </button>
              </div>
            </form>
          </div>
        </OverlayPortal>
      )}

      <TemplateGalleryModal
        open={templateGalleryOpen}
        onClose={() => setTemplateGalleryOpen(false)}
        onLessonCreated={(created) => navigate(`/lessons/${created.lesson.id}`)}
      />
    </motion.div>
  );
}
