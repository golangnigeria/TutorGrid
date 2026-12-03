import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowRight, BookOpen, Compass, Layers, ShieldCheck, Users } from "lucide-react";
import { PublicFooter } from "@/components/public/PublicFooter";

const PRINCIPLES = [
  {
    icon: BookOpen,
    title: "Strictly Teaching & Learning",
    body: "TutorGrid is not a school payroll system, admissions portal, tutor CRM, or generic video-meeting wrapper. Partner schools keep their own operational systems while TutorGrid focuses 100% on lesson authoring, visual teaching, and interactive learning.",
  },
  {
    icon: Users,
    title: "Teacher Agency First",
    body: "Prepared lessons and live sessions are strictly separated. Teachers can adapt freely on the live whiteboard, invite learner collaboration in 6 controlled modes, and choose explicitly when to save live work back.",
  },
  {
    icon: Layers,
    title: "Pre-K through Grade 12 Respect",
    body: "From early literacy and syllable manipulatives to high-school calculus equations, syntax-highlighted code, and interactive STEM graphing — every surface adapts without childish visual clutter.",
  },
  {
    icon: ShieldCheck,
    title: "Standalone & Embeddable Architecture",
    body: "Built on one clean domain model with strict tenant boundaries so independent tutors, tutoring academies, and future EdTech partner integrations share the exact same reliable core engines.",
  },
];

export function AboutPage() {
  return (
    <div className="space-y-8 py-4 sm:py-6">
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/86 p-6 backdrop-blur-md sm:p-8"
      >
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D6C29F]/35 bg-[#D6C29F]/12 px-3 py-1 text-xs font-medium text-[#D6C29F]">
          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
          Our Mission
        </span>
        <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-[#F3F0E8] sm:text-4xl">
          One calm teaching workspace instead of four disconnected tabs.
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#A6B0A8] sm:text-base">
          Great teachers and tutors spend too much class time pasting links between video calls,
          generic whiteboards, slide decks, and third-party quiz apps. TutorGrid unites a real
          Lesson Studio, an educational Whiteboard Engine, a safe declarative Activity &amp; Game
          Engine, and LiveKit audio/video into a single focused studio.
        </p>
      </motion.section>

      <section className="grid gap-5 md:grid-cols-2">
        {PRINCIPLES.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-6 backdrop-blur-md"
            >
              <Icon className="h-5 w-5 text-[#8FAF94]" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-semibold text-[#F3F0E8]">
                {item.title}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#A6B0A8]">{item.body}</p>
            </div>
          );
        })}
      </section>

      <section className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-6 backdrop-blur-md sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F3F0E8]">
            Want to shape TutorGrid as a Founding Educator or Partner?
          </h2>
          <p className="mt-1 text-xs text-[#A6B0A8]">
            Reach out directly to our team for pilot access, tutoring center onboarding, or future
            embed API discussions.
          </p>
        </div>
        <Link
          to="/contact?type=founding_pilot"
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8]"
        >
          Talk to Our Team
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </section>

      <PublicFooter />
    </div>
  );
}
