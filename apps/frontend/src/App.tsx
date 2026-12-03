import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { MotionConfig, motion } from "motion/react";
import { Toaster, toast } from "sonner";
import {
  AuthApiError,
  acceptInvitation,
  fetchMe,
  signOut,
  startOAuthSignIn,
  type MeResponse,
} from "@/lib/auth";
import { Navigation7 } from "@/components/ui/navigation-7";
import { AuthenticatedHeader } from "@/components/AuthenticatedHeader";
import { MobileFooterDock } from "@/components/MobileFooterDock";
import { Hero34 } from "@/components/ui/hero-34";
import { AuthenticatedHomeView } from "@/components/AuthenticatedHomeView";
import { TutorGridLockup } from "@/components/TutorGridLogo";
import { OnboardingView } from "@/components/OnboardingView";
import { WorkspaceView } from "@/components/WorkspaceView";
import { SettingsView } from "@/components/SettingsView";
import { ResourcesView } from "@/components/ResourcesView";
import { LessonsLibraryView } from "@/components/LessonsLibraryView";
import { LessonStudioView } from "@/components/studio/LessonStudioView";
import { BoardsLibraryView } from "@/components/BoardsLibraryView";
import { WhiteboardStudioView } from "@/components/whiteboard/WhiteboardStudioView";
import { ActivitiesLibraryView } from "@/components/activities/ActivitiesLibraryView";
import { ActivityBuilderView } from "@/components/activities/ActivityBuilderView";
import { LiveActivityArenaView } from "@/components/activities/LiveActivityArenaView";
import { ProductPage } from "@/components/public/ProductPage";
import { PricingPage } from "@/components/public/PricingPage";
import { AboutPage } from "@/components/public/AboutPage";
import { SecurityPage } from "@/components/public/SecurityPage";
import { ContactPage } from "@/components/public/ContactPage";
import { LegalPage } from "@/components/public/LegalPage";
import { AdminPortalView } from "@/components/admin/AdminPortalView";
import "./index.css";

const PENDING_INVITE_STORAGE_KEY = "tg_pending_invite_token";

type SessionState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "authenticated"; me: MeResponse }
  | { status: "error"; message: string };

interface SignInPageProps {
  session: SessionState;
}

function SignInPage({ session }: SignInPageProps) {
  const [searchParams] = useSearchParams();
  const [pendingProvider, setPendingProvider] = useState<"google" | "github" | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(() => searchParams.get("error"));
  const nextPath = searchParams.get("next") ?? "/dashboard";

  if (session.status === "authenticated") {
    return <Navigate to={nextPath.startsWith("/") ? nextPath : "/dashboard"} replace />;
  }

  const handleOAuth = async (provider: "google" | "github") => {
    setPendingProvider(provider);
    setOauthError(null);
    try {
      const url = await startOAuthSignIn(provider, nextPath);
      window.location.assign(url);
    } catch (err) {
      setPendingProvider(null);
      setOauthError(
        err instanceof AuthApiError ? err.message : `Unable to start ${provider} sign-in.`,
      );
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 30 }}
      aria-labelledby="sign-in-heading"
      className="mx-auto my-6 max-w-md rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-7 backdrop-blur-md sm:p-8"
    >
      <div className="flex justify-center">
        <TutorGridLockup />
      </div>

      <h1
        id="sign-in-heading"
        className="mt-4 text-center font-display text-2xl font-semibold tracking-tight text-[#F3F0E8]"
      >
        Sign in to TutorGrid Circle
      </h1>
      <p className="mt-2 text-center text-sm leading-relaxed text-[#A6B0A8]">
        Continue with Google or GitHub to access your teaching spaces, lessons, and live classrooms.
      </p>

      {oauthError && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-[#D97373]/40 bg-[#101411]/85 px-3.5 py-2.5 text-sm text-[#F4C2C2]"
        >
          {oauthError}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-3">
        <motion.button
          whileTap={{ scale: 0.985 }}
          type="button"
          disabled={pendingProvider !== null}
          onClick={() => void handleOAuth("google")}
          className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-[#8FAF94] px-4 py-2.5 text-sm font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6C29F]"
        >
          {pendingProvider === "google"
            ? "Redirecting to Google..."
            : "Continue with Google"}
        </motion.button>

        <motion.button
          whileTap={{ scale: 0.985 }}
          type="button"
          disabled={pendingProvider !== null}
          onClick={() => void handleOAuth("github")}
          className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-[#F3F0E8]/18 bg-[#222B24] px-4 py-2.5 text-sm font-medium text-[#F3F0E8] transition-colors hover:border-[#D6C29F]/45 hover:bg-[#2C3329] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6C29F]"
        >
          {pendingProvider === "github"
            ? "Redirecting to GitHub..."
            : "Continue with GitHub"}
        </motion.button>
      </div>
    </motion.section>
  );
}

interface InviteAcceptPageProps {
  session: SessionState;
  onRefreshMe: () => Promise<void>;
}

function InviteAcceptPage({ session, onRefreshMe }: InviteAcceptPageProps) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token") ?? "";
  const [pendingProvider, setPendingProvider] = useState<"google" | "github" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const attemptedRef = useRef(false);

  useEffect(() => {
    if (session.status !== "authenticated" || !token || attemptedRef.current) {
      return;
    }
    attemptedRef.current = true;
    sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    void (async () => {
      try {
        const res = await acceptInvitation(token);
        await onRefreshMe();
        toast.success(`Joined ${res.membership.tenant_name}`, {
          description: `You are now active as ${res.membership.role}.`,
        });
        navigate("/dashboard", { replace: true });
      } catch (err) {
        setErrorMessage(
          err instanceof AuthApiError ? err.message : "Unable to accept invitation.",
        );
      }
    })();
  }, [session.status, token, onRefreshMe, navigate]);

  if (!token) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/86 p-6 text-center backdrop-blur-md">
        <h1 className="font-display text-xl font-semibold text-[#F3F0E8]">
          Invalid Invitation Link
        </h1>
        <p className="mt-2 text-sm text-[#A6B0A8]">
          This invitation link is missing its token. Please open the full link from your email.
        </p>
        <Link
          to="/dashboard"
          className="mt-5 inline-flex min-h-10 items-center justify-center rounded-xl bg-[#8FAF94] px-4 py-2 text-sm font-semibold text-[#101411]"
        >
          Go to Dashboard
        </Link>
      </div>
    );
  }

  if (session.status === "unauthenticated") {
    const returnPath = `/invite?token=${encodeURIComponent(token)}`;
    const handleOAuth = async (provider: "google" | "github") => {
      setPendingProvider(provider);
      setErrorMessage(null);
      sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, token);
      try {
        const url = await startOAuthSignIn(provider, returnPath);
        window.location.assign(url);
      } catch (err) {
        setPendingProvider(null);
        setErrorMessage(
          err instanceof AuthApiError ? err.message : `Unable to start ${provider} sign-in.`,
        );
      }
    };

    return (
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto my-6 max-w-md rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/86 p-7 backdrop-blur-md sm:p-8"
      >
        <div className="flex justify-center">
          <TutorGridLockup />
        </div>
        <h1 className="mt-4 text-center font-display text-2xl font-semibold text-[#F3F0E8]">
          Accept Your Invitation
        </h1>
        <p className="mt-2 text-center text-sm text-[#A6B0A8]">
          Sign in with the invited email address to join the Teaching Space automatically.
        </p>

        {errorMessage && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-[#D97373]/40 bg-[#101411]/85 px-3.5 py-2.5 text-sm text-[#F4C2C2]"
          >
            {errorMessage}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            disabled={pendingProvider !== null}
            onClick={() => void handleOAuth("google")}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-[#8FAF94] px-4 py-2.5 text-sm font-semibold text-[#101411] transition-colors hover:bg-[#A3C2A8] disabled:opacity-60"
          >
            {pendingProvider === "google" ? "Redirecting to Google..." : "Continue with Google"}
          </button>
          <button
            type="button"
            disabled={pendingProvider !== null}
            onClick={() => void handleOAuth("github")}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-[#F3F0E8]/18 bg-[#222B24] px-4 py-2.5 text-sm font-medium text-[#F3F0E8] transition-colors hover:border-[#D6C29F]/45 hover:bg-[#2C3329] disabled:opacity-60"
          >
            {pendingProvider === "github" ? "Redirecting to GitHub..." : "Continue with GitHub"}
          </button>
        </div>
      </motion.section>
    );
  }

  if (errorMessage) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/86 p-6 text-center backdrop-blur-md">
        <h1 className="font-display text-xl font-semibold text-[#F3F0E8]">
          Unable to Accept Invitation
        </h1>
        <p role="alert" className="mt-2 text-sm text-[#F4C2C2]">
          {errorMessage}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link
            to="/dashboard"
            className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[#8FAF94] px-4 py-2 text-sm font-semibold text-[#101411]"
          >
            Go to Dashboard
          </Link>
          <Link
            to="/sign-out"
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[#F3F0E8]/18 bg-[#222B24] px-4 py-2 text-sm font-medium text-[#F3F0E8]"
          >
            Switch Account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
    >
      <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
      Joining Teaching Space...
    </div>
  );
}

interface SignOutPageProps {
  onSignedOut: () => void;
}

function SignOutPage({ onSignedOut }: SignOutPageProps) {
  const navigate = useNavigate();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await signOut();
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof AuthApiError ? err.message : "Unable to complete sign out.",
          );
          return;
        }
      }
      if (!cancelled) {
        onSignedOut();
        navigate("/sign-in", { replace: true });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, onSignedOut]);

  return (
    <div className="mx-auto my-12 max-w-md rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/84 p-6 text-center backdrop-blur-md">
      {errorMessage ? (
        <p role="alert" className="text-sm text-[#F4C2C2]">
          {errorMessage}
        </p>
      ) : (
        <div role="status" className="flex items-center justify-center gap-3 text-sm text-[#A6B0A8]">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
          Signing out of TutorGrid Circle...
        </div>
      )}
    </div>
  );
}

interface DashboardPageProps {
  session: SessionState;
  onRefreshMe: () => Promise<void>;
}

function DashboardPage({ session, onRefreshMe }: DashboardPageProps) {
  if (session.status === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
        Loading your workspace...
      </div>
    );
  }

  if (session.status === "error") {
    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-4 text-sm text-[#F4C2C2] backdrop-blur-md"
      >
        {session.message}
      </div>
    );
  }

  if (session.status === "unauthenticated") {
    return <Navigate to="/sign-in" replace />;
  }

  const storedInvite = sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY);
  if (storedInvite) {
    sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    return <Navigate to={`/invite?token=${encodeURIComponent(storedInvite)}`} replace />;
  }

  if (session.me.memberships.length === 0) {
    return <OnboardingView user={session.me.user} onCompleted={onRefreshMe} />;
  }

  return <WorkspaceView me={session.me} onRefreshMe={onRefreshMe} />;
}

function SettingsPage({ session, onRefreshMe }: DashboardPageProps) {
  if (session.status === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
        Loading settings...
      </div>
    );
  }
  if (session.status === "error") {
    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-4 text-sm text-[#F4C2C2] backdrop-blur-md"
      >
        {session.message}
      </div>
    );
  }
  if (session.status === "unauthenticated") {
    return <Navigate to="/sign-in?next=/settings" replace />;
  }
  if (session.me.memberships.length === 0) {
    return <Navigate to="/dashboard" replace />;
  }
  return <SettingsView me={session.me} onRefreshMe={onRefreshMe} />;
}

function ResourcesPage({ session }: { session: SessionState }) {
  if (session.status === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
        Loading resource library...
      </div>
    );
  }
  if (session.status === "error") {
    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-4 text-sm text-[#F4C2C2] backdrop-blur-md"
      >
        {session.message}
      </div>
    );
  }
  if (session.status === "unauthenticated") {
    return <Navigate to="/sign-in?next=/resources" replace />;
  }
  if (session.me.memberships.length === 0) {
    return <Navigate to="/dashboard" replace />;
  }
  return <ResourcesView me={session.me} />;
}

function LessonsPage({ session }: { session: SessionState }) {
  if (session.status === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
        Loading Lesson Studio...
      </div>
    );
  }
  if (session.status === "error") {
    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-4 text-sm text-[#F4C2C2] backdrop-blur-md"
      >
        {session.message}
      </div>
    );
  }
  if (session.status === "unauthenticated") {
    return <Navigate to="/sign-in?next=/lessons" replace />;
  }
  if (session.me.memberships.length === 0) {
    return <Navigate to="/dashboard" replace />;
  }
  return <LessonsLibraryView me={session.me} />;
}

function LessonStudioPage({ session }: { session: SessionState }) {
  const location = useLocation();
  if (session.status === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
        Loading Lesson Studio...
      </div>
    );
  }
  if (session.status === "error") {
    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-4 text-sm text-[#F4C2C2] backdrop-blur-md"
      >
        {session.message}
      </div>
    );
  }
  if (session.status === "unauthenticated") {
    return <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (session.me.memberships.length === 0) {
    return <Navigate to="/dashboard" replace />;
  }
  return <LessonStudioView me={session.me} />;
}

function BoardsPage({ session }: { session: SessionState }) {
  if (session.status === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
        Loading Whiteboards...
      </div>
    );
  }
  if (session.status === "error") {
    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-4 text-sm text-[#F4C2C2] backdrop-blur-md"
      >
        {session.message}
      </div>
    );
  }
  if (session.status === "unauthenticated") {
    return <Navigate to="/sign-in?next=/boards" replace />;
  }
  if (session.me.memberships.length === 0) {
    return <Navigate to="/dashboard" replace />;
  }
  return <BoardsLibraryView me={session.me} />;
}

function WhiteboardStudioPage({ session }: { session: SessionState }) {
  const location = useLocation();
  if (session.status === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
        Loading Whiteboard Studio...
      </div>
    );
  }
  if (session.status === "error") {
    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-4 text-sm text-[#F4C2C2] backdrop-blur-md"
      >
        {session.message}
      </div>
    );
  }
  if (session.status === "unauthenticated") {
    return <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (session.me.memberships.length === 0) {
    return <Navigate to="/dashboard" replace />;
  }
  return <WhiteboardStudioView me={session.me} />;
}

function ActivitiesPage({ session }: { session: SessionState }) {
  if (session.status === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
        Loading Activities...
      </div>
    );
  }
  if (session.status === "error") {
    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-4 text-sm text-[#F4C2C2] backdrop-blur-md"
      >
        {session.message}
      </div>
    );
  }
  if (session.status === "unauthenticated") {
    return <Navigate to="/sign-in?next=/activities" replace />;
  }
  if (session.me.memberships.length === 0) {
    return <Navigate to="/dashboard" replace />;
  }
  return <ActivitiesLibraryView me={session.me} />;
}

function ActivityBuilderPage({ session }: { session: SessionState }) {
  const location = useLocation();
  if (session.status === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
        Loading Activity Studio...
      </div>
    );
  }
  if (session.status === "error") {
    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-4 text-sm text-[#F4C2C2] backdrop-blur-md"
      >
        {session.message}
      </div>
    );
  }
  if (session.status === "unauthenticated") {
    return <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (session.me.memberships.length === 0) {
    return <Navigate to="/dashboard" replace />;
  }
  return <ActivityBuilderView me={session.me} />;
}

function ActivityRunArenaPage({ session }: { session: SessionState }) {
  const location = useLocation();
  if (session.status === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#8FAF94]" />
        Loading Live Game Arena...
      </div>
    );
  }
  if (session.status === "error") {
    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-4 text-sm text-[#F4C2C2] backdrop-blur-md"
      >
        {session.message}
      </div>
    );
  }
  if (session.status === "unauthenticated") {
    return <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (session.me.memberships.length === 0) {
    return <Navigate to="/dashboard" replace />;
  }
  return <LiveActivityArenaView me={session.me} />;
}

function AdminPortalPage({ session }: { session: SessionState }) {
  if (session.status === "loading") {
    return (
      <div
        role="status"
        className="mx-auto my-12 flex max-w-md items-center justify-center gap-3 rounded-2xl border border-[#F3F0E8]/14 bg-[#181F1A]/82 px-6 py-8 text-sm text-[#A6B0A8] backdrop-blur-md"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#D6C29F]" />
        Verifying operator permissions...
      </div>
    );
  }
  if (session.status === "error") {
    return (
      <div
        role="alert"
        className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-4 text-sm text-[#F4C2C2] backdrop-blur-md"
      >
        {session.message}
      </div>
    );
  }
  if (session.status === "unauthenticated") {
    return <Navigate to="/sign-in?next=/admin" replace />;
  }
  if (!session.me.user.is_platform_admin) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-2xl border border-[#D97373]/40 bg-[#181F1A]/88 p-6 text-center backdrop-blur-md">
        <h1 className="font-display text-xl font-semibold text-[#F3F0E8]">
          403 · Operator Access Restricted
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-[#A6B0A8]">
          Your account ({session.me.user.email}) does not have TutorGrid Platform Operator
          permissions. All /api/v1/admin endpoints are enforced server-side.
        </p>
        <Link
          to="/dashboard"
          className="mt-5 inline-flex min-h-10 items-center justify-center rounded-xl bg-[#8FAF94] px-4 py-2 text-xs font-semibold text-[#101411]"
        >
          Return to Dashboard
        </Link>
      </div>
    );
  }
  return <AdminPortalView me={session.me} />;
}

function HomeRoute({ session }: { session: SessionState }) {
  const [searchParams] = useSearchParams();
  const legacyInvite = searchParams.get("invite");
  if (legacyInvite) {
    return <Navigate to={`/invite?token=${encodeURIComponent(legacyInvite)}`} replace />;
  }
  if (session.status === "authenticated") {
    return <AuthenticatedHomeView me={session.me} />;
  }
  return <Hero34 />;
}

function App() {
  const [session, setSession] = useState<SessionState>({ status: "loading" });
  const location = useLocation();
  const mainRef = useRef<HTMLElement | null>(null);

  const loadSession = useCallback(async () => {
    setSession({ status: "loading" });
    try {
      const me = await fetchMe();
      setSession({ status: "authenticated", me });
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 401) {
        setSession({ status: "unauthenticated" });
        return;
      }
      setSession({
        status: "error",
        message:
          err instanceof AuthApiError ? err.message : "Unable to reach TutorGrid Circle API.",
      });
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (location.hash) {
      const el = document.getElementById(location.hash.slice(1));
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
    mainRef.current?.scrollTo({ top: 0 });
  }, [location.pathname, location.hash]);

  const handleSignedOut = useCallback(() => {
    setSession({ status: "unauthenticated" });
  }, []);

  const activeRole =
    session.status === "authenticated"
      ? session.me.memberships.find((m) => m.tenant_id === session.me.active_tenant_id)?.role ?? null
      : null;

  const isStudioRoute =
    (location.pathname.startsWith("/lessons/") && location.pathname.length > "/lessons/".length) ||
    (location.pathname.startsWith("/boards/") && location.pathname.length > "/boards/".length) ||
    (location.pathname.startsWith("/activities/") &&
      location.pathname.length > "/activities/".length);
  const showBottomDock = session.status === "authenticated" && !isStudioRoute;

  return (
    <MotionConfig reducedMotion="user">
      <Toaster
        theme="dark"
        position="bottom-right"
        offset={{ bottom: showBottomDock ? 84 : 20, right: 20 }}
        mobileOffset={{ bottom: showBottomDock ? 80 : 16, right: 16 }}
        toastOptions={{
          style: {
            background: "#181F1A",
            border: "1px solid rgba(243, 240, 232, 0.14)",
            color: "#F3F0E8",
          },
        }}
      />

      <div className="relative flex h-dvh flex-col overflow-hidden bg-[#101411] text-[#F3F0E8]">
        {/* Full-bleed visible dusk landscape backdrop with light pine-charcoal tint */}
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0">
          <img
            src="/tutorgrid-bg.avif"
            alt=""
            className="h-full w-full object-cover object-center opacity-80"
          />
          <div className="absolute inset-0 bg-[#101411]/38" />
        </div>

        {/* Dedicated non-overlapping top chrome band (hidden inside full-viewport /lessons/:id Studio) */}
        {!isStudioRoute &&
          (session.status === "authenticated" ? (
            <AuthenticatedHeader me={session.me} onRefreshMe={loadSession} />
          ) : (
            <Navigation7 />
          ))}

        {/* Scrollable main content viewport strictly between top and bottom chrome bands */}
        <main
          ref={mainRef}
          className={
            isStudioRoute
              ? "relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden"
              : "relative z-10 min-h-0 flex-1 overflow-y-auto"
          }
        >
          <div
            className={
              isStudioRoute
                ? "flex min-h-0 flex-1 flex-col"
                : "mx-auto flex min-h-full w-full max-w-5xl flex-col px-4 py-6 sm:px-6"
            }
          >
            <Routes>
              <Route path="/" element={<HomeRoute session={session} />} />
              <Route path="/product" element={<ProductPage />} />
              <Route
                path="/pricing"
                element={<PricingPage me={session.status === "authenticated" ? session.me : null} />}
              />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/security" element={<SecurityPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/privacy" element={<LegalPage mode="privacy" />} />
              <Route path="/terms" element={<LegalPage mode="terms" />} />
              <Route path="/admin" element={<AdminPortalPage session={session} />} />
              <Route path="/sign-in" element={<SignInPage session={session} />} />
              <Route path="/sign-out" element={<SignOutPage onSignedOut={handleSignedOut} />} />
              <Route
                path="/invite"
                element={<InviteAcceptPage session={session} onRefreshMe={loadSession} />}
              />
              <Route
                path="/dashboard"
                element={<DashboardPage session={session} onRefreshMe={loadSession} />}
              />
              <Route path="/lessons" element={<LessonsPage session={session} />} />
              <Route path="/lessons/:id" element={<LessonStudioPage session={session} />} />
              <Route path="/boards" element={<BoardsPage session={session} />} />
              <Route path="/boards/:id" element={<WhiteboardStudioPage session={session} />} />
              <Route path="/activities" element={<ActivitiesPage session={session} />} />
              <Route
                path="/activities/runs/:runId"
                element={<ActivityRunArenaPage session={session} />}
              />
              <Route
                path="/activities/:id"
                element={<ActivityBuilderPage session={session} />}
              />
              <Route path="/resources" element={<ResourcesPage session={session} />} />
              <Route
                path="/settings"
                element={<SettingsPage session={session} onRefreshMe={loadSession} />}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </main>

        {/* Dedicated non-overlapping bottom nav band (shown only when authenticated outside /lessons/:id Studio) */}
        {showBottomDock && (
          <MobileFooterDock
            isAuthenticated
            activeRole={activeRole}
            isPlatformAdmin={session.me.user.is_platform_admin}
          />
        )}
      </div>
    </MotionConfig>
  );
}

export default App;
