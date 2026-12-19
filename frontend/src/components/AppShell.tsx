"use client";

import { Loader2, PanelLeftClose, PanelLeftOpen } from "lucide-react";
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
import { CommandPalette } from "@/components/CommandPalette";
import { CopilotProvider } from "@/components/CopilotProvider";
import { ErrorBanner } from "@/components/ErrorBanner";
import { Sidebar } from "@/components/Sidebar";

interface ShellContextValue {
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  openCommandPalette: () => void;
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
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="flex items-center gap-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent font-mono text-[12px] font-semibold leading-none text-accent-fg">
          N
        </span>
        <div className="flex items-center gap-2 text-[13px] text-ink-secondary">
          <Loader2 size={15} className="animate-spin text-ink-muted" aria-hidden="true" />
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
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      {sidebarOpen ? (
        <PanelLeftClose size={15} aria-hidden="true" />
      ) : (
        <PanelLeftOpen size={15} aria-hidden="true" />
      )}
    </button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { status, backendAuthError, clearBackendAuthError } = useAuth();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [commandOpen, setCommandOpen] = useState(false);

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

  const openCommandPalette = useCallback(() => {
    setCommandOpen(true);
  }, []);

  const closeCommandPalette = useCallback(() => {
    setCommandOpen(false);
  }, []);

  const shellValue = useMemo<ShellContextValue>(
    () => ({ sidebarOpen, toggleSidebar, openCommandPalette }),
    [sidebarOpen, toggleSidebar, openCommandPalette],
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
        <div className="relative flex h-dvh w-full overflow-hidden bg-canvas text-ink">
          {sidebarOpen ? (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Close navigation sidebar"
              onClick={toggleSidebar}
              className="fixed inset-0 z-30 bg-black/30 md:hidden"
            />
          ) : null}
          <Sidebar open={sidebarOpen} onOpenCommandPalette={openCommandPalette} />
          <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-surface">
            {backendAuthError ? (
              <ErrorBanner
                error={backendAuthError}
                onDismiss={clearBackendAuthError}
                className="shrink-0 border-b border-hairline"
              />
            ) : null}
            {children}
          </main>
          <CommandPalette open={commandOpen} onClose={closeCommandPalette} />
        </div>
      </CopilotProvider>
    </ShellContext.Provider>
  );
}
