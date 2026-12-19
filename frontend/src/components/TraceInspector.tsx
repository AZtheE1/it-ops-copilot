"use client";

import { motion } from "framer-motion";
import { ChevronDown, FileText, Telescope, X } from "lucide-react";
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
    <div className="flex flex-col gap-0.5">
      <dt className="text-[11px] text-ink-muted">{label}</dt>
      <dd className="font-mono text-[13px] tabular-nums text-ink">{value}</dd>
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
      className="group py-2.5 first:pt-0 last:pb-0"
    >
      <summary className="flex cursor-pointer list-none flex-col gap-1 [&::-webkit-details-marker]:hidden">
        <span className="flex items-start justify-between gap-2">
          <span
            className={`break-words font-mono text-[12px] ${
              expanded ? "text-ink" : "text-ink-secondary"
            }`}
          >
            {view.docCode}
            {view.section ? ` · ${view.section}` : ""}
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {view.accessLevel ? (
              <AccessLevelBadge level={view.accessLevel} />
            ) : (
              <span className="font-mono text-[10px] text-ink-muted">cache</span>
            )}
            <ChevronDown
              size={13}
              className="text-ink-muted transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </span>
        </span>
        {view.docTitle ? (
          <span className="text-[12px] text-ink">{view.docTitle}</span>
        ) : null}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-0.5 font-mono text-[10px] tabular-nums text-ink-muted">
          <span>RRF: {formatScore(view.rrfScore, 4)}</span>
          <span>Vec: {formatScore(view.vecSim, 3)}</span>
          <span>FTS: {formatScore(view.ftsRank, 4)}</span>
        </span>
      </summary>

      <div className="mt-2.5 flex flex-col gap-2.5 border-t border-hairline pt-2.5">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
            Answer excerpt
          </p>
          <p className="mt-1 text-[12px] italic leading-relaxed text-ink-secondary">
            {`“${buildReplyExcerpt(reply, view.docCode)}”`}
          </p>
        </div>
        {isFullCitation(view.citation) ? (
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-[10px]">
            <div className="col-span-2 min-w-0">
              <dt className="text-ink-muted">chunk_id</dt>
              <dd className="break-all text-ink-secondary">{view.chunkId ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">rrf_score</dt>
              <dd className="tabular-nums text-ink-secondary">{formatScore(view.rrfScore, 4)}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">vec_sim</dt>
              <dd className="tabular-nums text-ink-secondary">{formatScore(view.vecSim, 3)}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">fts_rank</dt>
              <dd className="tabular-nums text-ink-secondary">{formatScore(view.ftsRank, 4)}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">access_level</dt>
              <dd className="text-ink-secondary">{view.accessLevel ?? "—"}</dd>
            </div>
          </dl>
        ) : (
          <p className="font-mono text-[10px] text-ink-muted">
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
    <motion.aside
      aria-label="Trace Inspector"
      initial={{ width: 0, opacity: 0 }}
      animate={{ width: 340, opacity: 1 }}
      exit={{ width: 0, opacity: 0 }}
      transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
      className="relative flex h-full max-w-[85vw] shrink-0 overflow-hidden border-l border-hairline bg-surface"
    >
      <div className="flex h-full w-full min-w-0 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-hairline px-4">
          <div className="flex items-center gap-2">
            <Telescope size={15} className="text-ink-muted" aria-hidden="true" />
            <h2 className="text-[13px] font-semibold tracking-tight text-ink">Trace Inspector</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Trace Inspector"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </header>

        {!message ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2.5 px-5 py-8 text-center">
            <Telescope size={20} className="text-ink-muted" aria-hidden="true" />
            <div>
              <p className="text-[13px] font-medium text-ink">No reply selected</p>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">
                Send a message or select an assistant reply to inspect its routing decision,
                retrieved citations, and telemetry.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <section className="flex flex-col gap-3 border-b border-hairline px-4 py-4">
              <header className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Routing Decision
                </h3>
                {message.tier_used ? (
                  <TierBadge tier={message.tier_used} />
                ) : (
                  <span className="text-[11px] text-ink-muted">Tier unavailable</span>
                )}
              </header>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {ALL_TIERS.map((tier) => (
                  <TierKeyBadge key={tier} tier={tier} active={message.tier_used === tier} />
                ))}
              </div>

              <dl className="flex flex-col gap-1.5">
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-[12px] text-ink-muted">tier_used</dt>
                  <dd className="text-right font-mono text-[11px] text-ink">
                    {message.tier_used ?? "—"}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-[12px] text-ink-muted">matched_rule_key</dt>
                  <dd
                    className="break-all text-right font-mono text-[11px] text-ink"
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

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] text-ink-muted">tool_calls</span>
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {message.tool_calls.length}
                  </span>
                </div>
                <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-md bg-subtle p-2.5 font-mono text-[11px] text-ink-secondary">
                  {safeJsonStringify(message.tool_calls)}
                </pre>
              </div>
            </section>

            <section className="flex flex-col gap-3 border-b border-hairline px-4 py-4">
              <header className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Retrieved Citations
                </h3>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {citations.length === 1 ? "1 citation" : `${citations.length} citations`}
                </span>
              </header>

              {citations.length === 0 ? (
                <div className="flex items-start gap-2 text-[12px] leading-relaxed text-ink-muted">
                  <FileText size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <p>
                    No retrieved citations for this reply. Rule, cache, tool, and refusal tiers may
                    not include chunks.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col divide-y divide-hairline">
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

            <section className="flex flex-col gap-3 px-4 py-4">
              <header className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Telemetry
                </h3>
                <span
                  className="max-w-[150px] truncate font-mono text-[10px] text-ink-muted"
                  title={message.id}
                >
                  {message.id ? `trace_${message.id.slice(0, 8)}` : "trace_unknown"}
                </span>
              </header>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                <MetricTile label="Latency" value={formatMs(message.latency_ms)} />
                <MetricTile label="Prompt Tokens" value={formatNumber(message.prompt_tokens)} />
                <MetricTile label="Completion" value={formatNumber(message.completion_tokens)} />
                <MetricTile label="Est. Cost" value={formatUsd(message.estimated_cost_usd)} />
              </dl>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span
                  title={
                    piiRedacted === null
                      ? "Not stored on persisted messages; available on live replies."
                      : undefined
                  }
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-secondary"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      piiRedacted === true ? "bg-tier1" : "bg-ink-muted/50"
                    }`}
                    aria-hidden="true"
                  />
                  pii_redacted: {piiLabel}
                </span>
                <span
                  title={
                    injectionFlagged === null
                      ? "Not stored on persisted messages; available on live replies."
                      : undefined
                  }
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-secondary"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      injectionFlagged === true
                        ? "bg-refusal"
                        : injectionFlagged === false
                          ? "bg-tier1"
                          : "bg-ink-muted/50"
                    }`}
                    aria-hidden="true"
                  />
                  injection_flagged: {injectionLabel}
                </span>
              </div>
            </section>
          </div>
        )}
      </div>
    </motion.aside>
  );
}
