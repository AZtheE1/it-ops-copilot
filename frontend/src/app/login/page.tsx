"use client";

import { Eye, EyeOff, Loader2, LogIn, UserPlus } from "lucide-react";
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
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
      <path d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
      <path d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
      <path d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
      <path d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
    </svg>
  );
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INPUT_CLASS =
  "w-full rounded-md border border-hairline bg-surface px-3 py-2 text-[13px] text-ink placeholder:text-ink-muted transition-colors focus:border-ink-muted focus:outline-none disabled:cursor-not-allowed disabled:opacity-60";

const OAUTH_BUTTON_CLASS =
  "inline-flex w-full items-center justify-center gap-2 rounded-md border border-hairline bg-surface px-3 py-2 text-[13px] text-ink transition-colors hover:bg-subtle active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50";

function LoadingScreen({ label }: { label: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="flex items-center gap-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent font-mono text-[12px] font-semibold leading-none text-accent-fg">
          N
        </span>
        <div className="flex items-center gap-2 text-[13px] text-ink-secondary">
          <Loader2 size={15} className="animate-spin text-ink-muted" aria-hidden="true" />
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
    <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-7 flex items-center justify-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent font-mono text-[12px] font-semibold leading-none text-accent-fg">
            N
          </span>
          <span className="text-[14px] font-semibold tracking-tight text-ink">Northstar</span>
        </div>

        <header className="flex flex-col gap-1">
          <h1 className="text-[20px] font-semibold tracking-tight text-ink">
            {isSignup ? "Create your account" : "Sign in"}
          </h1>
          <p className="text-[13px] leading-relaxed text-ink-muted">
            {isSignup
              ? "Register with your email and password. New accounts are provisioned as Employee automatically."
              : "Use your Northstar email and password. Your access scope is resolved from your server-side profile."}
          </p>
        </header>

        <div
          role="tablist"
          aria-label="Authentication mode"
          className="mt-6 flex gap-5 border-b border-hairline"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isSignup}
            disabled={isBusy}
            onClick={() => switchMode("signin")}
            className={`-mb-px border-b-2 pb-2 text-[13px] transition-colors active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed ${
              !isSignup
                ? "border-ink font-medium text-ink"
                : "border-transparent text-ink-muted hover:text-ink"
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
            className={`-mb-px border-b-2 pb-2 text-[13px] transition-colors active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed ${
              isSignup
                ? "border-ink font-medium text-ink"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            Create account
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-md bg-subtle px-3 py-2.5 text-[12px] leading-relaxed text-ink-secondary"
          >
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-tool" aria-hidden="true" />
            <p>
              Supabase Auth is not configured. Copy{" "}
              <code className="font-mono text-[11px] text-ink">frontend/.env.example</code> to{" "}
              <code className="font-mono text-[11px] text-ink">frontend/.env.local</code>, set{" "}
              <code className="font-mono text-[11px] text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code className="font-mono text-[11px] text-ink">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,
              then restart the dev server.
            </p>
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-md bg-subtle px-3 py-2.5 text-[12px] leading-relaxed text-ink-secondary"
          >
            <span
              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-refusal"
              aria-hidden="true"
            />
            <p>{errorMessage}</p>
          </div>
        ) : null}

        {notice ? (
          <div
            role="status"
            className="mt-4 flex items-start gap-2 rounded-md bg-subtle px-3 py-2.5 text-[12px] leading-relaxed text-ink-secondary"
          >
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-tier1" aria-hidden="true" />
            <p>{notice}</p>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-5 flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-email" className="text-[12px] text-ink-secondary">
              Email
            </label>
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

          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-password" className="text-[12px] text-ink-secondary">
              Password
            </label>
            <div className="relative">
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
                className={`${INPUT_CLASS} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                {showPassword ? (
                  <EyeOff size={14} aria-hidden="true" />
                ) : (
                  <Eye size={14} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {isSignup ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-confirm-password" className="text-[12px] text-ink-secondary">
                Confirm password
              </label>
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
          ) : null}

          <button
            type="submit"
            disabled={isBusy || !isSupabaseConfigured}
            className="mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-2 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            {submitting ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : isSignup ? (
              <UserPlus size={14} aria-hidden="true" />
            ) : (
              <LogIn size={14} aria-hidden="true" />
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

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-hairline" />
          <span className="text-[11px] uppercase tracking-wider text-ink-muted">or</span>
          <div className="h-px flex-1 bg-hairline" />
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={isBusy || !isSupabaseConfigured}
            onClick={() => handleOAuthSignIn("github")}
            className={OAUTH_BUTTON_CLASS}
          >
            {oauthProvider === "github" ? (
              <Loader2 size={14} className="animate-spin text-ink-muted" aria-hidden="true" />
            ) : (
              <GitHubIcon />
            )}
            <span>{oauthProvider === "github" ? "Redirecting…" : "Continue with GitHub"}</span>
          </button>
          <button
            type="button"
            disabled={isBusy || !isSupabaseConfigured}
            onClick={() => handleOAuthSignIn("google")}
            className={OAUTH_BUTTON_CLASS}
          >
            {oauthProvider === "google" ? (
              <Loader2 size={14} className="animate-spin text-ink-muted" aria-hidden="true" />
            ) : (
              <GoogleIcon />
            )}
            <span>{oauthProvider === "google" ? "Redirecting…" : "Continue with Google"}</span>
          </button>
        </div>

        <p className="mt-5 text-center text-[11px] leading-relaxed text-ink-muted">
          Roles are assigned server-side on{" "}
          <code className="font-mono text-[10px] text-ink-secondary">profiles.role</code>; sign-up
          always creates an Employee.
        </p>
      </div>

      <p className="mt-8 text-center text-[11px] text-ink-muted">
        Northstar Labs IT Operations · Access is scoped by server-verified role
      </p>
    </main>
  );
}
