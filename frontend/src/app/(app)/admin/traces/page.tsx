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
    <div className="flex flex-col gap-xs rounded-lg border border-outline-variant bg-surface-container-lowest p-md">
      <span className="font-label text-label-sm uppercase tracking-wider text-outline">{label}</span>
      <span className="font-mono text-headline-lg text-on-surface tabular-nums">{value}</span>
      <span className="font-body text-body-sm text-on-surface-variant">{hint}</span>
    </div>
  );
}

function RestrictedState() {
  return (
    <section
      aria-label="403 Restricted"
      className="mx-auto flex w-full max-w-lg flex-col items-center gap-md rounded-lg border border-outline-variant bg-surface-container-lowest px-xl py-2xl text-center"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-error/20 bg-error-container text-error">
        <Lock size={22} aria-hidden="true" />
      </div>
      <span className="inline-flex items-center rounded-sm border border-error/20 bg-error-container px-sm py-0.5 font-mono text-mono-xs text-on-error-container">
        403 · FORBIDDEN
      </span>
      <h2 className="font-headline text-headline-md text-on-surface">Restricted</h2>
      <p className="max-w-md font-body text-body-md text-on-surface-variant">
        Administrator access is required for this resource. Your role is verified server-side from
        your Supabase session and profile; employee accounts cannot view audit traces.
      </p>
      <Link
        href="/"
        className="mt-sm inline-flex items-center gap-sm rounded bg-primary px-lg py-sm font-label text-label-lg text-on-primary transition-colors duration-state-change ease-state-change hover:bg-on-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        Return to Chat
        <ArrowRight size={15} aria-hidden="true" />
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
                className="inline-flex h-8 w-8 items-center justify-center rounded border border-outline-variant bg-surface-container-lowest text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-low hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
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

      <div className="min-h-0 flex-1 overflow-y-auto px-lg py-xl md:px-xl">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-lg">
          {loading ? (
            <ListSkeleton rows={6} />
          ) : restricted ? (
            <RestrictedState />
          ) : error ? (
            <ErrorBanner error={error} onRetry={refresh} />
          ) : orderedTraces.length === 0 ? (
            <div className="flex flex-col items-center gap-sm rounded-lg border border-dashed border-outline-variant bg-surface-container-lowest px-lg py-2xl text-center">
              <Activity size={22} className="text-outline" aria-hidden="true" />
              <p className="font-title text-title-md text-on-surface">No audit traces yet</p>
              <p className="font-body text-body-sm text-on-surface-variant">
                Traces appear after signed-in users send chat requests. Ask a question in Chat, then
                refresh this page.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-sm sm:grid-cols-3">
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

              <div className="overflow-x-auto rounded-lg border border-outline-variant bg-surface-container-lowest">
                <table className="w-full min-w-[1040px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-outline-variant bg-surface-container-low">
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
                          className="whitespace-nowrap px-md py-sm font-label text-label-sm uppercase tracking-wider text-outline"
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {orderedTraces.map((trace) => {
                      const safeTier = isTierUsed(trace.tier_fired) ? trace.tier_fired : null;
                      const chunkCount = Array.isArray(trace.retrieved_chunk_ids)
                        ? trace.retrieved_chunk_ids.length
                        : 0;
                      return (
                        <tr
                          key={trace.id}
                          className="align-top transition-colors duration-state-change ease-state-change hover:bg-surface"
                        >
                          <td className="whitespace-nowrap px-md py-sm font-mono text-mono-xs text-outline tabular-nums">
                            {formatUtc(trace.created_at)}
                          </td>
                          <td className="px-md py-sm">
                            <p
                              className="font-mono text-mono-xs text-on-surface"
                              title={trace.request_id}
                            >
                              {truncate(trace.request_id || "—", 26)}
                            </p>
                            <p className="mt-0.5 font-mono text-mono-xs text-outline">
                              role: {trace.user_role_snapshot}
                            </p>
                          </td>
                          <td className="px-md py-sm">
                            {safeTier ? (
                              <TierBadge tier={safeTier} />
                            ) : (
                              <span className="font-mono text-mono-xs text-outline">—</span>
                            )}
                          </td>
                          <td className="px-md py-sm font-mono text-mono-xs text-on-surface-variant">
                            {trace.matched_rule_key ?? "—"}
                          </td>
                          <td className="px-md py-sm font-mono text-mono-xs text-on-surface-variant tabular-nums">
                            {formatScore(trace.top_score, 4)}
                          </td>
                          <td className="px-md py-sm font-mono text-mono-xs text-on-surface-variant tabular-nums">
                            {formatMs(trace.latency_ms)}
                          </td>
                          <td className="px-md py-sm">
                            <div className="flex flex-wrap items-center gap-xs">
                              <span className="inline-flex items-center rounded-sm border border-outline-variant bg-surface px-xs py-0.5 font-mono text-mono-xs text-on-surface-variant tabular-nums">
                                {chunkCount} chunks
                              </span>
                              <span
                                className={`inline-flex items-center rounded-sm border px-xs py-0.5 font-mono text-mono-xs ${
                                  trace.pii_redacted
                                    ? "border-success/20 bg-success-container text-on-success-container"
                                    : "border-outline-variant bg-surface text-on-surface-variant"
                                }`}
                              >
                                pii_redacted: {trace.pii_redacted ? "true" : "false"}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-sm border px-xs py-0.5 font-mono text-mono-xs ${
                                  trace.injection_flagged
                                    ? "border-error/20 bg-error-container text-on-error-container"
                                    : "border-success/20 bg-success-container text-on-success-container"
                                }`}
                              >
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
