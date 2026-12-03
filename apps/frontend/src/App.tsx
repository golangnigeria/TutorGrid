import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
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
import { ThemeProvider } from "@/lib/theme";
import { useTheme } from "@/lib/theme-context";
import { TutorGridLockup } from "@/components/TutorGridLogo";
import { PublicHeader } from "@/components/public/PublicHeader";
import { HomePage } from "@/components/public/HomePage";
import { ProductPage } from "@/components/public/ProductPage";
import { PricingPage } from "@/components/public/PricingPage";
import { AboutPage } from "@/components/public/AboutPage";
import { SecurityPage } from "@/components/public/SecurityPage";
import { ContactPage } from "@/components/public/ContactPage";
import { LegalPage } from "@/components/public/LegalPage";
import { AppShell } from "@/components/AppShell";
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
import { AdminPortalView } from "@/components/admin/AdminPortalView";
import "./index.css";

const PENDING_INVITE_STORAGE_KEY = "tg_pending_invite_token";

type SessionState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "authenticated"; me: MeResponse }
  | { status: "error"; message: string };

function StatusCard({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="tg-card mx-auto my-16 flex max-w-sm items-center justify-center gap-3 rounded-2xl px-6 py-8 text-sm text-muted-foreground"
    >
      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-primary" />
      <span>{label}</span>
    </div>
  );
}

function ErrorCard({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="mx-auto my-16 max-w-md rounded-2xl border border-destructive/35 bg-card p-6 text-sm text-destructive"
    >
      {message}
    </div>
  );
}

function SignInPage({ session }: { session: SessionState }) {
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
    <div className="tg-grid-bg flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-12">
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        aria-labelledby="sign-in-heading"
        className="tg-card w-full max-w-md rounded-2xl p-8"
      >
        <div className="flex justify-center">
          <TutorGridLockup />
        </div>

        <h1
          id="sign-in-heading"
          className="mt-6 text-center font-display text-2xl font-bold tracking-[-0.02em] text-foreground"
        >
          Sign in to TutorGrid
        </h1>
        <p className="mt-2 text-center text-sm leading-relaxed text-muted-foreground">
          Continue with Google or GitHub to open your lessons, whiteboards, and live classrooms.
        </p>

        {oauthError && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
          >
            {oauthError}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            disabled={pendingProvider !== null}
            onClick={() => void handleOAuth("google")}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-92 disabled:opacity-60"
          >
            {pendingProvider === "google" ? "Redirecting to Google..." : "Continue with Google"}
          </button>

          <button
            type="button"
            disabled={pendingProvider !== null}
            onClick={() => void handleOAuth("github")}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60"
          >
            {pendingProvider === "github" ? "Redirecting to GitHub..." : "Continue with GitHub"}
          </button>
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Passwordless OAuth authentication ·{" "}
          <Link to="/privacy" className="text-primary hover:underline">
            Privacy
          </Link>{" "}
          &amp;{" "}
          <Link to="/terms" className="text-primary hover:underline">
            Terms
          </Link>
        </p>
      </motion.section>
    </div>
  );
}

function InviteAcceptPage({
  session,
  onRefreshMe,
}: {
  session: SessionState;
  onRefreshMe: () => Promise<void>;
}) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token") ?? "";
  const [pendingProvider, setPendingProvider] = useState<"google" | "github" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const attemptedRef = useRef(false);

  useEffect(() => {
    if (session.status !== "authenticated" || !token || attemptedRef.current) return;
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
      <div className="tg-grid-bg flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4">
        <div className="tg-card max-w-md rounded-2xl p-7 text-center">
          <h1 className="font-display text-xl font-bold text-foreground">
            Invalid Invitation Link
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This invitation link is missing its token. Please open the full link from your email.
          </p>
          <Link
            to="/dashboard"
            className="mt-5 inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            Go to Dashboard
          </Link>
        </div>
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
      <div className="tg-grid-bg flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-12">
        <section className="tg-card w-full max-w-md rounded-2xl p-8">
          <div className="flex justify-center">
            <TutorGridLockup />
          </div>
          <h1 className="mt-5 text-center font-display text-2xl font-bold text-foreground">
            Accept Your Invitation
          </h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            Sign in with the invited email address to join the Teaching Space automatically.
          </p>
          {errorMessage && (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
            >
              {errorMessage}
            </p>
          )}
          <div className="mt-6 flex flex-col gap-3">
            <button
              type="button"
              disabled={pendingProvider !== null}
              onClick={() => void handleOAuth("google")}
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
              {pendingProvider === "google" ? "Redirecting to Google..." : "Continue with Google"}
            </button>
            <button
              type="button"
              disabled={pendingProvider !== null}
              onClick={() => void handleOAuth("github")}
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-60"
            >
              {pendingProvider === "github" ? "Redirecting to GitHub..." : "Continue with GitHub"}
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="tg-grid-bg flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4">
        <div className="tg-card max-w-md rounded-2xl p-7 text-center">
          <h1 className="font-display text-xl font-bold text-foreground">
            Unable to Accept Invitation
          </h1>
          <p role="alert" className="mt-2 text-sm text-destructive">
            {errorMessage}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              to="/dashboard"
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
            >
              Go to Dashboard
            </Link>
            <Link
              to="/sign-out"
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border bg-background px-4 py-2 text-sm font-medium text-foreground"
            >
              Switch Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <StatusCard label="Joining Teaching Space..." />;
}

function SignOutPage({ onSignedOut }: { onSignedOut: () => void }) {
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

  if (errorMessage) return <ErrorCard message={errorMessage} />;
  return <StatusCard label="Signing out of TutorGrid..." />;
}

function RequireWorkspace({
  session,
  loadingLabel,
  allowEmptyMemberships = false,
  requirePlatformAdmin = false,
  children,
}: {
  session: SessionState;
  loadingLabel: string;
  allowEmptyMemberships?: boolean;
  requirePlatformAdmin?: boolean;
  children: (me: MeResponse) => ReactNode;
}) {
  const location = useLocation();

  if (session.status === "loading") return <StatusCard label={loadingLabel} />;
  if (session.status === "error") return <ErrorCard message={session.message} />;
  if (session.status === "unauthenticated") {
    return <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace />;
  }
  if (requirePlatformAdmin && !session.me.user.is_platform_admin) {
    return (
      <div className="tg-card mx-auto my-12 max-w-md rounded-2xl p-7 text-center">
        <h1 className="font-display text-xl font-bold text-foreground">
          403 · Operator Access Restricted
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Your account ({session.me.user.email}) does not have TutorGrid Platform Operator
          permissions. All <code className="font-mono">/api/v1/admin</code> endpoints are enforced
          server-side.
        </p>
        <Link
          to="/dashboard"
          className="mt-5 inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          Return to Dashboard
        </Link>
      </div>
    );
  }
  if (!allowEmptyMemberships && session.me.memberships.length === 0) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children(session.me)}</>;
}

function HomeRoute({ session }: { session: SessionState }) {
  const [searchParams] = useSearchParams();
  const legacyInvite = searchParams.get("invite");
  if (legacyInvite) {
    return <Navigate to={`/invite?token=${encodeURIComponent(legacyInvite)}`} replace />;
  }
  if (session.status === "authenticated") {
    return <Navigate to="/dashboard" replace />;
  }
  return <HomePage />;
}

function AppContent() {
  const { theme } = useTheme();
  const [session, setSession] = useState<SessionState>({ status: "loading" });
  const location = useLocation();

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
        message: err instanceof AuthApiError ? err.message : "Unable to reach TutorGrid API.",
      });
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  const handleSignedOut = useCallback(() => {
    setSession({ status: "unauthenticated" });
  }, []);

  const isStudioRoute =
    (location.pathname.startsWith("/lessons/") && location.pathname.length > "/lessons/".length) ||
    (location.pathname.startsWith("/boards/") && location.pathname.length > "/boards/".length) ||
    (location.pathname.startsWith("/activities/") &&
      location.pathname.length > "/activities/".length);

  const isPublicCompanyRoute =
    location.pathname === "/" ||
    location.pathname === "/product" ||
    location.pathname === "/pricing" ||
    location.pathname === "/about" ||
    location.pathname === "/security" ||
    location.pathname === "/contact" ||
    location.pathname === "/privacy" ||
    location.pathname === "/terms" ||
    location.pathname === "/sign-in" ||
    location.pathname === "/sign-out" ||
    location.pathname === "/invite";

  const useAuthenticatedShell =
    session.status === "authenticated" && !isStudioRoute && !isPublicCompanyRoute;

  const routesElement = (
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
      <Route path="/sign-in" element={<SignInPage session={session} />} />
      <Route path="/sign-out" element={<SignOutPage onSignedOut={handleSignedOut} />} />
      <Route
        path="/invite"
        element={<InviteAcceptPage session={session} onRefreshMe={loadSession} />}
      />

      <Route
        path="/dashboard"
        element={
          <RequireWorkspace
            session={session}
            loadingLabel="Loading your workspace..."
            allowEmptyMemberships
          >
            {(me) => {
              const storedInvite = sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY);
              if (storedInvite) {
                sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
                return (
                  <Navigate to={`/invite?token=${encodeURIComponent(storedInvite)}`} replace />
                );
              }
              if (me.memberships.length === 0) {
                return <OnboardingView user={me.user} onCompleted={loadSession} />;
              }
              return <WorkspaceView me={me} onRefreshMe={loadSession} />;
            }}
          </RequireWorkspace>
        }
      />

      <Route
        path="/lessons"
        element={
          <RequireWorkspace session={session} loadingLabel="Loading Lesson Studio...">
            {(me) => <LessonsLibraryView me={me} />}
          </RequireWorkspace>
        }
      />
      <Route
        path="/lessons/:id"
        element={
          <RequireWorkspace session={session} loadingLabel="Opening Lesson Studio...">
            {(me) => <LessonStudioView me={me} />}
          </RequireWorkspace>
        }
      />
      <Route
        path="/boards"
        element={
          <RequireWorkspace session={session} loadingLabel="Loading Whiteboards...">
            {(me) => <BoardsLibraryView me={me} />}
          </RequireWorkspace>
        }
      />
      <Route
        path="/boards/:id"
        element={
          <RequireWorkspace session={session} loadingLabel="Opening Whiteboard Studio...">
            {(me) => <WhiteboardStudioView me={me} />}
          </RequireWorkspace>
        }
      />
      <Route
        path="/activities"
        element={
          <RequireWorkspace session={session} loadingLabel="Loading Activities...">
            {(me) => <ActivitiesLibraryView me={me} />}
          </RequireWorkspace>
        }
      />
      <Route
        path="/activities/runs/:runId"
        element={
          <RequireWorkspace session={session} loadingLabel="Loading Live Game Arena...">
            {(me) => <LiveActivityArenaView me={me} />}
          </RequireWorkspace>
        }
      />
      <Route
        path="/activities/:id"
        element={
          <RequireWorkspace session={session} loadingLabel="Opening Activity Builder...">
            {(me) => <ActivityBuilderView me={me} />}
          </RequireWorkspace>
        }
      />
      <Route
        path="/resources"
        element={
          <RequireWorkspace session={session} loadingLabel="Loading Resource Library...">
            {(me) => <ResourcesView me={me} />}
          </RequireWorkspace>
        }
      />
      <Route
        path="/settings"
        element={
          <RequireWorkspace session={session} loadingLabel="Loading Settings...">
            {(me) => <SettingsView me={me} onRefreshMe={loadSession} />}
          </RequireWorkspace>
        }
      />
      <Route
        path="/admin"
        element={
          <RequireWorkspace
            session={session}
            loadingLabel="Verifying operator access..."
            allowEmptyMemberships
            requirePlatformAdmin
          >
            {(me) => <AdminPortalView me={me} />}
          </RequireWorkspace>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );

  return (
    <MotionConfig reducedMotion="user">
      <Toaster theme={theme} position="bottom-right" />

      {useAuthenticatedShell && session.status === "authenticated" ? (
        <AppShell me={session.me} onRefreshMe={loadSession}>
          {routesElement}
        </AppShell>
      ) : isStudioRoute ? (
        <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
          {routesElement}
        </div>
      ) : (
        <div className="flex min-h-dvh flex-col bg-background text-foreground">
          <PublicHeader isAuthenticated={session.status === "authenticated"} />
          <main className="flex-1">{routesElement}</main>
        </div>
      )}
    </MotionConfig>
  );
}

function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}

export default App;
