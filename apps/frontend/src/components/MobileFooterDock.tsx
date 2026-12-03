import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion } from "motion/react";
import {
  BookOpen,
  FolderOpen,
  Gamepad2,
  Home,
  Layers,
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
  icon: typeof Home;
}

interface MoreMenuItem {
  key: string;
  label: string;
  description: string;
  to: string;
  icon: typeof Home;
}

const unauthenticatedItems: DockItem[] = [
  { key: "home", label: "Home", to: "/", icon: Home },
  { key: "engines", label: "Engines", to: "/#engines", icon: Layers },
];

export function MobileFooterDock({
  isAuthenticated,
  activeRole,
  isPlatformAdmin = false,
}: MobileFooterDockProps) {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  const canAccessStudio =
    activeRole === "teacher" ||
    activeRole === "org_admin" ||
    activeRole === "platform_admin";

  const authenticatedItems: DockItem[] = canAccessStudio
    ? [
        { key: "home", label: "Home", to: "/", icon: Home },
        { key: "dashboard", label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
        { key: "lessons", label: "Lessons", to: "/lessons", icon: BookOpen },
      ]
    : [
        { key: "home", label: "Home", to: "/", icon: Home },
        { key: "dashboard", label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
      ];

  const moreItems: MoreMenuItem[] = canAccessStudio
    ? [
        {
          key: "activities",
          label: "Activities",
          description: "Interactive games & live arenas",
          to: "/activities",
          icon: Gamepad2,
        },
        {
          key: "boards",
          label: "Boards",
          description: "Whiteboards & live teaching sessions",
          to: "/boards",
          icon: PenTool,
        },
        {
          key: "resources",
          label: "Resources",
          description: "Reference PDFs, slides & images",
          to: "/resources",
          icon: FolderOpen,
        },
        {
          key: "settings",
          label: "Settings",
          description: "Workspace, members & account",
          to: "/settings",
          icon: Settings,
        },
      ]
    : [
        {
          key: "activities",
          label: "Activities",
          description: "Join live games with a code",
          to: "/activities",
          icon: Gamepad2,
        },
        {
          key: "boards",
          label: "Boards",
          description: "Shared & live whiteboards",
          to: "/boards",
          icon: PenTool,
        },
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
        ...moreItems,
        {
          key: "admin",
          label: "Admin Portal",
          description: "Platform ops, credits, pilots & security",
          to: "/admin",
          icon: ShieldCheck,
        },
      ]
    : moreItems;

  const items = isAuthenticated ? authenticatedItems : unauthenticatedItems;

  const isActive = (item: DockItem): boolean => {
    if (item.to === "/#engines") {
      return location.pathname === "/" && location.hash === "#engines";
    }
    if (item.to === "/") {
      return location.pathname === "/" && location.hash !== "#engines";
    }
    if (item.to === "/lessons") {
      return location.pathname === "/lessons" || location.pathname.startsWith("/lessons/");
    }
    return location.pathname === item.to;
  };

  const isMoreRouteActive =
    isAuthenticated &&
    resolvedMoreItems.some(
      (mi) => location.pathname === mi.to || location.pathname.startsWith(`${mi.to}/`),
    );

  return (
    <nav
      aria-label="Primary bottom navigation"
      className="relative z-30 flex w-full shrink-0 justify-center bg-transparent px-4 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center gap-1 rounded-full border border-[#F3F0E8]/14 bg-[#181F1A]/88 p-1 backdrop-blur-md">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(item);

          return (
            <Link
              key={item.key}
              to={item.to}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-w-[74px] flex-col items-center justify-center gap-0.5 rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors sm:min-w-[86px] sm:px-3.5 ${
                active ? "text-[#F3F0E8]" : "text-[#A6B0A8] hover:text-[#F3F0E8]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-footer-dock-active"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="absolute inset-0 -z-10 rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/18"
                />
              )}
              <Icon
                className={`h-4 w-4 ${active ? "text-[#8FAF94]" : ""}`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </Link>
          );
        })}

        {isAuthenticated && (
          <Popover open={moreOpen} onOpenChange={setMoreOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-expanded={moreOpen}
                aria-label="More navigation tabs"
                className={`relative flex min-w-[74px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors sm:min-w-[86px] sm:px-3.5 ${
                  isMoreRouteActive || moreOpen
                    ? "text-[#F3F0E8]"
                    : "text-[#A6B0A8] hover:text-[#F3F0E8]"
                }`}
              >
                {isMoreRouteActive && (
                  <motion.span
                    layoutId="mobile-footer-dock-active"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 -z-10 rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/18"
                  />
                )}
                <MoreHorizontal
                  className={`h-4 w-4 ${isMoreRouteActive || moreOpen ? "text-[#8FAF94]" : ""}`}
                  aria-hidden="true"
                />
                <span>More</span>
              </button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="end"
              sideOffset={12}
              className="w-60 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/95 p-1.5 text-[#F3F0E8] shadow-none backdrop-blur-md"
            >
              <p className="px-2.5 pt-1.5 pb-1 text-[10px] font-semibold tracking-wider text-[#7E8A80] uppercase">
                More
              </p>
              <div className="space-y-0.5">
                {resolvedMoreItems.map((mi) => {
                  const Icon = mi.icon;
                  const active =
                    location.pathname === mi.to || location.pathname.startsWith(`${mi.to}/`);
                  return (
                    <Link
                      key={mi.key}
                      to={mi.to}
                      onClick={() => setMoreOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors ${
                        active
                          ? "bg-[#8FAF94]/16 text-[#F3F0E8]"
                          : "text-[#E3E1D8] hover:bg-[#222B24]"
                      }`}
                    >
                      <span
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                          active
                            ? "border-[#8FAF94]/40 bg-[#8FAF94]/15 text-[#8FAF94]"
                            : "border-[#F3F0E8]/10 bg-[#101411]/70 text-[#A6B0A8]"
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#F3F0E8]">{mi.label}</p>
                        <p className="truncate text-[11px] text-[#A6B0A8]">{mi.description}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </PopoverContent>
          </Popover>
        )}
      </div>
    </nav>
  );
}
