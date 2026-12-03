import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { FileText, Shield } from "lucide-react";
import { PublicFooter } from "@/components/public/PublicFooter";

interface LegalPageProps {
  mode: "privacy" | "terms";
}

export function LegalPage({ mode }: LegalPageProps) {
  const isPrivacy = mode === "privacy";

  return (
    <div className="tg-grid-bg">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <motion.article
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="tg-card rounded-2xl p-6 sm:p-8"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
            {isPrivacy ? (
              <Shield className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            ) : (
              <FileText className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            )}
            TutorGrid Legal · Updated December 2026
          </span>
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-[-0.03em] text-foreground">
            {isPrivacy ? "Privacy Policy" : "Terms of Service"}
          </h1>

          {isPrivacy ? (
            <div className="mt-7 space-y-6 text-sm leading-relaxed text-muted-foreground">
              <section>
                <h2 className="font-display text-base font-bold text-foreground">
                  1. Information We Collect
                </h2>
                <p className="mt-1.5">
                  TutorGrid authenticates users via Google and GitHub OAuth (we do not store account
                  passwords). We store your name, email address, workspace memberships, authored
                  lessons, whiteboards, activities, classroom participation results, and uploaded
                  reference files solely to operate your teaching workspace.
                </p>
              </section>
              <section>
                <h2 className="font-display text-base font-bold text-foreground">
                  2. Tenant Isolation &amp; Storage Security
                </h2>
                <p className="mt-1.5">
                  All workspace content is isolated at the database layer using strict Row-Level
                  Security. Uploaded reference materials are stored privately in encrypted cloud
                  storage and scanned for malware automatically before learner downloads are
                  permitted.
                </p>
              </section>
              <section>
                <h2 className="font-display text-base font-bold text-foreground">
                  3. Real-Time Media &amp; Billing Providers
                </h2>
                <p className="mt-1.5">
                  Live classroom audio/video streams are routed over encrypted real-time media
                  channels using short-lived backend-issued tokens. Optional live teaching credit
                  purchases are processed through our secure checkout provider; TutorGrid stores
                  checkout status and credit ledger records but never stores raw payment card
                  numbers.
                </p>
              </section>
              <section>
                <h2 className="font-display text-base font-bold text-foreground">
                  4. Contact &amp; Data Requests
                </h2>
                <p className="mt-1.5">
                  To request data export, deletion, or privacy documentation for your school or
                  tutoring organization, submit a request via our{" "}
                  <Link to="/contact?type=general" className="font-medium text-primary underline">
                    Contact page
                  </Link>
                  .
                </p>
              </section>
            </div>
          ) : (
            <div className="mt-7 space-y-6 text-sm leading-relaxed text-muted-foreground">
              <section>
                <h2 className="font-display text-base font-bold text-foreground">
                  1. Platform Scope &amp; Content Ownership
                </h2>
                <p className="mt-1.5">
                  Educators and organizations retain full ownership of the lessons, whiteboards,
                  activities, and reference materials they author or upload to TutorGrid. You grant
                  TutorGrid permission solely to host, render, scan, and deliver your content to
                  your authorized workspace members and learners.
                </p>
              </section>
              <section>
                <h2 className="font-display text-base font-bold text-foreground">
                  2. Acceptable Classroom Use
                </h2>
                <p className="mt-1.5">
                  Workspaces may not upload malicious files, attempt to bypass tenant isolation,
                  share unlawful material, or abuse live media infrastructure. TutorGrid platform
                  operators may suspend workspaces that violate safety rules, with all enforcement
                  actions recorded in an immutable audit log.
                </p>
              </section>
              <section>
                <h2 className="font-display text-base font-bold text-foreground">
                  3. Live Teaching Credits &amp; Payments
                </h2>
                <p className="mt-1.5">
                  Lesson authoring and starter allowances are provided free of charge. Purchased
                  live teaching credit packs and Center Passes are fulfilled upon verified payment
                  through secure checkout and credited to your workspace&apos;s append-only credit
                  ledger.
                </p>
              </section>
              <section>
                <h2 className="font-display text-base font-bold text-foreground">4. Questions</h2>
                <p className="mt-1.5">
                  Questions about these terms or institutional agreements? Reach us anytime on the{" "}
                  <Link to="/contact" className="font-medium text-primary underline">
                    Contact page
                  </Link>
                  .
                </p>
              </section>
            </div>
          )}
        </motion.article>
      </div>

      <PublicFooter />
    </div>
  );
}
