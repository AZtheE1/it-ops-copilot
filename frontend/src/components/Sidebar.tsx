"use client";

import {
  AlertTriangle,
  BookOpen,
  ListTree,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Ticket,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { RoleBadge } from "@/components/Badges";
import { useCopilot } from "@/components/CopilotProvider";
import { getHealth } from "@/lib/api";
import { describeApiError } from "@/lib/errors";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  admin?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Chat", icon: MessageSquare },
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

function HealthPill() {
  const { status, version } = useBackendHealth();
  const online = status === "online";
  const checking = status === "checking";
  const pillClass = online
    ? "border-success/20 bg-success-container text-on-success-container"
    : checking
      ? "border-outline-variant bg-surface-container-low text-on-surface-variant"
      : "border-error/20 bg-error-container text-on-error-container";
  const dotClass = online ? "bg-success" : checking ? "animate-pulse bg-outline" : "bg-error";
  const label = online ? "API Online" : checking ? "Checking API" : "API Offline";

  return (
    <div className="flex items-center justify-between gap-sm">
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
        className={`inline-flex items-center gap-xs rounded-full border px-sm py-0.5 ${pillClass}`}
      >
        <span className={`inline-block h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
        <span className="font-label text-label-sm">{label}</span>
      </span>
      <span className="font-mono text-mono-xs text-outline tabular-nums">
        {version ? `v${version}` : checking ? "…" : "offline"}
      </span>
    </div>
  );
}

export function Sidebar({ open }: { open: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, role, roleLoading, signOut } = useAuth();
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

  if (!open) {
    return null;
  }

  const email = user?.email ?? "Signed in";
  const initial = email.trim().charAt(0).toUpperCase() || "U";

  const handleNewChat = () => {
    if (chatBusy) {
      return;
    }
    startNewChat();
    if (pathname !== "/") {
      router.push("/");
    }
  };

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
      className="flex h-dvh w-[260px] shrink-0 flex-col border-r border-outline-variant bg-surface-container-lowest"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-lg p-lg">
        <div className="flex flex-col gap-sm">
          <div className="flex items-center gap-sm">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-primary text-on-primary">
              <Sparkles size={15} aria-hidden="true" />
            </div>
            <span className="truncate font-title text-title-md tracking-tight text-on-surface">
              Northstar IT Copilot
            </span>
          </div>
          <HealthPill />
        </div>

        <button
          type="button"
          onClick={handleNewChat}
          disabled={chatBusy}
          className="inline-flex w-full items-center justify-center gap-sm rounded bg-primary px-md py-sm font-label text-label-lg text-on-primary transition-colors duration-state-change ease-state-change hover:bg-on-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {chatBusy ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <Plus size={16} aria-hidden="true" />
          )}
          New Chat
        </button>

        <nav className="flex flex-col gap-xs" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const lockedForEmployee = Boolean(item.admin) && role !== "it_admin";
            const Icon = lockedForEmployee ? Lock : item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center justify-between gap-sm rounded px-sm py-sm transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  active
                    ? "bg-primary-container text-on-primary-container"
                    : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                }`}
              >
                <span className="flex items-center gap-sm font-label text-label-md">
                  <Icon
                    size={16}
                    className={active ? "text-primary" : "text-outline"}
                    aria-hidden="true"
                  />
                  {item.label}
                </span>
                {item.admin ? (
                  <span
                    className={`font-mono text-mono-xs ${
                      active ? "text-primary" : "text-outline"
                    }`}
                  >
                    {role === "it_admin" ? "admin" : "locked"}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="flex min-h-0 flex-1 flex-col gap-xs">
          <div className="flex items-center justify-between gap-sm px-sm">
            <span className="font-label text-label-sm uppercase tracking-wider text-outline">
              Recent
            </span>
            <button
              type="button"
              onClick={() => void refreshConversations()}
              disabled={conversationsLoading}
              aria-label="Refresh conversations"
              title="Refresh conversations"
              className="inline-flex h-6 w-6 items-center justify-center rounded text-outline transition-colors duration-state-change ease-state-change hover:bg-surface-container-low hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                size={13}
                className={conversationsLoading ? "animate-spin" : ""}
                aria-hidden="true"
              />
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-xs overflow-y-auto pr-xs">
            {conversationsLoading && conversations.length === 0 ? (
              <div className="flex flex-col gap-xs" aria-hidden="true">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div
                    key={index}
                    className="h-8 animate-pulse rounded bg-surface-container-low"
                  />
                ))}
              </div>
            ) : conversationsError && conversations.length === 0 ? (
              <div
                role="alert"
                className="flex flex-col gap-xs rounded border border-error/20 bg-error-container px-sm py-sm text-on-error-container"
              >
                <p className="font-label text-label-sm">
                  {describeApiError(conversationsError).title}
                </p>
                <p className="font-mono text-mono-xs">{conversationsError.code}</p>
                <button
                  type="button"
                  onClick={() => void refreshConversations()}
                  className="mt-xs inline-flex w-fit items-center rounded border border-error/20 bg-surface-container-lowest px-sm py-0.5 font-label text-label-sm transition-colors hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Retry
                </button>
              </div>
            ) : conversations.length === 0 ? (
              <p className="px-sm py-xs font-body text-body-sm text-on-surface-variant">
                No conversations yet. Start a new chat or send your first prompt.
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
                    className={`flex w-full items-center justify-between gap-sm rounded px-sm py-sm text-left transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                      active
                        ? "bg-primary-container font-label text-label-lg text-on-primary-container"
                        : "font-body text-body-sm text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                    }`}
                  >
                    <span className="truncate">{title}</span>
                    {active ? (
                      <MessageSquare size={13} className="shrink-0 text-primary" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })
            )}
            {conversationsError && conversations.length > 0 ? (
              <p className="flex items-start gap-xs px-sm py-xs font-body text-body-sm text-error">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  Refresh failed ({conversationsError.code}). Showing cached conversations.
                </span>
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <footer className="flex shrink-0 flex-col gap-md border-t border-outline-variant p-lg">
        <div className="flex min-w-0 items-center gap-sm">
          <div
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-outline-variant bg-surface-container-low font-label text-label-sm text-on-surface-variant"
          >
            {initial}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-body text-body-sm text-on-surface" title={email}>
              {email}
            </p>
            <div className="mt-xs">
              <RoleBadge role={role} loading={roleLoading} />
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
          className="inline-flex w-full items-center justify-center gap-sm rounded border border-outline-variant bg-surface-container-lowest px-md py-sm font-label text-label-md text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-low hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {signingOut ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <LogOut size={14} aria-hidden="true" />
          )}
          {signingOut ? "Signing out…" : "Sign Out"}
        </button>
      </footer>
    </aside>
  );
}
