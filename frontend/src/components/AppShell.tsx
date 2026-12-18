"use client";

import { Loader2, PanelLeftClose, PanelLeftOpen, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { useAuth } from "@/components/AuthProvider";
import { CopilotProvider } from "@/components/CopilotProvider";
import { ErrorBanner } from "@/components/ErrorBanner";
import { Sidebar } from "@/components/Sidebar";

interface ShellContextValue {
  sidebarOpen: boolean;
  toggleSidebar: () => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function useShell(): ShellContextValue {
  const context = useContext(ShellContext);
  if (!context) {
    throw new Error("useShell must be used inside AppShell");
  }
  return context;
}

function FullScreenStatus({ label }: { label: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-surface px-lg">
      <div className="flex items-center gap-md rounded-lg border border-outline-variant bg-surface-container-lowest px-xl py-lg shadow-xs">
        <div className="flex h-8 w-8 items-center justify-center rounded bg-primary text-on-primary">
          <Sparkles size={17} aria-hidden="true" />
        </div>
        <div className="flex items-center gap-sm text-body-sm text-on-surface-variant">
          <Loader2 size={16} className="animate-spin text-primary" aria-hidden="true" />
          <span>{label}</span>
        </div>
      </div>
    </div>
  );
}

export function SidebarToggleButton() {
  const { sidebarOpen, toggleSidebar } = useShell();
  return (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label={sidebarOpen ? "Collapse navigation sidebar" : "Expand navigation sidebar"}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-outline-variant bg-surface-container-lowest text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-low hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      {sidebarOpen ? (
        <PanelLeftClose size={16} aria-hidden="true" />
      ) : (
        <PanelLeftOpen size={16} aria-hidden="true" />
      )}
    </button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { status, backendAuthError, clearBackendAuthError } = useAuth();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(true);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
    }
  }, [status, router]);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches) {
      setSidebarOpen(false);
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((current) => !current);
  }, []);

  const shellValue = useMemo<ShellContextValue>(
    () => ({ sidebarOpen, toggleSidebar }),
    [sidebarOpen, toggleSidebar],
  );

  if (status === "loading") {
    return <FullScreenStatus label="Checking your session…" />;
  }
  if (status === "unauthenticated") {
    return <FullScreenStatus label="Redirecting to sign in…" />;
  }

  return (
    <ShellContext.Provider value={shellValue}>
      <CopilotProvider>
        <div className="relative flex h-dvh w-full overflow-hidden bg-surface text-on-surface">
          <Sidebar open={sidebarOpen} />
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {backendAuthError ? (
              <ErrorBanner
                error={backendAuthError}
                onDismiss={clearBackendAuthError}
                className="m-md mb-0 shrink-0"
              />
            ) : null}
            {children}
          </main>
        </div>
      </CopilotProvider>
    </ShellContext.Provider>
  );
}
