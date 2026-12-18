"use client";

import { Globe, ShieldCheck } from "lucide-react";

import type { TierUsed, UserRole } from "@/lib/types";

const TIER_STYLES: Record<TierUsed, { label: string; className: string; dotClassName: string }> = {
  tier1_rule: {
    label: "Tier 1 · Rule",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
    dotClassName: "bg-emerald-600",
  },
  tier2_cache: {
    label: "Tier 2 · Cache",
    className: "border-sky-200 bg-sky-50 text-sky-800",
    dotClassName: "bg-sky-600",
  },
  tool_call: {
    label: "Tool Call",
    className: "border-amber-200 bg-amber-50 text-amber-800",
    dotClassName: "bg-amber-600",
  },
  tier3_rag_llm: {
    label: "Tier 3 · Hybrid RAG",
    className: "border-primary/20 bg-primary-container text-on-primary-container",
    dotClassName: "bg-primary",
  },
  refusal: {
    label: "Refusal",
    className: "border-rose-200 bg-rose-50 text-rose-800",
    dotClassName: "bg-rose-600",
  },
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

export function TierBadge({ tier, className = "" }: { tier: TierUsed; className?: string }) {
  const style = TIER_STYLES[tier];
  return (
    <span
      className={`inline-flex items-center gap-xs whitespace-nowrap rounded-full border px-sm py-0.5 font-label text-label-sm ${style.className} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dotClassName}`} aria-hidden="true" />
      {style.label}
    </span>
  );
}

export function TierKeyBadge({ tier, active }: { tier: TierUsed; active: boolean }) {
  const style = TIER_STYLES[tier];
  return (
    <span
      className={`inline-flex items-center rounded-sm border px-xs py-0.5 font-mono text-mono-xs ${
        active
          ? style.className
          : "border-outline-variant bg-surface text-outline"
      }`}
      title={style.label}
    >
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
      <span className="inline-flex shrink-0 items-center gap-xs rounded-sm border border-primary/20 bg-primary-container px-sm py-0.5 text-on-primary-container">
        <ShieldCheck size={14} className="text-primary" aria-hidden="true" />
        <span className="font-label text-label-sm">Public + Admin Runbooks</span>
      </span>
    );
  }
  if (role === "employee") {
    return (
      <span className="inline-flex shrink-0 items-center gap-xs rounded-sm border border-outline-variant bg-surface-container-low px-sm py-0.5 text-on-surface-variant">
        <Globe size={14} className="text-outline" aria-hidden="true" />
        <span className="font-label text-label-sm">Public Docs</span>
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-xs rounded-sm border border-outline-variant bg-surface-container-low px-sm py-0.5 text-on-surface-variant">
      <Globe size={14} className="text-outline" aria-hidden="true" />
      <span className="font-label text-label-sm">
        {verifying ? "Verifying scope…" : "Scope unavailable"}
      </span>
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
    return (
      <span className="inline-flex items-center rounded-sm border border-outline-variant bg-surface px-sm py-0.5 font-mono text-mono-xs text-outline">
        Verifying role…
      </span>
    );
  }
  if (role === "it_admin") {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm border border-primary/20 bg-primary-container px-sm py-0.5 font-mono text-mono-xs text-on-primary-container">
        <ShieldCheck size={12} aria-hidden="true" />
        IT Admin
      </span>
    );
  }
  if (role === "employee") {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm border border-success/20 bg-success-container px-sm py-0.5 font-mono text-mono-xs text-on-success-container">
        <Globe size={12} aria-hidden="true" />
        Employee
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-sm border border-warning/20 bg-warning-container px-sm py-0.5 font-mono text-mono-xs text-on-warning-container">
      Role unavailable
    </span>
  );
}

export function AccessLevelBadge({ level }: { level: string }) {
  const isAdmin = level === "it_admin";
  return (
    <span
      className={`inline-flex items-center rounded-sm border px-xs py-0.5 font-mono text-mono-xs ${
        isAdmin
          ? "border-warning/20 bg-warning-container text-on-warning-container"
          : "border-success/20 bg-success-container text-on-success-container"
      }`}
    >
      {level}
    </span>
  );
}
