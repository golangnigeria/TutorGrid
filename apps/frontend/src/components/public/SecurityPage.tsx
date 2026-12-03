import { Link } from "react-router-dom";
import { motion } from "motion/react";
import {
  Database,
  FileWarning,
  KeyRound,
  Lock,
  Server,
  ShieldCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public/PublicFooter";

const CONTROLS = [
  {
    icon: Database,
    title: "Enforced Database Row-Level Security",
    body: "Every tenant-scoped table runs under enforced database Row-Level Security using a restricted application role. Tenant context is derived exclusively server-side from verified memberships, never from client-supplied headers.",
  },
  {
    icon: KeyRound,
    title: "Passwordless OAuth & Short-Lived Tokens",
    body: "Authentication runs on Google and GitHub OAuth via HttpOnly session cookies (no password database to leak). Live audio/video and real-time collaboration tokens are short-lived, room-scoped, and minted strictly by our backend.",
  },
  {
    icon: FileWarning,
    title: "Private Cloud Storage + Automated Malware Gate",
    body: "Reference PDFs, slides, and images upload directly via short-lived presigned URLs to private encrypted cloud storage, undergo file-signature validation, and pass through automated malware scanning workers with a fail-closed learner download gate.",
  },
  {
    icon: Lock,
    title: "Zero Arbitrary Code in Learner Browsers",
    body: "TutorGrid's Activity & Game Engine executes only controlled, schema-validated declarative components. Teachers never upload arbitrary HTML/JavaScript to run inside learner browsers, and math equations render strictly with untrusted markup disabled.",
  },
  {
    icon: Server,
    title: "Immutable Versions & Audit Trails",
    body: "Published lesson, whiteboard, and activity snapshots cannot be mutated or deleted by the application role. Platform operator actions and workspace billing credit ledger entries are strictly append-only.",
  },
  {
    icon: ShieldCheck,
    title: "Signed Payment Webhooks",
    body: "Billing webhooks are validated using constant-time HMAC-SHA256 verification over timestamped raw bodies with a 300-second replay window and database-enforced idempotency.",
  },
];

export function SecurityPage() {
  return (
    <div className="tg-grid-bg">
      <div className="mx-auto max-w-6xl space-y-12 px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-3xl"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Defense-in-Depth Architecture
          </span>
          <h1 className="mt-4 font-display text-4xl font-extrabold tracking-[-0.03em] text-foreground sm:text-5xl">
            Built for tenant isolation and classroom safety from day one.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Classrooms involve teachers, young learners, and private curriculum materials. Security
            on TutorGrid is enforced at the database, API, storage, and runtime boundaries, never
            as frontend-only checks.
          </p>
        </motion.section>

        <section className="grid gap-6 md:grid-cols-2">
          {CONTROLS.map((ctrl) => {
            const Icon = ctrl.icon;
            return (
              <div key={ctrl.title} className="tg-card rounded-2xl p-6 sm:p-7">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-ochre/12 text-ochre">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-4 font-display text-lg font-bold text-foreground">
                  {ctrl.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{ctrl.body}</p>
              </div>
            );
          })}
        </section>

        <section className="tg-card flex flex-col items-start justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-center sm:p-7">
          <div>
            <h2 className="font-display text-xl font-bold text-foreground">
              Security questionnaire or vulnerability report?
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Contact our engineering team directly via our monitored inquiry inbox.
            </p>
          </div>
          <Link
            to="/contact?type=general"
            className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-border bg-background px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-muted"
          >
            Contact Security Team
          </Link>
        </section>
      </div>

      <PublicFooter />
    </div>
  );
}
