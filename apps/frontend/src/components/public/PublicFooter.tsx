import { Link } from "react-router-dom";
import { TutorGridLockup } from "@/components/TutorGridLogo";

export function PublicFooter() {
  return (
    <footer className="mt-12 rounded-2xl border border-[#F3F0E8]/12 bg-[#181F1A]/82 px-5 py-7 backdrop-blur-md sm:px-7">
      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,0.8fr))]">
        <div>
          <TutorGridLockup />
          <p className="mt-3 max-w-xs text-xs leading-relaxed text-[#A6B0A8]">
            Lesson Studio, Educational Whiteboard, 5-Type Activity &amp; Game Engine, and Live
            Audio/Video delivery in one tenant-isolated teaching workspace.
          </p>
          <p className="mt-3 text-[11px] text-[#7E8A80]">
            Pre-K through Grade 12 · Author Free Forever · Zero Per-Seat Tax
          </p>
        </div>

        <div>
          <p className="text-[11px] font-semibold tracking-wider text-[#D6C29F] uppercase">
            Platform
          </p>
          <ul className="mt-3 space-y-2 text-xs text-[#A6B0A8]">
            <li>
              <Link to="/product" className="transition-colors hover:text-[#F3F0E8]">
                Core Engines
              </Link>
            </li>
            <li>
              <Link to="/pricing" className="transition-colors hover:text-[#F3F0E8]">
                Pricing &amp; Live Credits
              </Link>
            </li>
            <li>
              <Link to="/security" className="transition-colors hover:text-[#F3F0E8]">
                Security &amp; Isolation
              </Link>
            </li>
            <li>
              <Link to="/sign-in" className="transition-colors hover:text-[#F3F0E8]">
                Sign in to Workspace
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-semibold tracking-wider text-[#D6C29F] uppercase">
            Company
          </p>
          <ul className="mt-3 space-y-2 text-xs text-[#A6B0A8]">
            <li>
              <Link to="/about" className="transition-colors hover:text-[#F3F0E8]">
                About TutorGrid
              </Link>
            </li>
            <li>
              <Link
                to="/contact?type=founding_pilot"
                className="transition-colors hover:text-[#F3F0E8]"
              >
                Founding Educator Pilot
              </Link>
            </li>
            <li>
              <Link
                to="/contact?type=school_center"
                className="transition-colors hover:text-[#F3F0E8]"
              >
                Tutoring Centers &amp; Schools
              </Link>
            </li>
            <li>
              <Link to="/contact" className="transition-colors hover:text-[#F3F0E8]">
                Contact Us
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-semibold tracking-wider text-[#D6C29F] uppercase">
            Trust &amp; Legal
          </p>
          <ul className="mt-3 space-y-2 text-xs text-[#A6B0A8]">
            <li>
              <Link to="/privacy" className="transition-colors hover:text-[#F3F0E8]">
                Privacy Policy
              </Link>
            </li>
            <li>
              <Link to="/terms" className="transition-colors hover:text-[#F3F0E8]">
                Terms of Service
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-7 flex flex-col items-start justify-between gap-2 border-t border-[#F3F0E8]/10 pt-4 text-[11px] text-[#7E8A80] sm:flex-row sm:items-center">
        <span>© {new Date().getFullYear()} TutorGrid. Built strictly for teaching and learning.</span>
        <span>Payments &amp; local multi-currency checkout powered by Bachs.</span>
      </div>
    </footer>
  );
}
