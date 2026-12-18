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

  const switchMode = (next: AuthMode) => {
    if (submitting || next === mode) {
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
    if (submitting) {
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
            disabled={submitting}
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
            disabled={submitting}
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
                disabled={submitting}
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
                disabled={submitting}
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
                  disabled={submitting}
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
            disabled={submitting || !isSupabaseConfigured}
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
