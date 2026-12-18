"use client";

import {
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { useAuth } from "@/components/AuthProvider";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase";

type AuthMode = "signin" | "signup";
type OAuthProvider = "github" | "google";

function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INPUT_CLASS =
  "w-full rounded-md border border-outline-variant bg-surface-container-lowest py-sm pl-9 pr-10 font-body text-body-md text-on-surface placeholder:text-outline transition-colors duration-state-change ease-state-change focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-60";

function LoadingScreen({ label }: { label: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-lg">
      <div className="flex items-center gap-md rounded-lg border border-outline-variant bg-surface-container-lowest px-xl py-lg shadow-xs">
        <div className="flex h-8 w-8 items-center justify-center rounded bg-primary text-on-primary">
          <Sparkles size={16} aria-hidden="true" />
        </div>
        <div className="flex items-center gap-sm font-body text-body-sm text-on-surface-variant">
          <Loader2 size={16} className="animate-spin text-primary" aria-hidden="true" />
          <span>{label}</span>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  const { status } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [oauthProvider, setOauthProvider] = useState<OAuthProvider | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/");
    }
  }, [status, router]);

  if (status === "loading" || status === "authenticated") {
    return (
      <LoadingScreen
        label={status === "loading" ? "Checking your session…" : "Redirecting to workspace…"}
      />
    );
  }

  const isBusy = submitting || oauthProvider !== null;

  const switchMode = (next: AuthMode) => {
    if (isBusy || next === mode) {
      return;
    }
    setMode(next);
    setErrorMessage(null);
    setNotice(null);
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isBusy) {
      return;
    }
    setErrorMessage(null);
    setNotice(null);

    if (!isSupabaseConfigured) {
      setErrorMessage(
        "Supabase Auth is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in frontend/.env.local.",
      );
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setErrorMessage("Enter a valid email address.");
      return;
    }
    if (!password) {
      setErrorMessage("Enter your password.");
      return;
    }
    if (mode === "signup") {
      if (password.length < 8) {
        setErrorMessage("Use at least 8 characters for your password.");
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage("Passwords do not match.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const supabase = getSupabaseBrowserClient();
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error) {
          setErrorMessage(error.message);
          return;
        }
        router.replace("/");
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
      });
      if (error) {
        setErrorMessage(error.message);
        return;
      }
      if (data.session) {
        router.replace("/");
        return;
      }
      setNotice(
        "Account created. Check your email to confirm your address, then sign in below.",
      );
      setMode("signin");
      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : "Authentication failed. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuthSignIn = async (provider: OAuthProvider) => {
    if (isBusy) {
      return;
    }
    setErrorMessage(null);
    setNotice(null);

    if (!isSupabaseConfigured) {
      setErrorMessage(
        "Supabase Auth is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in frontend/.env.local.",
      );
      return;
    }

    setOauthProvider(provider);
    try {
      const supabase = getSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/` },
      });
      if (error) {
        setErrorMessage(error.message);
        setOauthProvider(null);
      }
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : "OAuth sign-in failed. Please try again.",
      );
      setOauthProvider(null);
    }
  };

  const isSignup = mode === "signup";

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-lg bg-surface px-lg py-2xl">
      <div className="flex items-center gap-sm">
        <div className="flex h-8 w-8 items-center justify-center rounded bg-primary text-on-primary">
          <Sparkles size={17} aria-hidden="true" />
        </div>
        <span className="font-title text-title-md tracking-tight text-on-surface">
          Northstar IT Copilot
        </span>
      </div>

      <section className="w-full max-w-md rounded-lg border border-outline-variant bg-surface-container-lowest p-xl shadow-xs sm:p-2xl">
        <header className="flex flex-col gap-xs">
          <p className="font-label text-label-sm uppercase tracking-wider text-primary">
            Northstar Labs · IT Operations
          </p>
          <h1 className="font-headline text-headline-lg text-on-surface">
            {isSignup ? "Create your account" : "Sign in to your workspace"}
          </h1>
          <p className="font-body text-body-sm text-on-surface-variant">
            {isSignup
              ? "Register with your email and password. New accounts are provisioned as Employee automatically."
              : "Use your Northstar email and password. Your access scope is resolved from your server-side profile."}
          </p>
        </header>

        <div
          role="tablist"
          aria-label="Authentication mode"
          className="mt-lg grid grid-cols-2 gap-xs rounded-md border border-outline-variant bg-surface-container-low p-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isSignup}
            disabled={isBusy}
            onClick={() => switchMode("signin")}
            className={`rounded-sm px-sm py-1.5 font-label text-label-md transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed ${
              !isSignup
                ? "bg-surface-container-lowest text-on-surface shadow-xs"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isSignup}
            disabled={isBusy}
            onClick={() => switchMode("signup")}
            className={`rounded-sm px-sm py-1.5 font-label text-label-md transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed ${
              isSignup
                ? "bg-surface-container-lowest text-on-surface shadow-xs"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            Create account
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div
            role="alert"
            className="mt-lg flex items-start gap-sm rounded-md border border-warning/25 bg-warning-container px-md py-sm text-on-warning-container"
          >
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
            <p className="font-body text-body-sm">
              Supabase Auth is not configured. Copy{" "}
              <code className="font-mono text-mono-xs">frontend/.env.example</code> to{" "}
              <code className="font-mono text-mono-xs">frontend/.env.local</code>, set{" "}
              <code className="font-mono text-mono-xs">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code className="font-mono text-mono-xs">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, then
              restart the dev server.
            </p>
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="mt-lg flex items-start gap-sm rounded-md border border-error/20 bg-error-container px-md py-sm text-on-error-container"
          >
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-error" aria-hidden="true" />
            <p className="font-body text-body-sm">{errorMessage}</p>
          </div>
        ) : null}

        {notice ? (
          <div
            role="status"
            className="mt-lg flex items-start gap-sm rounded-md border border-success/20 bg-success-container px-md py-sm text-on-success-container"
          >
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
            <p className="font-body text-body-sm">{notice}</p>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-lg flex flex-col gap-md">
          <div className="flex flex-col gap-xs">
            <label
              htmlFor="auth-email"
              className="font-label text-label-md text-on-surface"
            >
              Email
            </label>
            <div className="relative">
              <Mail
                size={15}
                className="pointer-events-none absolute left-sm top-1/2 -translate-y-1/2 text-outline"
                aria-hidden="true"
              />
              <input
                id="auth-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                disabled={isBusy}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@northstar.internal"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="flex flex-col gap-xs">
            <label
              htmlFor="auth-password"
              className="font-label text-label-md text-on-surface"
            >
              Password
            </label>
            <div className="relative">
              <Lock
                size={15}
                className="pointer-events-none absolute left-sm top-1/2 -translate-y-1/2 text-outline"
                aria-hidden="true"
              />
              <input
                id="auth-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={isSignup ? "new-password" : "current-password"}
                required
                disabled={isBusy}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={isSignup ? "At least 8 characters" : "Enter your password"}
                className={INPUT_CLASS}
              />
              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-xs top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-outline transition-colors duration-state-change ease-state-change hover:bg-surface-container-low hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {showPassword ? (
                  <EyeOff size={15} aria-hidden="true" />
                ) : (
                  <Eye size={15} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {isSignup ? (
            <div className="flex flex-col gap-xs">
              <label
                htmlFor="auth-confirm-password"
                className="font-label text-label-md text-on-surface"
              >
                Confirm password
              </label>
              <div className="relative">
                <Lock
                  size={15}
                  className="pointer-events-none absolute left-sm top-1/2 -translate-y-1/2 text-outline"
                  aria-hidden="true"
                />
                <input
                  id="auth-confirm-password"
                  name="confirm-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  disabled={isBusy}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter your password"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={isBusy || !isSupabaseConfigured}
            className="mt-xs inline-flex w-full items-center justify-center gap-sm rounded bg-primary px-lg py-sm font-label text-label-lg text-on-primary transition-colors duration-state-change ease-state-change hover:bg-on-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : isSignup ? (
              <UserPlus size={15} aria-hidden="true" />
            ) : (
              <LogIn size={15} aria-hidden="true" />
            )}
            {submitting
              ? isSignup
                ? "Creating account…"
                : "Signing in…"
              : isSignup
                ? "Create account"
                : "Sign in"}
          </button>
        </form>

        <div className="my-lg flex items-center gap-md">
          <div className="h-px flex-1 bg-outline-variant" />
          <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
            or continue with
          </span>
          <div className="h-px flex-1 bg-outline-variant" />
        </div>

        <div className="flex flex-col gap-sm sm:grid sm:grid-cols-2">
          <button
            type="button"
            disabled={isBusy || !isSupabaseConfigured}
            onClick={() => handleOAuthSignIn("github")}
            className="inline-flex w-full items-center justify-center gap-sm rounded border border-outline-variant bg-surface-container-lowest px-md py-sm font-label text-label-md text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {oauthProvider === "github" ? (
              <Loader2 size={15} className="animate-spin text-primary" aria-hidden="true" />
            ) : (
              <GitHubIcon />
            )}
            <span>{oauthProvider === "github" ? "Redirecting…" : "Continue with GitHub"}</span>
          </button>
          <button
            type="button"
            disabled={isBusy || !isSupabaseConfigured}
            onClick={() => handleOAuthSignIn("google")}
            className="inline-flex w-full items-center justify-center gap-sm rounded border border-outline-variant bg-surface-container-lowest px-md py-sm font-label text-label-md text-on-surface transition-colors duration-state-change ease-state-change hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {oauthProvider === "google" ? (
              <Loader2 size={15} className="animate-spin text-primary" aria-hidden="true" />
            ) : (
              <GoogleIcon />
            )}
            <span>{oauthProvider === "google" ? "Redirecting…" : "Continue with Google"}</span>
          </button>
        </div>

        <div className="mt-lg flex items-start gap-sm rounded-md border border-outline-variant bg-surface px-md py-sm">
          <ShieldCheck size={15} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
          <p className="font-body text-body-sm text-on-surface-variant">
            Role selection is disabled. Account roles are assigned server-side on{" "}
            <code className="font-mono text-mono-xs text-on-surface">profiles.role</code>; sign-up
            always creates an Employee.
          </p>
        </div>
      </section>

      <p className="max-w-md text-center font-body text-body-sm text-on-surface-variant">
        Northstar Labs IT Operations · Access is scoped by server-verified role
      </p>
    </main>
  );
}
