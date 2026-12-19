"use client";

import {
  BookOpen,
  ListTree,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Ticket,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { useCopilot } from "@/components/CopilotProvider";
import { useTheme } from "@/components/ThemeProvider";
import { getHealth } from "@/lib/api";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  admin?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Copilot", icon: MessageSquare },
  { href: "/docs", label: "Knowledge Docs", icon: BookOpen },
  { href: "/rules", label: "Rules", icon: ListTree },
  { href: "/tickets", label: "Tickets", icon: Ticket },
  { href: "/admin/traces", label: "Admin Traces", icon: ShieldCheck, admin: true },
];

type HealthStatus = "checking" | "online" | "offline";

function useBackendHealth(): { status: HealthStatus; version: string | null } {
  const [status, setStatus] = useState<HealthStatus>("checking");
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const data = await getHealth();
        if (!active) {
          return;
        }
        if (data.status === "ok") {
          setStatus("online");
          setVersion(typeof data.version === "string" ? data.version : null);
        } else {
          setStatus("offline");
          setVersion(null);
        }
      } catch {
        if (active) {
          setStatus("offline");
          setVersion(null);
        }
      }
    };
    void check();
    const timer = window.setInterval(() => {
      void check();
    }, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  return { status, version };
}

function HealthDot() {
  const { status, version } = useBackendHealth();
  const online = status === "online";
  const checking = status === "checking";
  const dotClass = online ? "bg-tier1" : checking ? "animate-pulse bg-ink-muted" : "bg-refusal";
  const label = online ? "Live" : checking ? "…" : "Offline";

  return (
    <span
      role="status"
      aria-live="polite"
      title={
        online
          ? `GET /health → status: ok${version ? ` · version ${version}` : ""}`
          : checking
            ? "Checking GET /health"
            : "GET /health failed — the FastAPI backend is unreachable"
      }
      className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted"
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
      {label}
    </span>
  );
}

export function Sidebar({
  open,
  onOpenCommandPalette,
}: {
  open: boolean;
  onOpenCommandPalette: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, role, roleLoading, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const {
    conversations,
    conversationsLoading,
    conversationsError,
    refreshConversations,
    activeConversationId,
    selectConversation,
    startNewChat,
    chatBusy,
  } = useCopilot();
  const [signingOut, setSigningOut] = useState(false);

  const handleNewChat = useCallback(() => {
    if (chatBusy) {
      return;
    }
    startNewChat();
    if (pathname !== "/") {
      router.push("/");
    }
  }, [chatBusy, pathname, router, startNewChat]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "k") {
        event.preventDefault();
        onOpenCommandPalette();
      } else if (key === "n") {
        event.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleNewChat, onOpenCommandPalette]);

  if (!open) {
    return null;
  }

  const email = user?.email ?? "Signed in";
  const initial = email.trim().charAt(0).toUpperCase() || "U";
  const roleText = roleLoading
    ? "Verifying…"
    : role === "it_admin"
      ? "IT Admin"
      : role === "employee"
        ? "Employee"
        : "Role unavailable";

  const handleSelectConversation = (conversationId: string) => {
    if (pathname !== "/") {
      router.push("/");
    }
    selectConversation(conversationId);
  };

  const handleSignOut = async () => {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <aside
      aria-label="Sidebar"
      className="fixed inset-y-0 left-0 z-40 flex h-dvh w-[240px] shrink-0 flex-col border-r border-hairline bg-surface md:static md:z-auto"
    >
      <div className="flex items-center gap-2 px-3 pb-2 pt-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] bg-accent font-mono text-[11px] font-semibold leading-none text-accent-fg">
          N
        </span>
        <span className="truncate text-[13px] font-semibold tracking-tight text-ink">
          Northstar
        </span>
        <span className="ml-auto">
          <HealthDot />
        </span>
      </div>

      <div className="flex flex-col gap-1 px-2 pb-2">
        <button
          type="button"
          onClick={handleNewChat}
          disabled={chatBusy}
          className="flex w-full items-center justify-between gap-2 rounded-md bg-accent px-2.5 py-1.5 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-2">
            {chatBusy ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Plus size={14} aria-hidden="true" />
            )}
            New chat
          </span>
          <kbd className="font-mono text-[10px] opacity-60">⌘N</kbd>
        </button>
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="flex w-full items-center justify-between gap-2 rounded-md border border-hairline px-2.5 py-1.5 text-[13px] text-ink-secondary transition-colors hover:bg-subtle hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <span className="inline-flex items-center gap-2">
            <Search size={14} aria-hidden="true" />
            Jump to…
          </span>
          <kbd className="font-mono text-[10px] text-ink-muted">⌘K</kbd>
        </button>
      </div>

      <nav className="flex flex-col gap-0.5 px-2 py-1" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href;
          const locked = Boolean(item.admin) && role !== "it_admin";
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                active
                  ? "bg-subtle font-medium text-ink"
                  : "text-ink-secondary hover:bg-subtle hover:text-ink"
              }`}
            >
              <Icon size={15} className="shrink-0 text-ink-muted" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
              {locked ? (
                <Lock
                  size={12}
                  className="ml-auto shrink-0 text-ink-muted"
                  aria-label="Admin only"
                />
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="mt-2 flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-2 px-3 py-1.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Recent
          </span>
          <button
            type="button"
            onClick={() => void refreshConversations()}
            disabled={conversationsLoading}
            aria-label="Refresh conversations"
            title="Refresh conversations"
            className="inline-flex h-5 w-5 items-center justify-center rounded text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              size={12}
              className={conversationsLoading ? "animate-spin" : ""}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-2">
          {conversationsLoading && conversations.length === 0 ? (
            <div className="flex flex-col gap-1.5 px-2 py-1.5" aria-hidden="true">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-5 animate-pulse rounded bg-subtle" />
              ))}
            </div>
          ) : conversationsError && conversations.length === 0 ? (
            <div role="status" className="px-2.5 py-2 text-[12px] leading-relaxed text-ink-muted">
              <p>Could not load conversations.</p>
              <button
                type="button"
                onClick={() => void refreshConversations()}
                className="mt-0.5 text-ink-secondary underline underline-offset-2 transition-colors hover:text-ink active:scale-[0.98]"
              >
                Retry
              </button>
            </div>
          ) : conversations.length === 0 ? (
            <p className="px-2.5 py-1.5 text-[12px] leading-relaxed text-ink-muted">
              No conversations yet.
            </p>
          ) : (
            conversations.map((conversation) => {
              const active = conversation.id === activeConversationId;
              const title = conversation.title?.trim() || "Untitled conversation";
              return (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => handleSelectConversation(conversation.id)}
                  title={title}
                  aria-current={active ? "true" : undefined}
                  className={`w-full truncate rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-colors active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                    active
                      ? "bg-subtle font-medium text-ink"
                      : "text-ink-secondary hover:bg-subtle hover:text-ink"
                  }`}
                >
                  {title}
                </button>
              );
            })
          )}
          {conversationsError && conversations.length > 0 ? (
            <p className="px-2.5 py-1 text-[11px] text-ink-muted">
              Refresh failed · showing cached
            </p>
          ) : null}
        </div>
      </div>

      <footer className="flex shrink-0 items-center gap-2 border-t border-hairline p-2.5">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-subtle text-[11px] font-medium text-ink-secondary"
        >
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] text-ink" title={email}>
            {email}
          </p>
          <p className="truncate text-[11px] text-ink-muted">{roleText}</p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {theme === "dark" ? (
              <Sun size={14} aria-hidden="true" />
            ) : (
              <Moon size={14} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
            aria-label={signingOut ? "Signing out" : "Sign out"}
            title={signingOut ? "Signing out…" : "Sign out"}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            {signingOut ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <LogOut size={14} aria-hidden="true" />
            )}
          </button>
        </div>
      </footer>
    </aside>
  );
}
