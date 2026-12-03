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
    title: "PostgreSQL FORCE Row-Level Security",
    body: "Every tenant-scoped table runs under PostgreSQL FORCE ROW LEVEL SECURITY using a non-owner, NOBYPASSRLS application role. Tenant context is derived exclusively server-side from verified memberships — never from client-supplied headers.",
  },
  {
    icon: KeyRound,
    title: "Passwordless OAuth & Short-Lived Tokens",
    body: "Authentication runs on Google and GitHub OAuth via HttpOnly session cookies (no password database to leak). LiveKit WebRTC and Centrifugo realtime tokens are short-lived, room-scoped, and minted strictly by the Go backend.",
  },
  {
    icon: FileWarning,
    title: "Backblaze B2 + Cloudmersive Malware Gate",
    body: "Reference PDFs, slides, and images upload directly via short-lived presigned URLs to private Backblaze B2 storage, undergo magic-byte validation, and pass through Cloudmersive Virus Scan workers with a fail-closed learner download gate.",
  },
  {
    icon: Lock,
    title: "Zero Arbitrary Code in Learner Browsers",
    body: "TutorGrid's Activity & Game Engine executes only controlled, schema-validated declarative components. Teachers never upload arbitrary HTML/JavaScript to run inside learner browsers, and KaTeX renders strictly with trust disabled.",
  },
  {
    icon: Server,
    title: "Immutable Versions & Audit Trails",
    body: "Published lesson, whiteboard, and activity snapshots cannot be mutated or deleted by the application role. Platform operator actions and Bachs billing credit ledger entries are strictly append-only.",
  },
  {
    icon: ShieldCheck,
    title: "Signed Payment Webhooks",
    body: "Bachs.io billing webhooks are validated using constant-time HMAC-SHA256 verification over timestamped raw bodies with a 300-second replay window and database-enforced idempotency.",
  },
];

export function SecurityPage() {
  return (
    <div className="space-y-8 py-4 sm:py-6">
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/86 p-6 backdrop-blur-md sm:p-8"
      >
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8FAF94]/35 bg-[#8FAF94]/12 px-3 py-1 text-xs font-medium text-[#8FAF94]">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Defense-in-Depth Architecture
        </span>
        <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-[#F3F0E8] sm:text-4xl">
          Built for tenant isolation and classroom safety from day one.
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#A6B0A8] sm:text-base">
          Classrooms involve teachers, young learners, and private curriculum materials. Security on
          TutorGrid is enforced at the database, API, storage, and runtime boundaries — never as
          frontend-only checks.
        </p>
      </motion.section>

      <section className="grid gap-5 md:grid-cols-2">
        {CONTROLS.map((ctrl) => {
          const Icon = ctrl.icon;
          return (
            <div
              key={ctrl.title}
              className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-6 backdrop-blur-md"
            >
              <Icon className="h-5 w-5 text-[#D6C29F]" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-semibold text-[#F3F0E8]">
                {ctrl.title}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#A6B0A8]">{ctrl.body}</p>
            </div>
          );
        })}
      </section>

      <section className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-6 backdrop-blur-md sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F3F0E8]">
            Security questionnaire or vulnerability report?
          </h2>
          <p className="mt-1 text-xs text-[#A6B0A8]">
            Contact our engineering team directly via our encrypted inquiry inbox.
          </p>
        </div>
        <Link
          to="/contact?type=general"
          className="inline-flex min-h-10 shrink-0 items-center rounded-xl border border-[#F3F0E8]/18 bg-[#222B24] px-4 py-2 text-xs font-medium text-[#F3F0E8] transition-colors hover:border-[#D6C29F]/45"
        >
          Contact Security Team
        </Link>
      </section>

      <PublicFooter />
    </div>
  );
}
