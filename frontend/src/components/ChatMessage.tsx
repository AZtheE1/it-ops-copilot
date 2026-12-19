"use client";

import { motion } from "framer-motion";
import { Check, Copy, Loader2, Telescope, ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";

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

const ROUTING_STEPS = ["PII Check", "Tier 1 Rules", "Cache", "Tools", "Hybrid RAG", "LLM"];

function RoutingStepper() {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveStep((current) => (current + 1) % ROUTING_STEPS.length);
    }, 550);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      className="flex flex-col gap-2"
      role="status"
      aria-label="Routing your request through guardrails, rules, cache, tools, retrieval, and LLM"
    >
      <div className="flex items-center gap-2 text-[12px] text-ink-muted">
        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
        <span>Routing request…</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-mono text-[11px]">
        {ROUTING_STEPS.map((step, index) => (
          <span key={step} className="inline-flex items-center gap-1.5">
            {index > 0 ? (
              <span className="text-ink-muted/40" aria-hidden="true">
                →
              </span>
            ) : null}
            <motion.span
              animate={{ opacity: index === activeStep ? 1 : 0.4 }}
              transition={{ duration: 0.2 }}
              className={index === activeStep ? "text-ink" : "text-ink-muted"}
            >
              {step}
            </motion.span>
          </span>
        ))}
      </div>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in some browser contexts.
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copied ? "Copied reply" : "Copy reply"}
      title="Copy reply"
      className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-ink-muted transition-colors hover:bg-subtle hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      {copied ? (
        <Check size={12} aria-hidden="true" />
      ) : (
        <Copy size={12} aria-hidden="true" />
      )}
      <span>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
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
    <div className="flex items-center gap-0.5">
      {feedbackError ? (
        <span
          role="status"
          className="mr-1 inline-flex items-center gap-1 font-mono text-[10px] text-ink-muted"
          title={`${feedbackError.message} ${describeApiError(feedbackError).hint}`}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-refusal" aria-hidden="true" />
          Failed · {feedbackError.code}
        </span>
      ) : null}
      <button
        type="button"
        aria-label="Thumbs up"
        aria-pressed={rating === 1}
        title={persisted ? "Helpful" : "Feedback unavailable for unpersisted messages"}
        disabled={!canSubmit}
        onClick={() => void rate(1)}
        className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40 ${
          rating === 1 ? "bg-subtle text-ink" : "text-ink-muted hover:bg-subtle hover:text-ink"
        }`}
      >
        {submitting === 1 ? (
          <Loader2 size={13} className="animate-spin" aria-hidden="true" />
        ) : (
          <ThumbsUp size={13} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        aria-label="Thumbs down"
        aria-pressed={rating === -1}
        title={persisted ? "Not helpful" : "Feedback unavailable for unpersisted messages"}
        disabled={!canSubmit}
        onClick={() => void rate(-1)}
        className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40 ${
          rating === -1 ? "bg-subtle text-ink" : "text-ink-muted hover:bg-subtle hover:text-ink"
        }`}
      >
        {submitting === -1 ? (
          <Loader2 size={13} className="animate-spin" aria-hidden="true" />
        ) : (
          <ThumbsDown size={13} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

export function ChatMessage({ message, selected, onSelect, onCitationClick }: ChatMessageProps) {
  if (message.role === "user") {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="flex justify-end"
      >
        <div className="max-w-[85%] rounded-md bg-subtle px-4 py-3">
          <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-ink text-pretty">
            {message.content}
          </p>
        </div>
      </motion.div>
    );
  }

  if (message.pending) {
    return (
      <motion.article
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="flex flex-col gap-2.5"
      >
        <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">Northstar</p>
        <RoutingStepper />
      </motion.article>
    );
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          Northstar
        </span>
        {message.created_at ? (
          <span className="font-mono text-[11px] tabular-nums text-ink-muted">
            {formatUtc(message.created_at)}
          </span>
        ) : null}
      </div>

      <MarkdownContent
        content={message.content}
        onCitationClick={(docCode, section) => onCitationClick(message.id, docCode, section)}
      />

      {message.tool_calls.length > 0 ? (
        <div className="flex flex-col gap-3">
          {message.tool_calls.map((call, index) => (
            <ToolCallCard key={`${call.tool}-${index}`} call={call} />
          ))}
        </div>
      ) : null}

      <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-muted">
          {message.tier_used ? (
            <TierBadge tier={message.tier_used} />
          ) : (
            <span className="text-[12px] text-ink-muted">Tier unavailable</span>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[11px] tabular-nums">{formatMs(message.latency_ms)}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[11px] tabular-nums">
            {formatUsd(message.estimated_cost_usd)}
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          <CopyButton text={message.content} />
          <FeedbackControls messageId={message.id} persisted={message.persisted === true} />
          <button
            type="button"
            onClick={() => onSelect(message.id)}
            aria-pressed={selected}
            className={`inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] transition-colors active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
              selected ? "bg-subtle text-ink" : "text-ink-muted hover:bg-subtle hover:text-ink"
            }`}
          >
            <Telescope size={12} aria-hidden="true" />
            Inspect
          </button>
        </div>
      </footer>
    </motion.article>
  );
}
