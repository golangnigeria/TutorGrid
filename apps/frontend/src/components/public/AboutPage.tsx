import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowRight, BookOpen, Compass, Layers, ShieldCheck, Users } from "lucide-react";
import { PublicFooter } from "@/components/public/PublicFooter";

const PRINCIPLES = [
  {
    icon: BookOpen,
    title: "Strictly Teaching & Learning",
    body: "TutorGrid is not a school payroll system, admissions portal, tutor CRM, or generic meeting clone. Partner organizations keep their own operational systems while TutorGrid focuses 100% on lesson authoring, visual teaching, and interactive learning.",
  },
  {
    icon: Users,
    title: "Teacher Agency First",
    body: "Prepared lessons and live classroom sessions are strictly separated. Teachers can adapt freely on the live whiteboard, invite learner collaboration in 6 controlled modes, and choose explicitly when to save live work back.",
  },
  {
    icon: Layers,
    title: "Pre-K through Grade 12 Respect",
    body: "From early literacy and syllable manipulatives to high-school calculus equations, syntax-highlighted code, and interactive STEM graphing, every surface adapts without childish visual clutter.",
  },
  {
    icon: ShieldCheck,
    title: "Standalone & Embeddable Architecture",
    body: "Built on one clean domain model with strict tenant boundaries so independent tutors, tutoring academies, and future EdTech partner integrations share the exact same reliable core engines.",
  },
];

export function AboutPage() {
  return (
    <div className="tg-grid-bg">
      <div className="mx-auto max-w-6xl space-y-12 px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-3xl"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ochre/12 px-3 py-1 text-xs font-semibold text-ochre">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            Our Mission
          </span>
          <h1 className="mt-4 font-display text-4xl font-extrabold tracking-[-0.03em] text-foreground sm:text-5xl">
            One calm teaching studio instead of four disconnected tabs.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Great teachers and tutors spend too much class time pasting links between video calls,
            generic whiteboards, slide decks, and third-party quiz apps. TutorGrid unites a real
            Lesson Studio, an educational Whiteboard Engine, a safe declarative Activity &amp; Game
            Engine, and LiveKit audio/video into a single focused workspace.
          </p>
        </motion.section>

        <section className="grid gap-6 md:grid-cols-2">
          {PRINCIPLES.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="tg-card rounded-2xl p-6 sm:p-7">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-4 font-display text-lg font-bold text-foreground">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
              </div>
            );
          })}
        </section>

        <section className="tg-card flex flex-col items-start justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-center sm:p-7">
          <div>
            <h2 className="font-display text-xl font-bold text-foreground">
              Want to shape TutorGrid as a Founding Educator or Partner?
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Reach out directly to our team for pilot access, tutoring center onboarding, or future
              embed API discussions.
            </p>
          </div>
          <Link
            to="/contact?type=founding_pilot"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-92"
          >
            Talk to Our Team
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      </div>

      <PublicFooter />
    </div>
  );
}
