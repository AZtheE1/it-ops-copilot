"use client";

import { Activity, ArrowRight, Lock, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { RoleBadge, TierBadge } from "@/components/Badges";
import { ErrorBanner } from "@/components/ErrorBanner";
import { ListSkeleton } from "@/components/ListSkeleton";
import { PageHeader } from "@/components/PageHeader";
import { getAdminTraces } from "@/lib/api";
import { toApiError, type ApiError } from "@/lib/errors";
import { formatMs, formatScore, formatUtc, truncate } from "@/lib/format";
import { isTierUsed } from "@/lib/messages";
import type { AuditTrace } from "@/lib/types";

function SummaryTile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="flex flex-col gap-1 px-4 py-4 md:px-6">
      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
        {label}
      </span>
      <span className="font-mono text-[22px] leading-7 text-ink tabular-nums">{value}</span>
      <span className="text-[12px] text-ink-muted">{hint}</span>
    </div>
  );
}

function RestrictedState() {
  return (
    <section
      aria-label="403 Restricted"
      className="mx-auto flex w-full max-w-md flex-col items-center gap-2.5 px-4 py-20 text-center"
    >
      <Lock size={20} className="text-ink-muted" aria-hidden="true" />
      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-refusal" aria-hidden="true" />
        403 · FORBIDDEN
      </span>
      <h2 className="text-[18px] font-semibold tracking-tight text-ink">Restricted</h2>
      <p className="text-[13px] leading-relaxed text-ink-secondary">
        Administrator access is required for this resource. Your role is verified server-side from
        your Supabase session and profile; employee accounts cannot view audit traces.
      </p>
      <Link
        href="/"
        className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-2 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        Return to Chat
        <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </section>
  );
}

function TracesContent() {
  const { token, role, roleLoading } = useAuth();
  const [traces, setTraces] = useState<AuditTrace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!token) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    getAdminTraces(token)
      .then((rows) => {
        if (!cancelled) {
          setTraces(Array.isArray(rows) ? rows : []);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setTraces([]);
          setError(toApiError(caught));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, reloadKey]);

  const refresh = () => setReloadKey((current) => current + 1);
  const restricted = error !== null && (error.status === 403 || error.code === "FORBIDDEN");
  const orderedTraces = [...traces].sort((left, right) =>
    String(right.created_at ?? "").localeCompare(String(left.created_at ?? "")),
  );
  const tier1Count = orderedTraces.filter((trace) => trace.tier_fired === "tier1_rule").length;
  const guardrailCount = orderedTraces.filter(
    (trace) => trace.injection_flagged || trace.tier_fired === "refusal",
  ).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Admin Traces"
        actions={
          <>
            <RoleBadge role={role} loading={roleLoading} />
            {!restricted ? (
              <button
                type="button"
                onClick={refresh}
                disabled={loading}
                aria-label="Refresh admin traces"
                title="Refresh admin traces"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw
                  size={14}
                  className={loading ? "animate-spin" : ""}
                  aria-hidden="true"
                />
              </button>
            ) : null}
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-7xl flex-col">
          {loading ? (
            <ListSkeleton rows={6} />
          ) : restricted ? (
            <RestrictedState />
          ) : error ? (
            <ErrorBanner error={error} onRetry={refresh} className="mx-4 mt-3 rounded-md md:mx-6" />
          ) : orderedTraces.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-4 py-16 text-center">
              <Activity size={20} className="text-ink-muted" aria-hidden="true" />
              <p className="text-[13px] font-medium text-ink">No audit traces yet</p>
              <p className="max-w-md text-[12px] leading-relaxed text-ink-muted">
                Traces appear after signed-in users send chat requests. Ask a question in Chat, then
                refresh this page.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 divide-y divide-hairline border-b border-hairline sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <SummaryTile
                  label="Latest traces"
                  value={String(orderedTraces.length)}
                  hint="Newest first · up to 50 per request"
                />
                <SummaryTile
                  label="Tier-1 rule matches"
                  value={String(tier1Count)}
                  hint="Deterministic · zero LLM cost"
                />
                <SummaryTile
                  label="Guardrail activity"
                  value={String(guardrailCount)}
                  hint="Injection flagged or refusal tier"
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[1040px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-hairline">
                      {[
                        "Time (UTC)",
                        "Request / role",
                        "Tier fired",
                        "Matched rule",
                        "Top score",
                        "Latency",
                        "Retrieval & safety",
                      ].map((label) => (
                        <th
                          key={label}
                          className="whitespace-nowrap px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-ink-muted"
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {orderedTraces.map((trace) => {
                      const safeTier = isTierUsed(trace.tier_fired) ? trace.tier_fired : null;
                      const chunkCount = Array.isArray(trace.retrieved_chunk_ids)
                        ? trace.retrieved_chunk_ids.length
                        : 0;
                      return (
                        <tr
                          key={trace.id}
                          className="align-top transition-colors hover:bg-subtle/60"
                        >
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] tabular-nums text-ink-muted">
                            {formatUtc(trace.created_at)}
                          </td>
                          <td className="px-4 py-2.5">
                            <p
                              className="font-mono text-[11px] text-ink"
                              title={trace.request_id}
                            >
                              {truncate(trace.request_id || "—", 26)}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                              role: {trace.user_role_snapshot}
                            </p>
                          </td>
                          <td className="px-4 py-2.5">
                            {safeTier ? (
                              <TierBadge tier={safeTier} />
                            ) : (
                              <span className="font-mono text-[11px] text-ink-muted">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-ink-secondary">
                            {trace.matched_rule_key ?? "—"}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-ink-secondary">
                            {formatScore(trace.top_score, 4)}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-ink-secondary">
                            {formatMs(trace.latency_ms)}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-ink-muted">
                              <span className="tabular-nums">{chunkCount} chunks</span>
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    trace.pii_redacted ? "bg-tier1" : "bg-ink-muted/50"
                                  }`}
                                  aria-hidden="true"
                                />
                                pii_redacted: {trace.pii_redacted ? "true" : "false"}
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    trace.injection_flagged ? "bg-refusal" : "bg-tier1"
                                  }`}
                                  aria-hidden="true"
                                />
                                injection_flagged: {trace.injection_flagged ? "true" : "false"}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminTracesPage() {
  return <TracesContent />;
}
