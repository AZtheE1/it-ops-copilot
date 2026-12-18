"use client";

import { Loader2, Sparkles, Telescope, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { MarkdownContent } from "@/components/MarkdownContent";
import { TierBadge } from "@/components/Badges";
import { ToolCallCard } from "@/components/ToolCallCard";
import { submitFeedback } from "@/lib/api";
import { describeApiError, toApiError, type ApiError } from "@/lib/errors";
import { formatMs, formatUsd, formatUtc } from "@/lib/format";
import type { UiMessage } from "@/lib/types";

interface ChatMessageProps {
  message: UiMessage;
  selected: boolean;
  onSelect: (messageId: string) => void;
  onCitationClick: (messageId: string, docCode: string, section: string | null) => void;
}

function FeedbackControls({ messageId, persisted }: { messageId: string; persisted: boolean }) {
  const { token } = useAuth();
  const [rating, setRating] = useState<-1 | 1 | null>(null);
  const [submitting, setSubmitting] = useState<-1 | 1 | null>(null);
  const [feedbackError, setFeedbackError] = useState<ApiError | null>(null);

  const busy = submitting !== null;
  const canSubmit = persisted && Boolean(token) && !busy;

  async function rate(next: -1 | 1) {
    if (!token || !persisted || busy || rating === next) {
      return;
    }
    setSubmitting(next);
    setFeedbackError(null);
    try {
      await submitFeedback(token, { message_id: messageId, rating: next });
      setRating(next);
    } catch (error: unknown) {
      setFeedbackError(toApiError(error));
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <div className="flex items-center gap-xs">
      {feedbackError ? (
        <span
          role="status"
          className="mr-xs font-mono text-mono-xs text-error"
          title={`${feedbackError.message} ${describeApiError(feedbackError).hint}`}
        >
          Feedback failed · {feedbackError.code}
        </span>
      ) : null}
      <button
        type="button"
        aria-label="Thumbs up"
        aria-pressed={rating === 1}
        title={persisted ? "Helpful" : "Feedback unavailable for unpersisted messages"}
        disabled={!canSubmit}
        onClick={() => void rate(1)}
        className={`inline-flex h-7 w-7 items-center justify-center rounded border transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${
          rating === 1
            ? "border-success/25 bg-success-container text-success"
            : "border-transparent text-outline hover:bg-surface-container-low hover:text-on-surface"
        }`}
      >
        {submitting === 1 ? (
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
        ) : (
          <ThumbsUp size={14} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        aria-label="Thumbs down"
        aria-pressed={rating === -1}
        title={persisted ? "Not helpful" : "Feedback unavailable for unpersisted messages"}
        disabled={!canSubmit}
        onClick={() => void rate(-1)}
        className={`inline-flex h-7 w-7 items-center justify-center rounded border transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${
          rating === -1
            ? "border-error/25 bg-error-container text-error"
            : "border-transparent text-outline hover:bg-surface-container-low hover:text-on-surface"
        }`}
      >
        {submitting === -1 ? (
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
        ) : (
          <ThumbsDown size={14} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

export function ChatMessage({ message, selected, onSelect, onCitationClick }: ChatMessageProps) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] rounded-lg border border-primary/15 bg-primary-container px-lg py-md text-on-primary-container sm:max-w-[80%]">
          <p className="whitespace-pre-wrap break-words font-body text-body-md text-pretty">
            {message.content}
          </p>
        </div>
      </div>
    );
  }

  if (message.pending) {
    return (
      <article className="flex flex-col gap-md rounded-lg border border-outline-variant bg-surface-container-lowest p-lg">
        <div className="flex items-center gap-sm">
          <div className="flex h-6 w-6 items-center justify-center rounded bg-primary text-on-primary">
            <Sparkles size={12} aria-hidden="true" />
          </div>
          <span className="font-label text-label-md text-on-surface-variant">Northstar Copilot</span>
        </div>
        <div className="flex items-center gap-sm rounded-md border border-outline-variant bg-surface px-md py-sm text-on-surface-variant">
          <Loader2 size={15} className="shrink-0 animate-spin text-primary" aria-hidden="true" />
          <span className="font-body text-body-sm">
            Thinking through Tier-1 rules, semantic cache, tools, and hybrid retrieval…
          </span>
        </div>
      </article>
    );
  }

  return (
    <article
      onClick={() => onSelect(message.id)}
      className={`flex cursor-pointer flex-col gap-md rounded-lg border bg-surface-container-lowest p-lg transition-colors duration-state-change ease-state-change ${
        selected
          ? "border-primary/50 ring-1 ring-primary/15"
          : "border-outline-variant hover:border-outline"
      }`}
    >
      <header className="flex flex-wrap items-center justify-between gap-sm">
        <div className="flex items-center gap-sm">
          <div className="flex h-6 w-6 items-center justify-center rounded bg-primary text-on-primary">
            <Sparkles size={12} aria-hidden="true" />
          </div>
          <span className="font-label text-label-md text-on-surface-variant">Northstar Copilot</span>
          {selected ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary-container px-sm py-0.5 font-label text-label-sm text-on-primary-container">
              <Telescope size={11} aria-hidden="true" />
              Inspecting
            </span>
          ) : null}
        </div>
        {message.created_at ? (
          <span className="font-mono text-mono-xs text-outline tabular-nums">
            {formatUtc(message.created_at)}
          </span>
        ) : null}
      </header>

      <MarkdownContent
        content={message.content}
        onCitationClick={(docCode, section) => onCitationClick(message.id, docCode, section)}
      />

      {message.tool_calls.length > 0 ? (
        <div className="flex flex-col gap-sm">
          {message.tool_calls.map((call, index) => (
            <ToolCallCard key={`${call.tool}-${index}`} call={call} />
          ))}
        </div>
      ) : null}

      <footer className="flex flex-wrap items-center justify-between gap-md border-t border-outline-variant pt-md">
        <div className="flex flex-wrap items-center gap-md">
          {message.tier_used ? (
            <TierBadge tier={message.tier_used} />
          ) : (
            <span className="inline-flex items-center rounded-full border border-outline-variant bg-surface-container-low px-sm py-0.5 font-label text-label-sm text-on-surface-variant">
              Tier unavailable
            </span>
          )}
          <span className="font-mono text-mono-xs text-outline tabular-nums">
            {formatMs(message.latency_ms)}
          </span>
          <span className="font-mono text-mono-xs text-outline tabular-nums">
            {formatUsd(message.estimated_cost_usd)}
          </span>
        </div>
        <div className="flex items-center gap-sm">
          <button
            type="button"
            onClick={() => onSelect(message.id)}
            aria-pressed={selected}
            className={`inline-flex items-center gap-xs rounded border px-sm py-1 font-label text-label-sm transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
              selected
                ? "border-primary/20 bg-primary-container text-on-primary-container"
                : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
            }`}
          >
            <Telescope size={13} aria-hidden="true" />
            Inspect
          </button>
          <FeedbackControls messageId={message.id} persisted={message.persisted === true} />
        </div>
      </footer>
    </article>
  );
}
