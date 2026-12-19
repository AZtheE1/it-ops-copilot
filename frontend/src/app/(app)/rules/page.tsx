"use client";

import { Lightbulb, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { RoleBadge } from "@/components/Badges";
import { ErrorBanner } from "@/components/ErrorBanner";
import { ListSkeleton } from "@/components/ListSkeleton";
import { PageHeader } from "@/components/PageHeader";
import { getRules } from "@/lib/api";
import { toApiError, type ApiError } from "@/lib/errors";
import { titleCase } from "@/lib/format";
import type { RuleRow } from "@/lib/types";

function sortByPriority(rules: RuleRow[]): RuleRow[] {
  return [...rules].sort((left, right) => {
    const leftPriority = Number.isFinite(left.priority) ? left.priority : 100;
    const rightPriority = Number.isFinite(right.priority) ? right.priority : 100;
    return leftPriority - rightPriority;
  });
}

function RulesContent() {
  const { token, role, roleLoading } = useAuth();
  const [rules, setRules] = useState<RuleRow[]>([]);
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
    getRules(token)
      .then((rows) => {
        if (!cancelled) {
          setRules(Array.isArray(rows) ? rows : []);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setRules([]);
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
  const orderedRules = sortByPriority(rules);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Rules"
        actions={
          <>
            <RoleBadge role={role} loading={roleLoading} />
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              aria-label="Refresh rules"
              title="Refresh rules"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                className={loading ? "animate-spin" : ""}
                aria-hidden="true"
              />
            </button>
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-4xl flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3 md:px-6">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-medium text-ink">Active Tier-1 rules</span>
              <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                {loading ? "…" : orderedRules.length}
              </span>
            </div>
            <p className="text-[12px] text-ink-muted">
              Priority ordered · lower priority fires first · zero LLM cost
            </p>
          </div>

          {error ? (
            <ErrorBanner error={error} onRetry={refresh} className="mx-4 mt-3 rounded-md md:mx-6" />
          ) : null}

          {loading ? (
            <ListSkeleton rows={4} />
          ) : error ? null : orderedRules.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-4 py-16 text-center">
              <p className="text-[13px] font-medium text-ink">No active rules</p>
              <p className="max-w-md text-[12px] leading-relaxed text-ink-muted">
                No active Tier-1 rules were returned for this domain. Deterministic rule matches
                will fall through to the semantic cache and retrieval tiers.
              </p>
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-hairline">
              {orderedRules.map((rule) => {
                const patterns = Array.isArray(rule.patterns) ? rule.patterns : [];
                return (
                  <article
                    key={rule.id}
                    className="flex flex-col gap-2.5 px-4 py-4 md:px-6"
                  >
                    <header className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                          priority {rule.priority}
                        </span>
                        <span className="break-all font-mono text-[12px] text-ink">
                          {rule.rule_key}
                        </span>
                        <span className="font-mono text-[11px] text-ink-muted">
                          {rule.match_type}
                        </span>
                      </div>
                      <span className="text-[11px] text-ink-muted">
                        {titleCase(rule.category)}
                      </span>
                    </header>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[11px] uppercase tracking-wider text-ink-muted">
                        Patterns
                      </span>
                      {patterns.length > 0 ? (
                        patterns.map((pattern, index) => (
                          <code
                            key={`${rule.id}-pattern-${index}`}
                            className="inline-flex max-w-full items-center break-all rounded bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary"
                          >
                            {String(pattern)}
                          </code>
                        ))
                      ) : (
                        <span className="font-mono text-[11px] text-ink-muted">—</span>
                      )}
                    </div>

                    <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-ink">
                      {rule.reply_text}
                    </p>

                    {rule.action_hint ? (
                      <div className="flex items-start gap-2 border-l-2 border-hairline pl-3">
                        <Lightbulb
                          size={13}
                          className="mt-0.5 shrink-0 text-ink-muted"
                          aria-hidden="true"
                        />
                        <p className="text-[12px] leading-relaxed text-ink-secondary">
                          <span className="font-medium text-ink">Action hint: </span>
                          {rule.action_hint}
                        </p>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function RulesPage() {
  return <RulesContent />;
}
