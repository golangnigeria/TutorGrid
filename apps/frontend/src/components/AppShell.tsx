import { useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BookOpen,
  Building2,
  Check,
  ChevronsUpDown,
  Clock,
  ExternalLink,
  FolderOpen,
  Gamepad2,
  LayoutDashboard,
  LogOut,
  PenTool,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TutorGridLockup, TutorGridMark } from "@/components/TutorGridLogo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { MobileFooterDock } from "@/components/MobileFooterDock";
import { AuthApiError, setActiveTenant, type MeResponse } from "@/lib/auth";
import { formatMinutesAsHours } from "@/lib/billing";

interface AppShellProps {
  me: MeResponse;
  onRefreshMe: () => Promise<void>;
  children: ReactNode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TG";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppShell({ me, onRefreshMe, children }: AppShellProps) {
  const location = useLocation();
  const [switching, setSwitching] = useState(false);

  const activeMembership =
    me.memberships.find((m) => m.tenant_id === me.active_tenant_id) ?? null;
  const activeRole = activeMembership?.role ?? null;
  const isLearner = activeRole === "learner";
  const canAuthor = Boolean(activeMembership && !isLearner);

  const handleSwitchTenant = async (tenantId: string) => {
    if (!tenantId || tenantId === me.active_tenant_id || switching) return;
    setSwitching(true);
    try {
      await setActiveTenant(tenantId);
      await onRefreshMe();
      toast.success("Switched teaching space");
    } catch (err) {
      toast.error(
        err instanceof AuthApiError ? err.message : "Unable to switch teaching space.",
      );
    } finally {
      setSwitching(false);
    }
  };

  const primaryNav = canAuthor
    ? [
        { key: "dashboard", label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
        { key: "lessons", label: "Lessons", to: "/lessons", icon: BookOpen },
        { key: "boards", label: "Whiteboards", to: "/boards", icon: PenTool },
        { key: "activities", label: "Activities", to: "/activities", icon: Gamepad2 },
        { key: "resources", label: "Resources", to: "/resources", icon: FolderOpen },
      ]
    : [
        { key: "dashboard", label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
        { key: "boards", label: "Whiteboards", to: "/boards", icon: PenTool },
        { key: "activities", label: "Activities", to: "/activities", icon: Gamepad2 },
      ];

  const isRouteActive = (to: string) =>
    location.pathname === to || location.pathname.startsWith(`${to}/`);

  const creditMinutes = activeMembership?.live_credit_minutes_balance ?? 300;

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      {/* Pro Desktop Left Sidebar (lg+) */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        {/* Brand + Workspace Switcher */}
        <div className="border-b border-sidebar-border p-4">
          <Link to="/dashboard" className="inline-flex">
            <TutorGridLockup />
          </Link>

          <div className="mt-4">
            {me.memberships.length > 0 ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    disabled={switching}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-sidebar-border bg-card px-3 py-2 text-left transition-colors hover:bg-muted disabled:opacity-60"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Building2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-foreground">
                          {switching
                            ? "Switching..."
                            : (activeMembership?.tenant_name ?? "Choose Space")}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground capitalize">
                          {(activeMembership?.role ?? "member").replace(/_/g, " ")}
                        </p>
                      </div>
                    </div>
                    <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-60 rounded-xl p-1.5">
                  <DropdownMenuLabel className="px-2.5 py-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    Teaching Spaces
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {me.memberships.map((m) => {
                    const current = m.tenant_id === me.active_tenant_id;
                    return (
                      <DropdownMenuItem
                        key={m.tenant_id}
                        disabled={switching}
                        onSelect={() => void handleSwitchTenant(m.tenant_id)}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{m.tenant_name}</p>
                          <p className="text-[11px] text-muted-foreground capitalize">
                            {m.role.replace(/_/g, " ")}
                          </p>
                        </div>
                        {current && <Check className="h-4 w-4 shrink-0 text-primary" />}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="rounded-xl border border-sidebar-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground">
                Workspace Setup
              </div>
            )}
          </div>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Workspace navigation"
          className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
        >
          <div>
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Workspace
            </p>
            <ul className="space-y-0.5">
              {primaryNav.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.to);
                return (
                  <li key={item.key}>
                    <Link
                      to={item.to}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                        active
                          ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                          : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${active ? "text-primary" : ""}`}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          <div>
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Manage
            </p>
            <ul className="space-y-0.5">
              <li>
                <Link
                  to="/settings"
                  aria-current={isRouteActive("/settings") ? "page" : undefined}
                  className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                    isRouteActive("/settings")
                      ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                      : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  }`}
                >
                  <Settings
                    className={`h-4 w-4 shrink-0 ${isRouteActive("/settings") ? "text-primary" : ""}`}
                    aria-hidden="true"
                  />
                  <span>Settings &amp; Billing</span>
                </Link>
              </li>

              {me.user.is_platform_admin && (
                <li>
                  <Link
                    to="/admin"
                    aria-current={isRouteActive("/admin") ? "page" : undefined}
                    className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                      isRouteActive("/admin")
                        ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                        : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    }`}
                  >
                    <ShieldCheck
                      className={`h-4 w-4 shrink-0 ${isRouteActive("/admin") ? "text-ochre" : "text-ochre"}`}
                      aria-hidden="true"
                    />
                    <span>Admin Portal</span>
                  </Link>
                </li>
              )}
            </ul>
          </div>
        </nav>

        {/* Bottom Utility Footer: Live Credits + Theme Toggle + Account */}
        <div className="space-y-3 border-t border-sidebar-border p-3">
          {canAuthor && (
            <Link
              to="/settings"
              className="flex items-center justify-between rounded-xl border border-sidebar-border bg-card px-3 py-2 text-xs transition-colors hover:bg-muted"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
                <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Live Credits
              </span>
              <span className="font-mono font-semibold text-foreground">
                {formatMinutesAsHours(creditMinutes)}
              </span>
            </Link>
          )}

          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl border border-sidebar-border bg-card px-2.5 py-1.5 text-left transition-colors hover:bg-muted"
                >
                  <Avatar className="h-7 w-7 shrink-0">
                    <AvatarFallback className="bg-accent text-[11px] font-semibold text-accent-foreground">
                      {getInitials(me.user.display_name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-foreground">
                      {me.user.display_name}
                    </p>
                    <p className="truncate text-[10px] text-muted-foreground">{me.user.email}</p>
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="top" className="w-56 rounded-xl p-1.5">
                <DropdownMenuItem asChild className="cursor-pointer rounded-lg">
                  <Link to="/settings?tab=account" className="flex items-center gap-2">
                    <Settings className="h-4 w-4" />
                    Account Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="cursor-pointer rounded-lg">
                  <Link to="/pricing" className="flex items-center gap-2">
                    <ExternalLink className="h-4 w-4" />
                    Public Site &amp; Pricing
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild className="cursor-pointer rounded-lg text-destructive">
                  <Link to="/sign-out" className="flex items-center gap-2">
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <ThemeToggle className="shrink-0" />
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Compact Mobile Header (< lg only) */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link to="/dashboard" aria-label="TutorGrid Dashboard" className="shrink-0">
              <TutorGridMark className="h-7 w-7" />
            </Link>
            {me.memberships.length > 0 ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    disabled={switching}
                    className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground"
                  >
                    <span className="max-w-[140px] truncate">
                      {activeMembership?.tenant_name ?? "Workspace"}
                    </span>
                    <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-60 rounded-xl p-1.5">
                  {me.memberships.map((m) => (
                    <DropdownMenuItem
                      key={m.tenant_id}
                      onSelect={() => void handleSwitchTenant(m.tenant_id)}
                      className="flex cursor-pointer items-center justify-between rounded-lg"
                    >
                      <span className="truncate">{m.tenant_name}</span>
                      {m.tenant_id === me.active_tenant_id && (
                        <Check className="h-4 w-4 text-primary" />
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <span className="text-xs font-semibold text-foreground">Workspace Setup</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              to="/sign-out"
              aria-label="Sign out"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:text-destructive"
            >
              <LogOut className="h-4 w-4" />
            </Link>
          </div>
        </header>

        {/* Scrollable Graph/Backboard Workspace Canvas */}
        <main className="tg-grid-bg min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
            {children}
          </div>
        </main>

        {/* Mobile-only Bottom Navigation Bar */}
        <MobileFooterDock
          isAuthenticated
          activeRole={activeRole}
          isPlatformAdmin={me.user.is_platform_admin}
        />
      </div>
    </div>
  );
}
