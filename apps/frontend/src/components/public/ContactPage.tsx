import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import { CheckCircle2, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { AuthApiError } from "@/lib/auth";
import { submitPublicContact, type InquiryType } from "@/lib/admin";
import { PublicFooter } from "@/components/public/PublicFooter";

const INQUIRY_OPTIONS: Array<{ value: InquiryType; label: string; hint: string }> = [
  {
    value: "founding_pilot",
    label: "Founding Educator Pilot",
    hint: "Request bonus live teaching hours & Founding Member rate lock",
  },
  {
    value: "school_center",
    label: "Tutoring Center / School",
    hint: "Team onboarding, pooled live credits, or Center Pass setup",
  },
  {
    value: "partner_embed",
    label: "EdTech Partner / Embed API",
    hint: "Early discussions for embedding TutorGrid engines",
  },
  {
    value: "general",
    label: "General Inquiry & Support",
    hint: "Questions, feedback, or security inquiries",
  },
];

function resolveInitialType(param: string | null): InquiryType {
  if (
    param === "founding_pilot" ||
    param === "school_center" ||
    param === "partner_embed" ||
    param === "general"
  ) {
    return param;
  }
  return "founding_pilot";
}

export function ContactPage() {
  const [searchParams] = useSearchParams();
  const [inquiryType, setInquiryType] = useState<InquiryType>(() =>
    resolveInitialType(searchParams.get("type")),
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await submitPublicContact({
        inquiry_type: inquiryType,
        name,
        email,
        organization,
        role_title: roleTitle,
        subject,
        message,
      });
      setSubmittedId(res.inquiry.id);
      toast.success("Inquiry received", { description: res.message });
    } catch (err) {
      const msg =
        err instanceof AuthApiError
          ? err.message
          : "Unable to submit your inquiry right now. Please try again.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="tg-grid-bg">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="tg-card rounded-2xl p-6 sm:p-8"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ochre/12 px-3 py-1 text-xs font-semibold text-ochre">
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            Contact &amp; Founding Pilot
          </span>
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-[-0.03em] text-foreground sm:text-4xl">
            Talk directly with the TutorGrid team.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Apply for the Founding Educator &amp; Center Pilot, discuss team live credit packs, or
            ask a question. Every submission goes straight into our operator inbox.
          </p>

          {submittedId ? (
            <div className="mt-6 rounded-xl border border-primary/35 bg-accent/50 p-6">
              <div className="flex items-center gap-2.5 text-primary">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold text-foreground">
                  We received your message
                </h2>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Thank you, <strong className="text-foreground">{name}</strong>. Your inquiry has
                been recorded under reference{" "}
                <code className="rounded bg-card px-1.5 py-0.5 font-mono text-xs text-primary border border-border">
                  {submittedId}
                </code>{" "}
                and our team will respond to <strong className="text-foreground">{email}</strong>{" "}
                shortly.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSubmittedId(null);
                  setSubject("");
                  setMessage("");
                }}
                className="mt-4 inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted"
              >
                Send Another Message
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="mt-7 space-y-5">
              <div>
                <label className="block text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Inquiry Type
                </label>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                  {INQUIRY_OPTIONS.map((opt) => {
                    const selected = inquiryType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setInquiryType(opt.value)}
                        className={`cursor-pointer rounded-xl border p-3.5 text-left transition-colors ${
                          selected
                            ? "border-primary bg-accent/60 text-foreground"
                            : "border-border bg-background text-muted-foreground hover:bg-muted/60"
                        }`}
                      >
                        <p className="text-sm font-semibold text-foreground">{opt.label}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{opt.hint}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-name" className="block text-sm font-medium text-foreground">
                    Full Name *
                  </label>
                  <input
                    id="contact-name"
                    required
                    minLength={2}
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ada Okafor"
                    className="mt-1.5 h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="block text-sm font-medium text-foreground">
                    Email Address *
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    maxLength={180}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ada@school.edu"
                    className="mt-1.5 h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-org" className="block text-sm font-medium text-foreground">
                    School / Tutoring Center (Optional)
                  </label>
                  <input
                    id="contact-org"
                    maxLength={160}
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="Bright Oaks Tutoring"
                    className="mt-1.5 h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="contact-role" className="block text-sm font-medium text-foreground">
                    Your Role (Optional)
                  </label>
                  <input
                    id="contact-role"
                    maxLength={120}
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="Math Tutor / Center Director"
                    className="mt-1.5 h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="contact-subject" className="block text-sm font-medium text-foreground">
                  Subject *
                </label>
                <input
                  id="contact-subject"
                  required
                  minLength={3}
                  maxLength={160}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Founding Pilot application for 15 weekly STEM classes"
                  className="mt-1.5 h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-sm font-medium text-foreground">
                  Message *
                </label>
                <textarea
                  id="contact-message"
                  required
                  rows={5}
                  minLength={10}
                  maxLength={4000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us about your learners, subjects, weekly live teaching hours, or how we can help..."
                  className="mt-1.5 w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                />
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
                >
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-92 disabled:opacity-60"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {submitting ? "Sending..." : "Submit Inquiry"}
              </button>
            </form>
          )}
        </motion.section>
      </div>

      <PublicFooter />
    </div>
  );
}
