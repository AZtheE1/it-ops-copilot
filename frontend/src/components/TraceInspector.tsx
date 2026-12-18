"use client";

import { FileText, Telescope, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { ALL_TIERS, AccessLevelBadge, TierBadge, TierKeyBadge } from "@/components/Badges";
import { formatMs, formatNumber, formatScore, formatUsd } from "@/lib/format";
import {
  buildReplyExcerpt,
  isFullCitation,
  normalizeSectionToken,
  safeJsonStringify,
} from "@/lib/messages";
import type { MessageCitation, UiMessage } from "@/lib/types";

export interface CitationFocus {
  messageId: string;
  docCode: string;
  section: string | null;
  nonce: number;
}

interface CitationView {
  index: number;
  citation: MessageCitation;
  docCode: string;
  section: string | null;
  docTitle: string | null;
  accessLevel: string | null;
  chunkId: string | null;
  rrfScore: number | null;
  vecSim: number | null;
  ftsRank: number | null;
}

function toCitationView(citation: MessageCitation, index: number): CitationView {
  if (isFullCitation(citation)) {
    return {
      index,
      citation,
      docCode: citation.doc_code,
      section: citation.section || null,
      docTitle: citation.doc_title || null,
      accessLevel: citation.access_level || "public",
      chunkId: citation.chunk_id || null,
      rrfScore: citation.rrf_score,
      vecSim: citation.vec_sim,
      ftsRank: citation.fts_rank,
    };
  }
  return {
    index,
    citation,
    docCode: citation.doc_code,
    section: citation.section ?? null,
    docTitle: null,
    accessLevel: null,
    chunkId: null,
    rrfScore: null,
    vecSim: null,
    ftsRank: null,
  };
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-xs rounded border border-outline-variant bg-surface p-sm">
      <span className="font-label text-label-sm text-outline">{label}</span>
      <span className="font-mono text-mono-md text-on-surface tabular-nums">{value}</span>
    </div>
  );
}

function CitationCard({
  view,
  reply,
  expanded,
  onToggle,
}: {
  view: CitationView;
  reply: string;
  expanded: boolean;
  onToggle: (key: string, open: boolean) => void;
}) {
  const key = `c-${view.index}`;
  return (
    <details
      id={`inspector-citation-${key}`}
      open={expanded}
      onToggle={(event) => onToggle(key, event.currentTarget.open)}
      className={`group rounded-md border bg-surface p-md transition-colors duration-state-change ease-state-change ${
        expanded ? "border-primary/40" : "border-outline-variant"
      }`}
    >
      <summary className="flex cursor-pointer list-none flex-col gap-xs [&::-webkit-details-marker]:hidden">
        <span className="flex items-start justify-between gap-sm">
          <span className="break-words font-mono text-mono-sm text-primary">
            {view.docCode}
            {view.section ? ` · ${view.section}` : ""}
          </span>
          {view.accessLevel ? (
            <AccessLevelBadge level={view.accessLevel} />
          ) : (
            <span className="inline-flex shrink-0 items-center rounded-sm border border-outline-variant bg-surface-container-low px-xs py-0.5 font-mono text-mono-xs text-on-surface-variant">
              cache
            </span>
          )}
        </span>
        {view.docTitle ? (
          <span className="font-title text-title-md text-on-surface">{view.docTitle}</span>
        ) : null}
        <span className="flex flex-wrap items-center gap-x-md gap-y-xs pt-xs font-mono text-mono-xs text-outline tabular-nums">
          <span>RRF: {formatScore(view.rrfScore, 4)}</span>
          <span>Vec: {formatScore(view.vecSim, 3)}</span>
          <span>FTS: {formatScore(view.ftsRank, 4)}</span>
          <span className="ml-auto text-primary opacity-0 transition-opacity group-open:opacity-100">
            Collapse
          </span>
        </span>
      </summary>

      <div className="mt-sm flex flex-col gap-sm border-t border-outline-variant pt-sm">
        <div>
          <p className="font-label text-label-sm uppercase tracking-wider text-outline">Answer excerpt</p>
          <p className="mt-xs font-body text-body-sm italic text-on-surface-variant">
            {`“${buildReplyExcerpt(reply, view.docCode)}”`}
          </p>
        </div>
        {isFullCitation(view.citation) ? (
          <dl className="grid grid-cols-2 gap-x-md gap-y-xs font-mono text-mono-xs">
            <div className="col-span-2 min-w-0">
              <dt className="text-outline">chunk_id</dt>
              <dd className="break-all text-on-surface-variant">{view.chunkId ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-outline">rrf_score</dt>
              <dd className="tabular-nums text-on-surface-variant">{formatScore(view.rrfScore, 4)}</dd>
            </div>
            <div>
              <dt className="text-outline">vec_sim</dt>
              <dd className="tabular-nums text-on-surface-variant">{formatScore(view.vecSim, 3)}</dd>
            </div>
            <div>
              <dt className="text-outline">fts_rank</dt>
              <dd className="tabular-nums text-on-surface-variant">{formatScore(view.ftsRank, 4)}</dd>
            </div>
            <div>
              <dt className="text-outline">access_level</dt>
              <dd className="text-on-surface-variant">{view.accessLevel ?? "—"}</dd>
            </div>
          </dl>
        ) : (
          <p className="font-mono text-mono-xs text-outline">
            Tier-2 cache citation · retrieval scores are not stored.
          </p>
        )}
      </div>
    </details>
  );
}

export function TraceInspector({
  message,
  focus,
  onClose,
}: {
  message: UiMessage | null;
  focus: CitationFocus | null;
  onClose: () => void;
}) {
  const citations = useMemo(() => (message?.citations ?? []).map(toCitationView), [message]);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const messageId = message?.id ?? null;

  useEffect(() => {
    setExpandedKey(null);
  }, [messageId]);

  useEffect(() => {
    if (!focus || !message || message.id !== focus.messageId) {
      return;
    }
    const docMatches = citations.filter(
      (view) => view.docCode.toUpperCase() === focus.docCode.toUpperCase(),
    );
    if (docMatches.length === 0) {
      return;
    }
    const wantedSection = normalizeSectionToken(focus.section);
    const matched =
      (wantedSection
        ? docMatches.find((view) => normalizeSectionToken(view.section) === wantedSection)
        : undefined) ?? docMatches[0];
    const key = `c-${matched.index}`;
    setExpandedKey(key);
    const timer = window.setTimeout(() => {
      document
        .getElementById(`inspector-citation-${key}`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focus, message, citations]);

  const handleToggle = (key: string, open: boolean) => {
    setExpandedKey((current) => (open ? key : current === key ? null : current));
  };

  const piiRedacted = message?.pii_redacted ?? null;
  const injectionFlagged = message?.injection_flagged ?? null;
  const piiLabel = piiRedacted === null ? "N/A" : piiRedacted ? "Yes" : "No";
  const injectionLabel = injectionFlagged === null ? "N/A" : injectionFlagged ? "Flagged" : "Safe";

  return (
    <aside
      aria-label="Trace Inspector"
      className="flex h-full w-[340px] max-w-[85vw] shrink-0 flex-col border-l border-outline-variant bg-surface-container-lowest"
    >
      <header className="flex h-14 shrink-0 items-center justify-between gap-sm border-b border-outline-variant px-lg">
        <div className="flex items-center gap-sm">
          <Telescope size={16} className="text-primary" aria-hidden="true" />
          <h2 className="font-title text-title-md text-on-surface">Trace Inspector</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Trace Inspector"
          className="inline-flex h-8 w-8 items-center justify-center rounded border border-outline-variant bg-surface-container-lowest text-on-surface-variant transition-colors duration-state-change ease-state-change hover:bg-surface-container-low hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>

      {!message ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-md px-lg py-2xl text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-outline-variant bg-surface text-primary">
            <Telescope size={18} aria-hidden="true" />
          </div>
          <div>
            <p className="font-title text-title-md text-on-surface">No reply selected</p>
            <p className="mt-xs font-body text-body-sm text-on-surface-variant">
              Send a message or select an assistant reply to inspect its routing decision, retrieved
              citations, and telemetry.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-lg overflow-y-auto p-lg">
          <section className="flex flex-col gap-md rounded-md border border-outline-variant bg-surface-container-lowest p-md">
            <header className="flex flex-wrap items-center justify-between gap-xs">
              <h3 className="font-label text-label-md uppercase tracking-wider text-on-surface">
                Routing Decision
              </h3>
              {message.tier_used ? (
                <TierBadge tier={message.tier_used} />
              ) : (
                <span className="inline-flex items-center rounded-full border border-outline-variant bg-surface-container-low px-sm py-0.5 font-label text-label-sm text-on-surface-variant">
                  Tier unavailable
                </span>
              )}
            </header>

            <div className="flex flex-wrap items-center gap-xs">
              {ALL_TIERS.map((tier) => (
                <TierKeyBadge key={tier} tier={tier} active={message.tier_used === tier} />
              ))}
            </div>

            <dl className="flex flex-col gap-sm">
              <div className="flex items-start justify-between gap-sm">
                <dt className="font-body text-body-sm text-on-surface-variant">tier_used</dt>
                <dd className="text-right font-mono text-mono-xs text-on-surface">
                  {message.tier_used ?? "—"}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-sm">
                <dt className="font-body text-body-sm text-on-surface-variant">matched_rule_key</dt>
                <dd
                  className="text-right font-mono text-mono-xs text-on-surface"
                  title={
                    message.matched_rule_key
                      ? undefined
                      : "Returned on live chat responses; not stored on persisted messages."
                  }
                >
                  {message.matched_rule_key ?? "—"}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-xs">
              <div className="flex items-center justify-between gap-sm">
                <span className="font-body text-body-sm text-on-surface-variant">tool_calls</span>
                <span className="font-mono text-mono-xs text-outline tabular-nums">
                  {message.tool_calls.length}
                </span>
              </div>
              <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded border border-outline-variant bg-surface p-sm font-mono text-mono-xs text-on-surface-variant">
                {safeJsonStringify(message.tool_calls)}
              </pre>
            </div>
          </section>

          <section className="flex flex-col gap-md rounded-md border border-outline-variant bg-surface-container-lowest p-md">
            <header className="flex items-center justify-between gap-sm">
              <h3 className="font-label text-label-md uppercase tracking-wider text-on-surface">
                Retrieved Citations
              </h3>
              <span className="font-mono text-mono-xs text-outline tabular-nums">
                {citations.length === 1 ? "1 citation" : `${citations.length} citations`}
              </span>
            </header>

            {citations.length === 0 ? (
              <div className="flex items-start gap-sm rounded border border-dashed border-outline-variant bg-surface px-sm py-sm">
                <FileText size={14} className="mt-0.5 shrink-0 text-outline" aria-hidden="true" />
                <p className="font-body text-body-sm text-on-surface-variant">
                  No retrieved citations for this reply. Rule, cache, tool, and refusal tiers may not
                  include chunks.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-sm">
                {citations.map((view) => (
                  <CitationCard
                    key={`c-${view.index}`}
                    view={view}
                    reply={message.content}
                    expanded={expandedKey === `c-${view.index}`}
                    onToggle={handleToggle}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-md rounded-md border border-outline-variant bg-surface-container-lowest p-md">
            <header className="flex items-center justify-between gap-sm">
              <h3 className="font-label text-label-md uppercase tracking-wider text-on-surface">
                Telemetry
              </h3>
              <span
                className="max-w-[150px] truncate font-mono text-mono-xs text-outline"
                title={message.id}
              >
                {message.id ? `trace_${message.id.slice(0, 8)}` : "trace_unknown"}
              </span>
            </header>

            <div className="grid grid-cols-2 gap-sm">
              <MetricTile label="Latency" value={formatMs(message.latency_ms)} />
              <MetricTile label="Prompt Tokens" value={formatNumber(message.prompt_tokens)} />
              <MetricTile label="Completion" value={formatNumber(message.completion_tokens)} />
              <MetricTile label="Est. Cost" value={formatUsd(message.estimated_cost_usd)} />
            </div>

            <div className="flex flex-wrap items-center gap-xs">
              <span
                title={
                  piiRedacted === null
                    ? "Not stored on persisted messages; available on live replies."
                    : undefined
                }
                className={`inline-flex items-center rounded-sm border px-sm py-0.5 font-mono text-mono-xs ${
                  piiRedacted === true
                    ? "border-success/20 bg-success-container text-on-success-container"
                    : piiRedacted === false
                      ? "border-outline-variant bg-surface text-on-surface-variant"
                      : "border-dashed border-outline-variant bg-surface text-outline"
                }`}
              >
                pii_redacted: {piiLabel}
              </span>
              <span
                title={
                  injectionFlagged === null
                    ? "Not stored on persisted messages; available on live replies."
                    : undefined
                }
                className={`inline-flex items-center rounded-sm border px-sm py-0.5 font-mono text-mono-xs ${
                  injectionFlagged === true
                    ? "border-error/20 bg-error-container text-on-error-container"
                    : injectionFlagged === false
                      ? "border-success/20 bg-success-container text-on-success-container"
                      : "border-dashed border-outline-variant bg-surface text-outline"
                }`}
              >
                injection_flagged: {injectionLabel}
              </span>
            </div>
          </section>
        </div>
      )}
    </aside>
  );
}
