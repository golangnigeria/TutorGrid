import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BookOpen,
  FolderOpen,
  Gamepad2,
  LayoutDashboard,
  MoreHorizontal,
  PenTool,
  Settings,
  ShieldCheck,
} from "lucide-react";
import type { Role } from "@/lib/auth";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export interface MobileFooterDockProps {
  isAuthenticated: boolean;
  activeRole?: Role | null;
  isPlatformAdmin?: boolean;
}

interface DockItem {
  key: string;
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
}

interface MoreMenuItem {
  key: string;
  label: string;
  description: string;
  to: string;
  icon: typeof LayoutDashboard;
}

/**
 * Clean mobile-only (< lg) bottom tab bar. Desktop uses AppShell's Pro Left Sidebar.
 */
export function MobileFooterDock({
  isAuthenticated,
  activeRole,
  isPlatformAdmin = false,
}: MobileFooterDockProps) {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  if (!isAuthenticated) return null;

  const canAccessStudio =
    activeRole === "teacher" ||
    activeRole === "org_admin" ||
    activeRole === "platform_admin";

  const items: DockItem[] = canAccessStudio
    ? [
        { key: "dashboard", label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
        { key: "lessons", label: "Lessons", to: "/lessons", icon: BookOpen },
        { key: "boards", label: "Boards", to: "/boards", icon: PenTool },
        { key: "activities", label: "Games", to: "/activities", icon: Gamepad2 },
      ]
    : [
        { key: "dashboard", label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
        { key: "boards", label: "Boards", to: "/boards", icon: PenTool },
        { key: "activities", label: "Games", to: "/activities", icon: Gamepad2 },
      ];

  const baseMoreItems: MoreMenuItem[] = canAccessStudio
    ? [
        {
          key: "resources",
          label: "Resources",
          description: "Reference PDFs, slides & images",
          to: "/resources",
          icon: FolderOpen,
        },
        {
          key: "settings",
          label: "Settings & Billing",
          description: "Workspace, credits, members & account",
          to: "/settings",
          icon: Settings,
        },
      ]
    : [
        {
          key: "settings",
          label: "Settings",
          description: "Teaching spaces & account",
          to: "/settings",
          icon: Settings,
        },
      ];

  const resolvedMoreItems: MoreMenuItem[] = isPlatformAdmin
    ? [
        ...baseMoreItems,
        {
          key: "admin",
          label: "Admin Portal",
          description: "Platform ops, credits, pilots & security",
          to: "/admin",
          icon: ShieldCheck,
        },
      ]
    : baseMoreItems;

  const isActive = (to: string): boolean =>
    location.pathname === to || location.pathname.startsWith(`${to}/`);

  const isMoreRouteActive = resolvedMoreItems.some((mi) => isActive(mi.to));

  return (
    <nav
      aria-label="Mobile navigation"
      className="z-30 flex w-full shrink-0 items-center justify-around border-t border-border bg-card/95 px-2 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.to);
        return (
          <Link
            key={item.key}
            to={item.to}
            aria-current={active ? "page" : undefined}
            className={`flex min-w-[60px] flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
              active ? "text-primary" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        );
      })}

      <Popover open={moreOpen} onOpenChange={setMoreOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-label="More navigation tabs"
            className={`flex min-w-[60px] cursor-pointer flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
              isMoreRouteActive || moreOpen
                ? "text-primary"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>More</span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="end"
          sideOffset={10}
          className="w-60 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground"
        >
          <p className="px-2.5 pt-1.5 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
            More
          </p>
          <div className="space-y-0.5">
            {resolvedMoreItems.map((mi) => {
              const Icon = mi.icon;
              const active = isActive(mi.to);
              return (
                <Link
                  key={mi.key}
                  to={mi.to}
                  onClick={() => setMoreOpen(false)}
                  className={`flex items-start gap-2.5 rounded-lg px-2.5 py-2 transition-colors ${
                    active ? "bg-accent text-accent-foreground" : "hover:bg-muted"
                  }`}
                >
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">{mi.label}</p>
                    <p className="text-[11px] text-muted-foreground">{mi.description}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
    </nav>
  );
}
