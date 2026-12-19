"use client";

import { RefreshCw, X } from "lucide-react";

import { describeApiError, type ApiError } from "@/lib/errors";

interface ErrorBannerProps {
  error: ApiError;
  onRetry?: () => void;
  onDismiss?: () => void;
  className?: string;
}

export function ErrorBanner({ error, onRetry, onDismiss, className = "" }: ErrorBannerProps) {
  const presentation = describeApiError(error);
  return (
    <div
      role="alert"
      className={`flex items-start gap-2.5 bg-subtle px-3 py-2.5 text-ink-secondary ${className}`}
    >
      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-refusal" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-[13px] font-medium text-ink">{presentation.title}</p>
          <code className="font-mono text-[11px] text-ink-muted">{error.code}</code>
          {error.status > 0 ? (
            <span className="font-mono text-[11px] text-ink-muted">HTTP {error.status}</span>
          ) : null}
          {error.retryAfterSeconds !== null ? (
            <span className="font-mono text-[11px] text-ink-muted">
              Retry-After: {error.retryAfterSeconds}s
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 text-[12px] leading-relaxed">{error.message}</p>
        <p className="text-[12px] leading-relaxed text-ink-muted">{presentation.hint}</p>
        {error.requestId ? (
          <p className="mt-1 truncate font-mono text-[11px] text-ink-muted">
            request_id: {error.requestId}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-ink-secondary transition-colors hover:bg-surface hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <RefreshCw size={12} aria-hidden="true" />
            Retry
          </button>
        ) : null}
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss error"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface hover:text-ink active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
