"use client";

import { Lightbulb, ListTree, RefreshCw } from "lucide-react";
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
              className="inline-flex h-8 w-8 items-center justify-center rounded border border-outline-variant bg-surface-container-lowest text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-low hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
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

      <div className="min-h-0 flex-1 overflow-y-auto px-lg py-xl md:px-xl">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-lg">
          <div className="flex flex-wrap items-center justify-between gap-sm rounded-md border border-outline-variant bg-surface-container-lowest px-md py-sm">
            <div className="flex items-center gap-sm">
              <ListTree size={15} className="text-primary" aria-hidden="true" />
              <span className="font-label text-label-md text-on-surface">Active Tier-1 rules</span>
              <span className="inline-flex min-w-[28px] items-center justify-center rounded-full border border-outline-variant bg-surface-container-low px-sm py-0.5 font-mono text-mono-xs text-on-surface-variant tabular-nums">
                {loading ? "…" : orderedRules.length}
              </span>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              Priority ordered · lower priority fires first · zero LLM cost
            </p>
          </div>

          {error ? <ErrorBanner error={error} onRetry={refresh} /> : null}

          {loading ? (
            <ListSkeleton rows={4} />
          ) : error ? null : orderedRules.length === 0 ? (
            <div className="flex flex-col items-center gap-sm rounded-lg border border-dashed border-outline-variant bg-surface-container-lowest px-lg py-2xl text-center">
              <ListTree size={22} className="text-outline" aria-hidden="true" />
              <p className="font-title text-title-md text-on-surface">No active rules</p>
              <p className="font-body text-body-sm text-on-surface-variant">
                No active Tier-1 rules were returned for this domain. Deterministic rule matches
                will fall through to the semantic cache and retrieval tiers.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-md">
              {orderedRules.map((rule) => {
                const patterns = Array.isArray(rule.patterns) ? rule.patterns : [];
                return (
                  <article
                    key={rule.id}
                    className="flex flex-col gap-md rounded-lg border border-outline-variant bg-surface-container-lowest p-lg"
                  >
                    <header className="flex flex-wrap items-start justify-between gap-sm">
                      <div className="flex min-w-0 flex-wrap items-center gap-sm">
                        <span className="inline-flex items-center rounded-sm border border-primary/20 bg-primary-container px-sm py-0.5 font-mono text-mono-xs text-on-primary-container tabular-nums">
                          priority {rule.priority}
                        </span>
                        <span className="break-all font-mono text-mono-md text-on-surface">
                          {rule.rule_key}
                        </span>
                        <span className="font-mono text-mono-xs text-outline">
                          {rule.match_type}
                        </span>
                      </div>
                      <span className="inline-flex items-center rounded-full border border-outline-variant bg-surface-container-low px-sm py-0.5 font-label text-label-sm text-on-surface-variant">
                        {titleCase(rule.category)}
                      </span>
                    </header>

                    <div className="flex flex-wrap items-center gap-xs">
                      <span className="mr-xs font-label text-label-sm uppercase tracking-wider text-outline">
                        Patterns
                      </span>
                      {patterns.length > 0 ? (
                        patterns.map((pattern, index) => (
                          <code
                            key={`${rule.id}-pattern-${index}`}
                            className="inline-flex max-w-full items-center break-all rounded-sm border border-outline-variant bg-surface px-xs py-0.5 font-mono text-mono-xs text-on-surface"
                          >
                            {String(pattern)}
                          </code>
                        ))
                      ) : (
                        <span className="font-mono text-mono-xs text-outline">—</span>
                      )}
                    </div>

                    <p className="whitespace-pre-wrap break-words font-body text-body-md text-on-surface">
                      {rule.reply_text}
                    </p>

                    {rule.action_hint ? (
                      <div className="flex items-start gap-sm rounded-md border border-primary/15 bg-primary-container/60 px-md py-sm text-on-primary-container">
                        <Lightbulb size={15} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                        <p className="font-body text-body-sm">
                          <span className="font-label text-label-sm">Action hint: </span>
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
