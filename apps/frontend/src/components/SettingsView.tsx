import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  LogOut,
  Mail,
  Plus,
  ShieldCheck,
  Trash2,
  User,
  UserPlus,
  Users,
} from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import {
  AuthApiError,
  acceptMyInvitation,
  createInvitation,
  createTenant,
  fetchCurrentInvitations,
  fetchCurrentMembers,
  fetchMyPendingInvitations,
  revokeInvitation,
  setActiveTenant,
  updateCurrentTenantName,
  updateMyDisplayName,
  type MeResponse,
  type PendingInvitation,
  type Role,
  type TenantMember,
  type UserPendingInvitation,
} from "@/lib/auth";
import { WorkspaceBillingCard } from "@/components/WorkspaceBillingCard";

interface SettingsViewProps {
  me: MeResponse;
  onRefreshMe: () => Promise<void>;
}

type SettingsTab = "workspace" | "members" | "account";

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

function emailStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "sent":
      return {
        label: "Email sent",
        className: "border-primary/35 bg-primary/12 text-primary",
      };
    case "enqueued":
      return {
        label: "Sending",
        className: "border-ochre/35 bg-ochre/10 text-ochre",
      };
    case "failed":
      return {
        label: "Delivery failed",
        className: "border-destructive/40 bg-destructive/12 text-destructive",
      };
    default:
      return {
        label: "Queued",
        className: "border-border bg-secondary text-muted-foreground",
      };
  }
}

function formatExpiry(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function slugifyName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function SettingsView({ me, onRefreshMe }: SettingsViewProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeMembership =
    me.memberships.find((m) => m.tenant_id === me.active_tenant_id) ?? null;

  const isLearner = activeMembership?.role === "learner";
  const canReadMembers = Boolean(activeMembership && !isLearner);
  const isAdmin =
    activeMembership !== null &&
    (activeMembership.role === "org_admin" ||
      activeMembership.role === "platform_admin");

  const initialTabParam = searchParams.get("tab");
  const resolvedTab: SettingsTab =
    initialTabParam === "members" && canReadMembers
      ? "members"
      : initialTabParam === "account"
        ? "account"
        : "workspace";

  const [tab, setTab] = useState<SettingsTab>(resolvedTab);

  useEffect(() => {
    if (tab === "members" && !canReadMembers) {
      setTab("workspace");
    }
  }, [tab, canReadMembers]);

  const handleTabChange = (next: SettingsTab) => {
    setTab(next);
    setSearchParams({ tab: next }, { replace: true });
  };

  // Workspace rename state
  const [workspaceName, setWorkspaceName] = useState(activeMembership?.tenant_name ?? "");
  const [renamingSpace, setRenamingSpace] = useState(false);

  // Workspace switch & create state
  const [switchingTenantId, setSwitchingTenantId] = useState<string | null>(null);
  const [newSpaceOpen, setNewSpaceOpen] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState("");
  const [newSpaceSlug, setNewSpaceSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [creatingSpace, setCreatingSpace] = useState(false);

  // Members & invitations state
  const [members, setMembers] = useState<TenantMember[]>([]);
  const [membersState, setMembersState] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [membersError, setMembersError] = useState<string | null>(null);

  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);
  const [invitationsLoading, setInvitationsLoading] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("teacher");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Account state
  const [displayName, setDisplayName] = useState(me.user.display_name);
  const [savingProfile, setSavingProfile] = useState(false);
  const [myPendingInvites, setMyPendingInvites] = useState<UserPendingInvitation[]>([]);
  const [acceptingMyInviteId, setAcceptingMyInviteId] = useState<string | null>(null);

  useEffect(() => {
    setWorkspaceName(activeMembership?.tenant_name ?? "");
  }, [activeMembership?.tenant_id, activeMembership?.tenant_name]);

  useEffect(() => {
    setDisplayName(me.user.display_name);
  }, [me.user.display_name]);

  const loadMembers = useCallback(async () => {
    if (!canReadMembers) {
      setMembers([]);
      setMembersState("idle");
      return;
    }
    setMembersState("loading");
    setMembersError(null);
    try {
      const res = await fetchCurrentMembers();
      setMembers(res.members);
      setMembersState("loaded");
    } catch (err) {
      setMembersState("error");
      setMembersError(
        err instanceof AuthApiError ? err.message : "Unable to load workspace members.",
      );
    }
  }, [canReadMembers]);

  const loadInvitations = useCallback(async () => {
    if (!isAdmin) {
      setInvitations([]);
      return;
    }
    setInvitationsLoading(true);
    try {
      const res = await fetchCurrentInvitations();
      setInvitations(res.invitations);
    } catch {
      // Non-fatal
    } finally {
      setInvitationsLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadMembers();
    void loadInvitations();
    void (async () => {
      try {
        const res = await fetchMyPendingInvitations();
        setMyPendingInvites(res.invitations);
      } catch {
        // Non-fatal
      }
    })();
  }, [loadMembers, loadInvitations, me.active_tenant_id]);

  const handleRenameWorkspace = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !activeMembership) return;
    const trimmed = workspaceName.trim();
    if (trimmed.length < 2) {
      toast.error("Workspace name must be at least 2 characters.");
      return;
    }
    setRenamingSpace(true);
    try {
      const res = await updateCurrentTenantName(trimmed);
      toast.success(`Renamed teaching space to "${res.membership.tenant_name}"`);
      await onRefreshMe();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to rename teaching space.");
    } finally {
      setRenamingSpace(false);
    }
  };

  const handleSwitchTenant = async (tenantId: string) => {
    if (tenantId === me.active_tenant_id || switchingTenantId !== null) return;
    setSwitchingTenantId(tenantId);
    try {
      await setActiveTenant(tenantId);
      await onRefreshMe();
      toast.success("Switched active teaching space");
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to switch teaching space.");
    } finally {
      setSwitchingTenantId(null);
    }
  };

  const handleCreateSpace = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingSpace(true);
    try {
      const res = await createTenant(newSpaceName.trim(), newSpaceSlug.trim());
      toast.success(`Created "${res.membership.tenant_name}"`);
      setNewSpaceName("");
      setNewSpaceSlug("");
      setSlugTouched(false);
      setNewSpaceOpen(false);
      await onRefreshMe();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to create teaching space.");
    } finally {
      setCreatingSpace(false);
    }
  };

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    setInviteBusy(true);
    setInviteError(null);
    try {
      const res = await createInvitation(inviteEmail, inviteRole);
      setInviteEmail("");
      toast.success(`Invitation sent to ${res.invitation.email}`, {
        description: `Invited as ${res.invitation.role}.`,
      });
      await loadInvitations();
    } catch (err) {
      const msg = err instanceof AuthApiError ? err.message : "Unable to send invitation.";
      setInviteError(msg);
      toast.error(msg);
    } finally {
      setInviteBusy(false);
    }
  };

  const handleRevoke = async (inv: PendingInvitation) => {
    setRevokingId(inv.id);
    try {
      await revokeInvitation(inv.id);
      setInvitations((prev) => prev.filter((item) => item.id !== inv.id));
      toast.success(`Invitation to ${inv.email} revoked`);
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to revoke invitation.");
    } finally {
      setRevokingId(null);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      toast.error("Display name must be at least 2 characters.");
      return;
    }
    setSavingProfile(true);
    try {
      const res = await updateMyDisplayName(trimmed);
      toast.success(`Updated display name to "${res.user.display_name}"`);
      await onRefreshMe();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Unable to update display name.");
    } finally {
      setSavingProfile(false);
    }
  };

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

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Building2; count?: number }> = [
    { id: "workspace", label: "Workspace", icon: Building2 },
    ...(canReadMembers
      ? [{ id: "members" as const, label: "Members", icon: Users, count: members.length || undefined }]
      : []),
    {
      id: "account",
      label: "Account",
      icon: User,
      count: myPendingInvites.length > 0 ? myPendingInvites.length : undefined,
    },
  ];

  const workspaceNameChanged =
    activeMembership !== null && workspaceName.trim() !== activeMembership.tenant_name;
  const displayNameChanged = displayName.trim() !== me.user.display_name;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 30 }}
      className="space-y-4"
    >
      {/* Slim Page Title Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h1 className="font-display text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Settings
          </h1>
          {activeMembership && (
            <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              {activeMembership.tenant_name}
            </span>
          )}
        </div>
      </div>

      {/* Unified Settings Card with Top Segmented Tabs */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card backdrop-blur-md">
        {/* Docked Top Tab Strip */}
        <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/75 px-3.5 py-2.5">
          <div
            role="tablist"
            aria-label="Settings sections"
            className="flex flex-wrap items-center gap-0.5 rounded-xl border border-border bg-background p-0.5"
          >
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => handleTabChange(t.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-primary/20 text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active ? "text-primary" : ""}`}
                    aria-hidden="true"
                  />
                  <span>{t.label}</span>
                  {typeof t.count === "number" && (
                    <span className="rounded-full bg-background px-1.5 py-0.2 text-[10px] tabular-nums text-muted-foreground">
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab 1: Workspace & Teaching Spaces */}
        {tab === "workspace" && (
          <div className="divide-y divide-border">
            {/* Active Teaching Space Identity & Rename */}
            <div className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Active Teaching Space</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {isAdmin
                      ? "Rename this teaching space. Its URL slug remains immutable."
                      : "Only organization admins can rename this teaching space."}
                  </p>
                </div>
                {activeMembership && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${roleBadgeClass(activeMembership.role)}`}
                  >
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    {activeMembership.role}
                  </span>
                )}
              </div>

              {activeMembership ? (
                <form
                  onSubmit={(e) => void handleRenameWorkspace(e)}
                  className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px_auto] sm:items-end"
                >
                  <div>
                    <label
                      htmlFor="settings-workspace-name"
                      className="block text-xs font-medium text-foreground/90"
                    >
                      Space Name
                    </label>
                    <input
                      id="settings-workspace-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      disabled={!isAdmin || renamingSpace}
                      value={workspaceName}
                      onChange={(e) => setWorkspaceName(e.target.value)}
                      className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none disabled:opacity-65"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="settings-workspace-slug"
                      className="block text-xs font-medium text-muted-foreground"
                    >
                      Slug (read-only)
                    </label>
                    <input
                      id="settings-workspace-slug"
                      type="text"
                      readOnly
                      value={activeMembership.tenant_slug}
                      className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-muted-foreground focus-visible:outline-none"
                    />
                  </div>
                  {isAdmin && (
                    <button
                      type="submit"
                      disabled={renamingSpace || !workspaceNameChanged}
                      className="h-9 cursor-pointer rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {renamingSpace ? "Saving..." : "Save Name"}
                    </button>
                  )}
                </form>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">
                  No active teaching space selected yet.
                </p>
              )}
            </div>

            {/* Workspace Plan & Live Teaching Credits (Bachs.io) */}
            {activeMembership && canReadMembers && (
              <WorkspaceBillingCard
                tenantId={activeMembership.tenant_id}
                isAdmin={isAdmin}
                onRefreshMe={onRefreshMe}
              />
            )}

            {/* Your Teaching Spaces + Create New Space */}
            <div className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Your Teaching Spaces</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Switch between workspaces or create a new isolated teaching space.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNewSpaceOpen((prev) => !prev)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 text-xs font-medium text-foreground hover:border-primary/45"
                >
                  <Plus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>{newSpaceOpen ? "Cancel" : "New Space"}</span>
                </button>
              </div>

              {newSpaceOpen && (
                <form
                  onSubmit={(e) => void handleCreateSpace(e)}
                  className="mt-4 grid gap-3 rounded-xl border border-primary/28 bg-background p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
                >
                  <div>
                    <label
                      htmlFor="new-space-name"
                      className="block text-xs font-medium text-foreground/90"
                    >
                      New Space Name *
                    </label>
                    <input
                      id="new-space-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={newSpaceName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewSpaceName(val);
                        if (!slugTouched) setNewSpaceSlug(slugifyName(val));
                      }}
                      placeholder="e.g., Maple Ridge Science Lab"
                      className="mt-1 h-9 w-full rounded-lg border border-border bg-card/90 px-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-space-slug"
                      className="block text-xs font-medium text-foreground/90"
                    >
                      URL Slug *
                    </label>
                    <input
                      id="new-space-slug"
                      type="text"
                      required
                      minLength={3}
                      maxLength={48}
                      value={newSpaceSlug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setNewSpaceSlug(e.target.value.toLowerCase());
                      }}
                      placeholder="maple-ridge-science"
                      className="mt-1 h-9 w-full rounded-lg border border-border bg-card/90 px-3 font-mono text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={creatingSpace}
                    className="h-9 cursor-pointer rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    {creatingSpace ? "Creating..." : "Create"}
                  </button>
                </form>
              )}

              <ul className="mt-4 divide-y divide-border rounded-xl border border-border bg-background">
                {me.memberships.map((m) => {
                  const isCurrent = m.tenant_id === me.active_tenant_id;
                  return (
                    <li
                      key={m.tenant_id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{m.tenant_name}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">{m.tenant_slug}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${roleBadgeClass(m.role)}`}
                        >
                          {m.role}
                        </span>
                        {isCurrent ? (
                          <span className="inline-flex h-7 items-center gap-1 rounded-lg border border-primary/35 bg-primary/14 px-2.5 text-[11px] font-semibold text-primary">
                            <Check className="h-3 w-3" aria-hidden="true" />
                            Active
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={switchingTenantId !== null}
                            onClick={() => void handleSwitchTenant(m.tenant_id)}
                            className="h-7 cursor-pointer rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-foreground/90 hover:border-primary/45 hover:text-primary disabled:opacity-50"
                          >
                            {switchingTenantId === m.tenant_id ? "Switching..." : "Switch"}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}

        {/* Tab 2: Members & Invitations */}
        {tab === "members" && canReadMembers && (
          <div className="divide-y divide-border">
            {/* Members Directory */}
            <div className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Workspace Members</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Verified memberships isolated via enforced database Row-Level Security.
                  </p>
                </div>
                {membersState === "loaded" && (
                  <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] tabular-nums text-muted-foreground">
                    {members.length} {members.length === 1 ? "member" : "members"}
                  </span>
                )}
              </div>

              {membersState === "loading" && (
                <p role="status" className="mt-4 text-xs text-muted-foreground">
                  Loading workspace members...
                </p>
              )}

              {membersState === "error" && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl border border-destructive/40 bg-background px-3.5 py-2 text-xs text-destructive"
                >
                  {membersError}
                </p>
              )}

              {membersState === "loaded" && (
                <ul className="mt-4 divide-y divide-border rounded-xl border border-border bg-background">
                  {members.map((member) => (
                    <li
                      key={member.membership_id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{member.display_name}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{member.email}</p>
                      </div>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${roleBadgeClass(member.role)}`}
                      >
                        {member.role}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Admin Invite & Pending Invitations */}
            {isAdmin && (
              <div className="p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-foreground">Invite a Member</h2>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Send a one-time email invitation restricted to the recipient&apos;s address.
                </p>

                <form
                  onSubmit={(e) => void handleInvite(e)}
                  className="mt-4 grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_170px_auto]"
                >
                  <input
                    type="email"
                    required
                    aria-label="Invitee email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="colleague@example.com"
                    className="h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
                  />
                  <select
                    aria-label="Invitee role"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as Role)}
                    className="h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none"
                  >
                    <option value="teacher">Teacher</option>
                    <option value="learner">Learner</option>
                    <option value="org_admin">Organization Admin</option>
                  </select>
                  <button
                    type="submit"
                    disabled={inviteBusy}
                    className="h-9 cursor-pointer rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
                  >
                    {inviteBusy ? "Sending..." : "Send Invite"}
                  </button>
                </form>

                {inviteError && (
                  <p
                    role="alert"
                    className="mt-3 rounded-xl border border-destructive/40 bg-background px-3.5 py-2 text-xs text-destructive"
                  >
                    {inviteError}
                  </p>
                )}

                <div className="mt-5 border-t border-border pt-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-ochre" aria-hidden="true" />
                      <h3 className="text-[11px] font-semibold tracking-wider text-ochre uppercase">
                        Pending Invitations
                      </h3>
                    </div>
                    {invitationsLoading && (
                      <span className="text-[11px] text-muted-foreground">Refreshing...</span>
                    )}
                  </div>

                  {invitations.length === 0 ? (
                    <p className="mt-2.5 text-xs text-muted-foreground">
                      No pending invitations for this teaching space.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-background">
                      {invitations.map((inv) => {
                        const statusInfo = emailStatusBadge(inv.email_status);
                        return (
                          <li
                            key={inv.id}
                            className="flex flex-col gap-2 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground">{inv.email}</p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${roleBadgeClass(inv.role)}`}
                                >
                                  {inv.role}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusInfo.className}`}
                                >
                                  {statusInfo.label}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                                  <Clock className="h-3 w-3" aria-hidden="true" />
                                  Expires {formatExpiry(inv.expires_at)}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={revokingId === inv.id}
                              onClick={() => void handleRevoke(inv)}
                              className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 self-start rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-50 sm:self-center"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              {revokingId === inv.id ? "Revoking..." : "Revoke"}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Account & Personal Invitations */}
        {tab === "account" && (
          <div className="divide-y divide-border">
            {/* Profile Display Name */}
            <div className="p-5 sm:p-6">
              <h2 className="text-sm font-semibold text-foreground">Profile</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Update how your name appears to colleagues and learners across TutorGrid Circle.
              </p>

              <form
                onSubmit={(e) => void handleSaveProfile(e)}
                className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
              >
                <div>
                  <label
                    htmlFor="settings-display-name"
                    className="block text-xs font-medium text-foreground/90"
                  >
                    Display Name
                  </label>
                  <input
                    id="settings-display-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    disabled={savingProfile}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground focus-visible:border-primary focus-visible:outline-none disabled:opacity-65"
                  />
                </div>
                <div>
                  <label
                    htmlFor="settings-email"
                    className="block text-xs font-medium text-muted-foreground"
                  >
                    Verified OAuth Email
                  </label>
                  <input
                    id="settings-email"
                    type="email"
                    readOnly
                    value={me.user.email}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-muted-foreground focus-visible:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingProfile || !displayNameChanged}
                  className="h-9 cursor-pointer rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {savingProfile ? "Saving..." : "Save Profile"}
                </button>
              </form>
            </div>

            {/* Pending Invitations for You */}
            <div className="p-5 sm:p-6">
              <h2 className="text-sm font-semibold text-foreground">Pending Invitations for You</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Invitations sent to <span className="text-foreground/90">{me.user.email}</span>.
              </p>

              {myPendingInvites.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  You have no pending workspace invitations.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {myPendingInvites.map((inv) => (
                    <li
                      key={inv.id}
                      className="flex flex-col gap-2.5 rounded-xl border border-ochre/25 bg-background px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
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
                        className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {acceptingMyInviteId === inv.id ? "Joining..." : "Accept & Join"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Session Sign Out */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Session</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Sign out of TutorGrid Circle on this browser.
                </p>
              </div>
              <Link
                to="/sign-out"
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-destructive/35 bg-destructive/12 px-3.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/22"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </Link>
            </div>
          </div>
        )}
      </section>
    </motion.div>
  );
}
