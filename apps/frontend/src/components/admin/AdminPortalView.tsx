import { useCallback, useEffect, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import {
  Activity,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  FileWarning,
  Inbox,
  RefreshCw,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AuthApiError, type MeResponse } from "@/lib/auth";
import {
  adjustAdminTenantCredits,
  fetchAdminAuditLogs,
  fetchAdminHealth,
  fetchAdminInquiries,
  fetchAdminOverview,
  fetchAdminSecurityResources,
  fetchAdminTenantCreditLedger,
  fetchAdminTenants,
  fetchAdminUsers,
  setUserPlatformAdmin,
  triggerAdminResourceRescan,
  updateAdminInquiry,
  updateAdminTenantPlan,
  updateAdminTenantStatus,
  type AdminAuditLog,
  type AdminResourceQueueItem,
  type AdminTenantSummary,
  type AdminUserSummary,
  type ContactInquiry,
  type CreditLedgerEntry,
  type InquiryStatus,
  type PlanTier,
  type PlatformOverview,
  type SystemHealthResponse,
} from "@/lib/admin";
import { formatMinutesAsHours } from "@/lib/billing";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

interface AdminPortalViewProps {
  me: MeResponse;
}

type AdminTab = "overview" | "workspaces" | "users" | "security" | "inquiries" | "audit";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function AdminPortalView({ me }: AdminPortalViewProps) {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [loading, setLoading] = useState(false);

  // Overview & Health
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);

  // Workspaces
  const [tenants, setTenants] = useState<AdminTenantSummary[]>([]);
  const [tenantSearch, setTenantSearch] = useState("");
  const [tenantStatusFilter, setTenantStatusFilter] = useState("");
  const [tenantPlanFilter, setTenantPlanFilter] = useState("");

  // Users
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [onlyAdmins, setOnlyAdmins] = useState(false);

  // Security queue
  const [resources, setResources] = useState<AdminResourceQueueItem[]>([]);
  const [scanFilter, setScanFilter] = useState("");

  // Inquiries
  const [inquiries, setInquiries] = useState<ContactInquiry[]>([]);
  const [inquiryFilter, setInquiryFilter] = useState("");
  const [editingInquiry, setEditingInquiry] = useState<ContactInquiry | null>(null);
  const [inqStatusDraft, setInqStatusDraft] = useState<InquiryStatus>("contacted");
  const [inqNotesDraft, setInqNotesDraft] = useState("");

  // Audit logs
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);

  // Workspace action modals (OverlayPortal)
  const [planModalTenant, setPlanModalTenant] = useState<AdminTenantSummary | null>(null);
  const [planDraft, setPlanDraft] = useState<PlanTier>("founding_pilot");
  const [planReason, setPlanReason] = useState("");

  const [creditModalTenant, setCreditModalTenant] = useState<AdminTenantSummary | null>(null);
  const [creditDelta, setCreditDelta] = useState("600");
  const [creditSource, setCreditSource] = useState<
    "founding_pilot_grant" | "admin_adjustment" | "monthly_allowance"
  >("founding_pilot_grant");
  const [creditReason, setCreditReason] = useState("");
  const [creditLedger, setCreditLedger] = useState<CreditLedgerEntry[]>([]);

  const [statusModalTenant, setStatusModalTenant] = useState<AdminTenantSummary | null>(null);
  const [statusReason, setStatusReason] = useState("");

  const [userAdminModal, setUserAdminModal] = useState<AdminUserSummary | null>(null);
  const [userAdminReason, setUserAdminReason] = useState("");

  const [mutating, setMutating] = useState(false);

  const loadActiveTab = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === "overview") {
        const [ovRes, hRes] = await Promise.all([fetchAdminOverview(), fetchAdminHealth()]);
        setOverview(ovRes.overview);
        setHealth(hRes);
      } else if (tab === "workspaces") {
        const res = await fetchAdminTenants({
          search: tenantSearch,
          status: tenantStatusFilter,
          plan: tenantPlanFilter,
        });
        setTenants(res.tenants);
      } else if (tab === "users") {
        const res = await fetchAdminUsers({ search: userSearch, onlyAdmins });
        setUsers(res.users);
      } else if (tab === "security") {
        const res = await fetchAdminSecurityResources(scanFilter);
        setResources(res.resources);
      } else if (tab === "inquiries") {
        const res = await fetchAdminInquiries(inquiryFilter);
        setInquiries(res.inquiries);
      } else if (tab === "audit") {
        const res = await fetchAdminAuditLogs();
        setAuditLogs(res.audit_logs);
      }
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Failed to load admin data.");
    } finally {
      setLoading(false);
    }
  }, [
    tab,
    tenantSearch,
    tenantStatusFilter,
    tenantPlanFilter,
    userSearch,
    onlyAdmins,
    scanFilter,
    inquiryFilter,
  ]);

  useEffect(() => {
    void loadActiveTab();
  }, [loadActiveTab]);

  const openCreditsModal = async (t: AdminTenantSummary) => {
    setCreditModalTenant(t);
    setCreditDelta("600");
    setCreditSource("founding_pilot_grant");
    setCreditReason("");
    setCreditLedger([]);
    try {
      const res = await fetchAdminTenantCreditLedger(t.id);
      setCreditLedger(res.ledger);
    } catch {
      // keep modal open even if ledger fetch fails transiently
    }
  };

  const submitPlanUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!planModalTenant) return;
    setMutating(true);
    try {
      await updateAdminTenantPlan(planModalTenant.id, planDraft, planReason);
      toast.success(`Updated ${planModalTenant.name} to ${planDraft.replace(/_/g, " ")}`);
      setPlanModalTenant(null);
      await loadActiveTab();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Failed to update workspace plan.");
    } finally {
      setMutating(false);
    }
  };

  const submitCreditAdjustment = async (e: FormEvent) => {
    e.preventDefault();
    if (!creditModalTenant) return;
    const parsedDelta = Number.parseInt(creditDelta, 10);
    if (Number.isNaN(parsedDelta) || parsedDelta === 0) {
      toast.error("Enter a non-zero integer number of minutes.");
      return;
    }
    setMutating(true);
    try {
      const res = await adjustAdminTenantCredits(
        creditModalTenant.id,
        parsedDelta,
        creditSource,
        creditReason,
      );
      toast.success(
        `Adjusted credits (${parsedDelta > 0 ? "+" : ""}${parsedDelta}m). New balance: ${res.live_credit_minutes_balance}m`,
      );
      setCreditModalTenant(null);
      await loadActiveTab();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Failed to adjust credits.");
    } finally {
      setMutating(false);
    }
  };

  const submitStatusToggle = async (e: FormEvent) => {
    e.preventDefault();
    if (!statusModalTenant) return;
    const nextStatus = statusModalTenant.status === "active" ? "suspended" : "active";
    setMutating(true);
    try {
      await updateAdminTenantStatus(statusModalTenant.id, nextStatus, statusReason);
      toast.success(
        nextStatus === "suspended"
          ? `Suspended ${statusModalTenant.name}`
          : `Reactivated ${statusModalTenant.name}`,
      );
      setStatusModalTenant(null);
      await loadActiveTab();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Failed to update workspace status.");
    } finally {
      setMutating(false);
    }
  };

  const submitUserAdminToggle = async (e: FormEvent) => {
    e.preventDefault();
    if (!userAdminModal) return;
    const nextVal = !userAdminModal.is_platform_admin;
    setMutating(true);
    try {
      await setUserPlatformAdmin(userAdminModal.id, nextVal, userAdminReason);
      toast.success(
        nextVal
          ? `Granted Platform Admin to ${userAdminModal.email}`
          : `Revoked Platform Admin from ${userAdminModal.email}`,
      );
      setUserAdminModal(null);
      await loadActiveTab();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Failed to update operator role.");
    } finally {
      setMutating(false);
    }
  };

  const handleRescan = async (resourceId: string) => {
    try {
      await triggerAdminResourceRescan(resourceId);
      toast.success("Malware rescan queued in background scanner.");
      await loadActiveTab();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Failed to queue rescan.");
    }
  };

  const submitInquiryUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingInquiry) return;
    setMutating(true);
    try {
      await updateAdminInquiry(editingInquiry.id, inqStatusDraft, inqNotesDraft);
      toast.success("Inquiry updated and logged.");
      setEditingInquiry(null);
      await loadActiveTab();
    } catch (err) {
      toast.error(err instanceof AuthApiError ? err.message : "Failed to update inquiry.");
    } finally {
      setMutating(false);
    }
  };

  const TABS: Array<{ id: AdminTab; label: string; icon: typeof Activity }> = [
    { id: "overview", label: "Overview", icon: Activity },
    { id: "workspaces", label: "Workspaces & Credits", icon: Building2 },
    { id: "users", label: "Users", icon: Users },
    { id: "security", label: "Security Queue", icon: FileWarning },
    { id: "inquiries", label: "Pilot Inbox", icon: Inbox },
    { id: "audit", label: "Audit Log", icon: ScrollText },
  ];

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-ochre/28 bg-card p-5 backdrop-blur-md sm:p-6"
      >
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ochre/35 bg-ochre/12 px-2.5 py-0.5 text-[11px] font-semibold text-ochre">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Platform Operator Console · Audited
          </span>
          <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            TutorGrid Admin Portal
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Signed in as <strong className="text-foreground">{me.user.email}</strong>. All cross-tenant
            reads and mutations run under DB-verified platform operator RLS and immutable audit logging.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadActiveTab()}
          className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-secondary px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:border-ochre/45 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          Refresh
        </button>
      </motion.section>

      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-border bg-card p-1.5 backdrop-blur-md">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                active
                  ? "border border-primary/40 bg-primary/16 text-foreground"
                  : "border border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? "text-primary" : ""}`} aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Overview & Health */}
      {tab === "overview" && (
        <div className="space-y-5">
          {overview && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: "Workspaces",
                  value: overview.total_tenants,
                  sub: `${overview.active_tenants} active · ${overview.suspended_tenants} suspended`,
                },
                {
                  label: "Founding Pilots",
                  value: overview.founding_pilot_tenants,
                  sub: `${overview.completed_bachs_orders} completed checkout orders`,
                },
                {
                  label: "Registered Users",
                  value: overview.total_users,
                  sub: `${overview.platform_admins} platform operators`,
                },
                {
                  label: "Pooled Live Credits",
                  value: formatMinutesAsHours(overview.total_live_credits_minutes),
                  sub: `${overview.total_live_credits_minutes.toLocaleString()} mins across tenants`,
                },
                {
                  label: "Authored Content",
                  value: `${overview.total_lessons}L · ${overview.total_whiteboards}B · ${overview.total_activities}A`,
                  sub: `${overview.total_activity_runs} game runs · ${overview.active_collab_sessions} live boards`,
                },
                {
                  label: "Private Cloud Storage",
                  value: formatBytes(overview.total_storage_bytes),
                  sub: `${overview.total_resources} ready files`,
                },
                {
                  label: "Malware Security Queue",
                  value: overview.quarantined_resources + overview.pending_scan_resources,
                  sub: `${overview.quarantined_resources} infected · ${overview.pending_scan_resources} pending/skipped`,
                },
                {
                  label: "Unread Pilot Inquiries",
                  value: overview.unread_inquiries,
                  sub: "From public /contact form",
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-border bg-card p-4 backdrop-blur-md"
                >
                  <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    {stat.label}
                  </p>
                  <p className="mt-1.5 font-display text-2xl font-semibold text-foreground">
                    {stat.value}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{stat.sub}</p>
                </div>
              ))}
            </div>
          )}

          {health && (
            <section className="rounded-2xl border border-border bg-card p-5 backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-foreground">
                  Live Infrastructure &amp; Integration Health
                </h2>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    health.status === "healthy"
                      ? "border-primary/40 bg-primary/14 text-primary"
                      : "border-destructive/40 bg-destructive/14 text-destructive"
                  }`}
                >
                  {health.status} · {health.environment}
                </span>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {Object.entries(health.checks).map(([key, details]) => (
                  <div
                    key={key}
                    className="rounded-xl border border-border bg-background p-3.5"
                  >
                    <p className="font-mono text-xs font-semibold text-ochre">{key}</p>
                    <pre className="mt-1.5 overflow-x-auto text-[11px] text-muted-foreground">
                      {JSON.stringify(details, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 2: Workspaces, Plans & Credits */}
      {tab === "workspaces" && (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
              <input
                value={tenantSearch}
                onChange={(e) => setTenantSearch(e.target.value)}
                placeholder="Search workspace name or slug..."
                className="h-9 w-full rounded-xl border border-border bg-background pr-3 pl-9 text-xs text-foreground focus:border-primary focus:outline-none"
              />
            </div>
            <select
              value={tenantStatusFilter}
              onChange={(e) => setTenantStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
            <select
              value={tenantPlanFilter}
              onChange={(e) => setTenantPlanFilter(e.target.value)}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
            >
              <option value="">All plans</option>
              <option value="free">Free</option>
              <option value="founding_pilot">Founding Pilot</option>
              <option value="credit_pack">Credit Pack</option>
              <option value="center_pass">Center Pass</option>
            </select>
          </div>

          <div className="space-y-2.5">
            {tenants.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">No workspaces match filters.</p>
            ) : (
              tenants.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background p-4 lg:flex-row lg:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{t.name}</span>
                      <span className="font-mono text-[11px] text-muted-foreground">/{t.slug}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          t.status === "suspended"
                            ? "border border-destructive/40 bg-destructive/15 text-destructive"
                            : "border border-primary/35 bg-primary/12 text-primary"
                        }`}
                      >
                        {t.status}
                      </span>
                      <span className="rounded-full border border-ochre/30 bg-ochre/10 px-2 py-0.5 text-[10px] font-semibold text-ochre">
                        {t.plan_tier.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Credits:{" "}
                      <strong className="text-foreground">
                        {formatMinutesAsHours(t.live_credit_minutes_balance)} (
                        {t.live_credit_minutes_balance}m)
                      </strong>{" "}
                      · {t.member_count} members · {t.lesson_count} lessons · {t.whiteboard_count}{" "}
                      boards · {t.activity_count} activities · {formatBytes(t.storage_bytes)}
                    </p>
                    {t.suspended_reason && (
                      <p className="mt-1 text-[11px] text-destructive">
                        Suspended reason: {t.suspended_reason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPlanModalTenant(t);
                        setPlanDraft(t.plan_tier);
                        setPlanReason("");
                      }}
                      className="cursor-pointer rounded-lg border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:border-ochre/45"
                    >
                      Plan
                    </button>
                    <button
                      type="button"
                      onClick={() => void openCreditsModal(t)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Credits
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusModalTenant(t);
                        setStatusReason("");
                      }}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        t.status === "active"
                          ? "border-destructive/40 bg-destructive/12 text-destructive hover:bg-destructive/22"
                          : "border-primary/40 bg-primary/14 text-primary hover:bg-primary/22"
                      }`}
                    >
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      {t.status === "active" ? "Suspend" : "Reactivate"}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB 3: Users */}
      {tab === "users" && (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search user email or name..."
                className="h-9 w-full rounded-xl border border-border bg-background pr-3 pl-9 text-xs text-foreground focus:border-primary focus:outline-none"
              />
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground/90">
              <input
                type="checkbox"
                checked={onlyAdmins}
                onChange={(e) => setOnlyAdmins(e.target.checked)}
                className="accent-primary"
              />
              Platform Admins only
            </label>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border bg-background">
            {users.map((u) => {
              const isSelf = u.id === me.user.id;
              return (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-foreground">{u.display_name}</span>
                      {u.is_platform_admin && (
                        <span className="rounded-full border border-ochre/40 bg-ochre/14 px-2 py-0.5 text-[10px] font-semibold text-ochre">
                          Platform Admin
                        </span>
                      )}
                      {isSelf && (
                        <span className="text-[10px] text-muted-foreground">(You)</span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {u.email} · {u.workspace_count} workspace(s) · Joined{" "}
                      {new Date(u.created_at).toLocaleDateString()}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isSelf && u.is_platform_admin}
                    onClick={() => {
                      setUserAdminModal(u);
                      setUserAdminReason("");
                    }}
                    className="cursor-pointer rounded-lg border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:border-ochre/45 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {u.is_platform_admin ? "Revoke Admin" : "Grant Admin"}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 4: Security & Malware Queue */}
      {tab === "security" && (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Storage Malware Moderation Queue
            </h2>
            <select
              value={scanFilter}
              onChange={(e) => setScanFilter(e.target.value)}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
            >
              <option value="">Flagged / Pending / Skipped</option>
              <option value="infected">Infected Only</option>
              <option value="pending">Pending Only</option>
              <option value="skipped">Skipped Only</option>
              <option value="all">All Files</option>
            </select>
          </div>

          {resources.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-primary/25 bg-background py-8 text-center">
              <CheckCircle2 className="h-5 w-5 text-primary" />
              <p className="text-xs text-muted-foreground">
                No flagged or pending files in the security queue.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {resources.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-semibold text-foreground">
                        {r.file_name}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          r.scan_status === "infected"
                            ? "border border-destructive/45 bg-destructive/18 text-destructive"
                            : r.scan_status === "clean"
                              ? "border border-primary/35 bg-primary/12 text-primary"
                              : "border border-ochre/35 bg-ochre/12 text-ochre"
                        }`}
                      >
                        {r.scan_status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Workspace: {r.tenant_name} (/{r.tenant_slug}) · {formatBytes(r.size_bytes)} ·
                      Uploaded by {r.uploaded_by_email}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleRescan(r.id)}
                    className="cursor-pointer rounded-lg border border-primary/40 bg-primary/14 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/22"
                  >
                    Rescan Now
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 5: Contact & Founding Pilot Inbox */}
      {tab === "inquiries" && (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Public Contact &amp; Founding Pilot Inbox
            </h2>
            <select
              value={inquiryFilter}
              onChange={(e) => setInquiryFilter(e.target.value)}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
            >
              <option value="">All statuses</option>
              <option value="new">New</option>
              <option value="contacted">Contacted</option>
              <option value="approved">Approved</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          {inquiries.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No inquiries in this view yet.
            </p>
          ) : (
            <div className="space-y-3">
              {inquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="rounded-xl border border-border bg-background p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-ochre/35 bg-ochre/12 px-2 py-0.5 text-[10px] font-semibold text-ochre">
                          {inq.inquiry_type.replace(/_/g, " ")}
                        </span>
                        <span className="rounded-full border border-primary/35 bg-primary/12 px-2 py-0.5 text-[10px] font-semibold text-primary">
                          {inq.status}
                        </span>
                        <span className="text-xs font-semibold text-foreground">{inq.subject}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {inq.name} ({inq.email})
                        {inq.organization ? ` · ${inq.organization}` : ""}
                        {inq.role_title ? ` (${inq.role_title})` : ""} ·{" "}
                        {new Date(inq.created_at).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingInquiry(inq);
                        setInqStatusDraft(inq.status);
                        setInqNotesDraft(inq.admin_notes);
                      }}
                      className="cursor-pointer rounded-lg border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:border-ochre/45"
                    >
                      Triage / Notes
                    </button>
                  </div>
                  <p className="mt-2.5 whitespace-pre-wrap text-xs leading-relaxed text-foreground/90">
                    {inq.message}
                  </p>
                  {inq.admin_notes && (
                    <p className="mt-2 rounded-lg border border-border bg-card px-3 py-2 text-[11px] text-ochre">
                      Operator notes: {inq.admin_notes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 6: Immutable Admin Audit Log */}
      {tab === "audit" && (
        <section className="space-y-3 rounded-2xl border border-border bg-card p-5 backdrop-blur-md">
          <h2 className="text-sm font-semibold text-foreground">
            Immutable Platform Operator Audit Log
          </h2>
          {auditLogs.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">No operator actions logged yet.</p>
          ) : (
            <div className="divide-y divide-border rounded-xl border border-border bg-background">
              {auditLogs.map((log) => (
                <div key={log.id} className="px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-secondary px-2 py-0.5 font-mono text-[11px] text-primary">
                        {log.action}
                      </span>
                      <span className="text-foreground">{log.actor_email}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        → {log.target_type}:{log.target_id.slice(0, 8)}
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                  {log.reason && <p className="mt-1 text-[11px] text-muted-foreground">Reason: {log.reason}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modal: Plan Tier */}
      {planModalTenant && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
            <form
              onSubmit={(e) => void submitPlanUpdate(e)}
              className="w-full max-w-md rounded-2xl border border-border bg-card p-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-foreground">
                  Update Workspace Plan
                </h3>
                <button
                  type="button"
                  onClick={() => setPlanModalTenant(null)}
                  className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-secondary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{planModalTenant.name}</p>
              <div className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-foreground/90">Plan Tier</label>
                  <select
                    value={planDraft}
                    onChange={(e) => setPlanDraft(e.target.value as PlanTier)}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  >
                    <option value="free">Free Starter</option>
                    <option value="founding_pilot">Founding Pilot</option>
                    <option value="credit_pack">Credit Pack</option>
                    <option value="center_pass">Center Pass</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-foreground/90">
                    Audit Reason (required)
                  </label>
                  <input
                    required
                    minLength={3}
                    value={planReason}
                    onChange={(e) => setPlanReason(e.target.value)}
                    placeholder="Approved for Founding Educator Pilot cohort #1"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPlanModalTenant(null)}
                  className="cursor-pointer rounded-xl border border-border px-4 py-2 text-xs text-foreground/90"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={mutating}
                  className="cursor-pointer rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                >
                  {mutating ? "Saving..." : "Save Plan"}
                </button>
              </div>
            </form>
          </div>
        </OverlayPortal>
      )}

      {/* Modal: Grant / Adjust Live Credits + Ledger */}
      {creditModalTenant && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
            <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-6">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-foreground">
                  Live Credits · {creditModalTenant.name}
                </h3>
                <button
                  type="button"
                  onClick={() => setCreditModalTenant(null)}
                  className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-secondary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Current balance:{" "}
                <strong className="text-primary">
                  {formatMinutesAsHours(creditModalTenant.live_credit_minutes_balance)} (
                  {creditModalTenant.live_credit_minutes_balance} mins)
                </strong>
              </p>

              <form onSubmit={(e) => void submitCreditAdjustment(e)} className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-foreground/90">
                      Delta Minutes (+ grant / - deduct)
                    </label>
                    <input
                      type="number"
                      required
                      value={creditDelta}
                      onChange={(e) => setCreditDelta(e.target.value)}
                      className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-foreground/90">Ledger Source</label>
                    <select
                      value={creditSource}
                      onChange={(e) =>
                        setCreditSource(
                          e.target.value as
                            | "founding_pilot_grant"
                            | "admin_adjustment"
                            | "monthly_allowance",
                        )
                      }
                      className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                    >
                      <option value="founding_pilot_grant">Founding Pilot Grant</option>
                      <option value="monthly_allowance">Monthly Allowance</option>
                      <option value="admin_adjustment">Admin Adjustment</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-foreground/90">
                    Audit Reason (required)
                  </label>
                  <input
                    required
                    minLength={3}
                    value={creditReason}
                    onChange={(e) => setCreditReason(e.target.value)}
                    placeholder="10 bonus hours for Founding Educator Pilot"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreditModalTenant(null)}
                    className="cursor-pointer rounded-xl border border-border px-4 py-2 text-xs text-foreground/90"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={mutating}
                    className="cursor-pointer rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    {mutating ? "Applying..." : "Apply Credits"}
                  </button>
                </div>
              </form>

              <div className="mt-5 border-t border-border pt-4">
                <p className="text-[11px] font-semibold tracking-wider text-ochre uppercase">
                  Recent Credit Ledger
                </p>
                {creditLedger.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">No ledger entries recorded yet.</p>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {creditLedger.slice(0, 8).map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-foreground">{entry.reason}</p>
                          <p className="text-muted-foreground">
                            {entry.source} · {new Date(entry.created_at).toLocaleDateString()}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 font-mono font-semibold ${
                            entry.delta_minutes > 0 ? "text-primary" : "text-destructive"
                          }`}
                        >
                          {entry.delta_minutes > 0 ? "+" : ""}
                          {entry.delta_minutes}m
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}

      {/* Modal: Suspend / Reactivate Workspace */}
      {statusModalTenant && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
            <form
              onSubmit={(e) => void submitStatusToggle(e)}
              className="w-full max-w-md rounded-2xl border border-border bg-card p-6"
            >
              <div className="flex items-center gap-2 text-destructive">
                <ShieldAlert className="h-5 w-5" />
                <h3 className="font-display text-lg font-semibold text-foreground">
                  {statusModalTenant.status === "active"
                    ? "Suspend Workspace"
                    : "Reactivate Workspace"}
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                {statusModalTenant.status === "active"
                  ? `Suspending "${statusModalTenant.name}" immediately blocks all workspace API requests with 403 TENANT_SUSPENDED without deleting any data.`
                  : `Reactivating "${statusModalTenant.name}" restores normal workspace access immediately.`}
              </p>
              <div className="mt-4">
                <label className="block text-xs font-medium text-foreground/90">
                  Audit Reason (required)
                </label>
                <input
                  required
                  minLength={3}
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="Policy violation / investigation cleared"
                  className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                />
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStatusModalTenant(null)}
                  className="cursor-pointer rounded-xl border border-border px-4 py-2 text-xs text-foreground/90"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={mutating}
                  className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 ${
                    statusModalTenant.status === "active"
                      ? "bg-destructive text-destructive-foreground"
                      : "bg-primary text-primary-foreground"
                  }`}
                >
                  {mutating
                    ? "Applying..."
                    : statusModalTenant.status === "active"
                      ? "Confirm Suspend"
                      : "Confirm Reactivate"}
                </button>
              </div>
            </form>
          </div>
        </OverlayPortal>
      )}

      {/* Modal: Grant / Revoke Platform Admin */}
      {userAdminModal && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
            <form
              onSubmit={(e) => void submitUserAdminToggle(e)}
              className="w-full max-w-md rounded-2xl border border-border bg-card p-6"
            >
              <h3 className="font-display text-lg font-semibold text-foreground">
                {userAdminModal.is_platform_admin
                  ? "Revoke Platform Admin"
                  : "Grant Platform Admin"}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">{userAdminModal.email}</p>
              <div className="mt-4">
                <label className="block text-xs font-medium text-foreground/90">
                  Audit Reason (required)
                </label>
                <input
                  required
                  minLength={3}
                  value={userAdminReason}
                  onChange={(e) => setUserAdminReason(e.target.value)}
                  placeholder="Added to TutorGrid operations team"
                  className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                />
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUserAdminModal(null)}
                  className="cursor-pointer rounded-xl border border-border px-4 py-2 text-xs text-foreground/90"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={mutating}
                  className="cursor-pointer rounded-xl bg-ochre px-4 py-2 text-xs font-semibold text-ochre-foreground disabled:opacity-50"
                >
                  {mutating ? "Saving..." : "Confirm"}
                </button>
              </div>
            </form>
          </div>
        </OverlayPortal>
      )}

      {/* Modal: Inquiry Triage */}
      {editingInquiry && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
            <form
              onSubmit={(e) => void submitInquiryUpdate(e)}
              className="w-full max-w-md rounded-2xl border border-border bg-card p-6"
            >
              <h3 className="font-display text-lg font-semibold text-foreground">
                Triage Inquiry
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {editingInquiry.name} · {editingInquiry.email}
              </p>
              <div className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-foreground/90">Status</label>
                  <select
                    value={inqStatusDraft}
                    onChange={(e) => setInqStatusDraft(e.target.value as InquiryStatus)}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  >
                    <option value="new">New</option>
                    <option value="contacted">Contacted</option>
                    <option value="approved">Approved</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-foreground/90">Operator Notes</label>
                  <textarea
                    rows={4}
                    value={inqNotesDraft}
                    onChange={(e) => setInqNotesDraft(e.target.value)}
                    placeholder="Follow-up notes, pilot grant amount, etc."
                    className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-xs text-foreground"
                  />
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingInquiry(null)}
                  className="cursor-pointer rounded-xl border border-border px-4 py-2 text-xs text-foreground/90"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={mutating}
                  className="cursor-pointer rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                >
                  {mutating ? "Saving..." : "Save Triage"}
                </button>
              </div>
            </form>
          </div>
        </OverlayPortal>
      )}
    </div>
  );
}
