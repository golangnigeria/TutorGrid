import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BookOpen,
  Gamepad2,
  LogIn,
  Mail,
  Menu,
  PenTool,
  ShieldCheck,
  Video,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { TutorGridMark } from "@/components/TutorGridLogo";

const NAV_LINKS = [
  { to: "/product", label: "Product" },
  { to: "/pricing", label: "Pricing" },
  { to: "/about", label: "About" },
  { to: "/security", label: "Security" },
  { to: "/contact", label: "Contact" },
];

/**
 * Unauthenticated floating pill header (Watermelon UI navigation-7 adapted for TutorGrid Circle).
 */
export function Navigation7() {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();

  return (
    <header className="relative z-30 w-full shrink-0 bg-transparent">
      <div className="mx-auto flex max-w-5xl items-center justify-center px-4 py-3 sm:px-6">
        <Popover open={isOpen} onOpenChange={setIsOpen}>
          <PopoverAnchor asChild>
            <div className="flex h-12 w-full items-center justify-between gap-3 rounded-full border border-[#F3F0E8]/14 bg-[#181F1A]/86 pr-2.5 pl-2.5 backdrop-blur-md">
              <div className="flex items-center gap-2">
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 rounded-full text-[#F3F0E8]/80 hover:bg-[#222B24] hover:text-[#F3F0E8]"
                  >
                    {isOpen ? (
                      <X className="size-4.5" />
                    ) : (
                      <Menu className="size-4.5" />
                    )}
                    <span className="sr-only">Toggle navigation menu</span>
                  </Button>
                </PopoverTrigger>

                <Link to="/" className="flex items-center gap-2.5">
                  <TutorGridMark className="h-8 w-8 shrink-0" />
                  <div className="leading-tight">
                    <span className="font-display block text-base font-semibold tracking-tight text-[#F3F0E8]">
                      TutorGrid Circle
                    </span>
                    <span className="hidden text-[10px] text-[#A6B0A8] sm:block">
                      Teaching &amp; Learning Studio
                    </span>
                  </div>
                </Link>
              </div>

              <nav
                aria-label="Company navigation"
                className="hidden items-center gap-1 md:flex"
              >
                {NAV_LINKS.map((item) => {
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      aria-current={active ? "page" : undefined}
                      className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "border border-[#8FAF94]/35 bg-[#8FAF94]/16 text-[#F3F0E8]"
                          : "text-[#A6B0A8] hover:bg-[#222B24] hover:text-[#F3F0E8]"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>

              <div className="flex items-center gap-2">
                <Link
                  to="/contact?type=founding_pilot"
                  className="hidden rounded-full border border-[#D6C29F]/30 bg-[#D6C29F]/10 px-3 py-1.5 text-xs font-medium text-[#D6C29F] transition-colors hover:bg-[#D6C29F]/18 lg:inline-flex"
                >
                  Founding Pilot
                </Link>
                <Link
                  to="/sign-in"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in
                </Link>
              </div>
            </div>
          </PopoverAnchor>

          <PopoverContent
            align="center"
            sideOffset={14}
            className={cn(
              "max-h-[75dvh] w-[calc(100vw-2rem)] max-w-4xl overflow-y-auto rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/95 p-0 text-[#F3F0E8] shadow-none ring-0 backdrop-blur-md",
            )}
          >
            <div className="grid grid-cols-1 divide-y divide-[#F3F0E8]/10 px-6 py-6 md:grid-cols-3 md:divide-x md:divide-y-0 md:px-7">
              <div className="pb-5 md:pr-5 md:pb-0">
                <p className="text-[11px] font-medium tracking-wider text-[#D6C29F] uppercase">
                  Core Engines
                </p>
                <ul className="mt-3 space-y-3 text-sm">
                  <li>
                    <Link
                      to="/product"
                      onClick={() => setIsOpen(false)}
                      className="flex items-start gap-2.5 rounded-xl p-1.5 transition-colors hover:bg-[#222B24]"
                    >
                      <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#8FAF94]" />
                      <div>
                        <p className="font-medium text-[#F3F0E8]">Lesson Studio</p>
                        <p className="text-xs text-[#A6B0A8]">
                          Versioned Pre-K–12 lessons, STEM blocks &amp; B2 attachments.
                        </p>
                      </div>
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/product"
                      onClick={() => setIsOpen(false)}
                      className="flex items-start gap-2.5 rounded-xl p-1.5 transition-colors hover:bg-[#222B24]"
                    >
                      <PenTool className="mt-0.5 h-4 w-4 shrink-0 text-[#8FAF94]" />
                      <div>
                        <p className="font-medium text-[#F3F0E8]">Whiteboard Engine</p>
                        <p className="text-xs text-[#A6B0A8]">
                          Multi-page Konva canvas, STEM tools &amp; live workspaces.
                        </p>
                      </div>
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="py-5 md:px-5 md:py-0">
                <p className="text-[11px] font-medium tracking-wider text-[#D6C29F] uppercase">
                  Live Delivery
                </p>
                <ul className="mt-3 space-y-3 text-sm">
                  <li>
                    <Link
                      to="/product"
                      onClick={() => setIsOpen(false)}
                      className="flex items-start gap-2.5 rounded-xl p-1.5 transition-colors hover:bg-[#222B24]"
                    >
                      <Gamepad2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8FAF94]" />
                      <div>
                        <p className="font-medium text-[#F3F0E8]">Activity &amp; Game Engine</p>
                        <p className="text-xs text-[#A6B0A8]">
                          5 safe game types, Mastery Summit, Team Battle &amp; Power-Ups.
                        </p>
                      </div>
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/product"
                      onClick={() => setIsOpen(false)}
                      className="flex items-start gap-2.5 rounded-xl p-1.5 transition-colors hover:bg-[#222B24]"
                    >
                      <Video className="mt-0.5 h-4 w-4 shrink-0 text-[#8FAF94]" />
                      <div>
                        <p className="font-medium text-[#F3F0E8]">Live Audio &amp; Video</p>
                        <p className="text-xs text-[#A6B0A8]">
                          LiveKit media integrated directly inside collaborative boards.
                        </p>
                      </div>
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="pt-5 md:pt-0 md:pl-5">
                <p className="text-[11px] font-medium tracking-wider text-[#D6C29F] uppercase">
                  Company
                </p>
                <ul className="mt-3 space-y-1.5 text-sm">
                  {NAV_LINKS.map((item) => (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        onClick={() => setIsOpen(false)}
                        className="flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-[#F3F0E8] transition-colors hover:bg-[#222B24]"
                      >
                        <span>{item.label}</span>
                        {item.to === "/security" && (
                          <ShieldCheck className="h-3.5 w-3.5 text-[#8FAF94]" />
                        )}
                        {item.to === "/contact" && (
                          <Mail className="h-3.5 w-3.5 text-[#D6C29F]" />
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </header>
  );
}
