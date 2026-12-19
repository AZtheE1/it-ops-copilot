"use client";

import { Globe, ShieldCheck } from "lucide-react";

import type { TierUsed, UserRole } from "@/lib/types";

interface TierStyle {
  label: string;
  dotClass: string;
}

const TIER_STYLES: Record<TierUsed, TierStyle> = {
  tier1_rule: { label: "Tier 1 · Rule", dotClass: "bg-tier1" },
  tier2_cache: { label: "Tier 2 · Cache", dotClass: "bg-tier2" },
  tool_call: { label: "Tool Call", dotClass: "bg-tool" },
  tier3_rag_llm: { label: "Tier 3 · RAG", dotClass: "bg-tier3" },
  refusal: { label: "Refusal", dotClass: "bg-refusal" },
};

export const ALL_TIERS: TierUsed[] = [
  "tier1_rule",
  "tier2_cache",
  "tool_call",
  "tier3_rag_llm",
  "refusal",
];

export function tierLabel(tier: TierUsed): string {
  return TIER_STYLES[tier].label;
}

export function tierDotClass(tier: TierUsed): string {
  return TIER_STYLES[tier].dotClass;
}

export function TierBadge({ tier, className = "" }: { tier: TierUsed; className?: string }) {
  const style = TIER_STYLES[tier];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] text-ink-secondary ${className}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dotClass}`} aria-hidden="true" />
      {style.label}
    </span>
  );
}

export function TierKeyBadge({ tier, active }: { tier: TierUsed; active: boolean }) {
  const style = TIER_STYLES[tier];
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-[11px] ${
        active ? "text-ink" : "text-ink-muted"
      }`}
      title={style.label}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dotClass} ${
          active ? "" : "opacity-40"
        }`}
        aria-hidden="true"
      />
      {tier}
    </span>
  );
}

export function ScopeBadge({
  role,
  verifying = false,
}: {
  role: UserRole | null;
  verifying?: boolean;
}) {
  if (role === "it_admin") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-ink-muted">
        <ShieldCheck size={13} aria-hidden="true" />
        <span>Public + Admin Runbooks</span>
      </span>
    );
  }
  if (role === "employee") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-ink-muted">
        <Globe size={13} aria-hidden="true" />
        <span>Public Docs</span>
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-ink-muted">
      <Globe size={13} aria-hidden="true" />
      <span>{verifying ? "Verifying scope…" : "Scope unavailable"}</span>
    </span>
  );
}

export function RoleBadge({
  role,
  loading,
}: {
  role: UserRole | null;
  loading: boolean;
}) {
  if (loading) {
    return <span className="font-mono text-[11px] text-ink-muted">Verifying role…</span>;
  }
  if (role === "it_admin") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-secondary">
        <ShieldCheck size={13} aria-hidden="true" />
        IT Admin
      </span>
    );
  }
  if (role === "employee") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-secondary">
        <Globe size={13} aria-hidden="true" />
        Employee
      </span>
    );
  }
  return <span className="font-mono text-[11px] text-ink-muted">Role unavailable</span>;
}

export function AccessLevelBadge({ level }: { level: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-secondary">
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          level === "it_admin" ? "bg-ink" : "bg-ink-muted"
        }`}
        aria-hidden="true"
      />
      {level}
    </span>
  );
}
