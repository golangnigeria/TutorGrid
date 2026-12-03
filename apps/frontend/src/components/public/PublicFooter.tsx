import { Link } from "react-router-dom";
import { TutorGridLockup } from "@/components/TutorGridLogo";

export function PublicFooter() {
  return (
    <footer className="mt-16 border-t border-border bg-card">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,0.85fr))]">
          <div>
            <TutorGridLockup />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
              Lesson Studio, Collaborative Whiteboard, Interactive Educational Games, and Live
              Audio/Video, unified in one focused Pre-K–12 teaching workspace.
            </p>
            <p className="mt-4 font-mono text-xs text-muted-foreground">
              Author Free Forever · Zero Per-Seat Tax
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold tracking-wider text-foreground uppercase">
              Product
            </p>
            <ul className="mt-3.5 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link to="/product" className="transition-colors hover:text-foreground">
                  Core Engines
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="transition-colors hover:text-foreground">
                  Pricing &amp; Live Credits
                </Link>
              </li>
              <li>
                <Link to="/sign-in" className="transition-colors hover:text-foreground">
                  Sign in
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold tracking-wider text-foreground uppercase">
              Company
            </p>
            <ul className="mt-3.5 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link to="/about" className="transition-colors hover:text-foreground">
                  About TutorGrid
                </Link>
              </li>
              <li>
                <Link
                  to="/contact?type=founding_pilot"
                  className="transition-colors hover:text-foreground"
                >
                  Founding Educator Pilot
                </Link>
              </li>
              <li>
                <Link
                  to="/contact?type=school_center"
                  className="transition-colors hover:text-foreground"
                >
                  Tutoring Centers &amp; Schools
                </Link>
              </li>
              <li>
                <Link to="/contact" className="transition-colors hover:text-foreground">
                  Contact Us
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold tracking-wider text-foreground uppercase">
              Legal
            </p>
            <ul className="mt-3.5 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link to="/security" className="transition-colors hover:text-foreground">
                  Security &amp; Safety
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="transition-colors hover:text-foreground">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms" className="transition-colors hover:text-foreground">
                  Terms of Service
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <span>© {new Date().getFullYear()} TutorGrid. Built strictly for teaching and learning.</span>
          <span>Global &amp; local multi-currency checkout powered by Bachs.</span>
        </div>
      </div>
    </footer>
  );
}
