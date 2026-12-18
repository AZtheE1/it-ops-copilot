"use client";

import { AlertTriangle, RefreshCw, X } from "lucide-react";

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
      className={`flex items-start gap-sm rounded-md border border-error/20 bg-error-container px-md py-sm text-on-error-container ${className}`}
    >
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-error" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-sm">
          <p className="font-title text-title-md">{presentation.title}</p>
          <code className="rounded-sm border border-error/20 bg-surface-container-lowest px-xs py-0.5 font-mono text-mono-xs text-on-error-container">
            {error.code}
          </code>
          {error.status > 0 ? (
            <span className="font-mono text-mono-xs text-outline">HTTP {error.status}</span>
          ) : null}
          {error.retryAfterSeconds !== null ? (
            <span className="font-mono text-mono-xs text-outline">
              Retry-After: {error.retryAfterSeconds}s
            </span>
          ) : null}
        </div>
        <p className="mt-xs font-body text-body-sm">{error.message}</p>
        <p className="mt-0.5 font-body text-body-sm text-on-error-container/80">
          {presentation.hint}
        </p>
        {error.requestId ? (
          <p className="mt-xs truncate font-mono text-mono-xs text-outline">
            request_id: {error.requestId}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-xs">
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-xs rounded border border-error/20 bg-surface-container-lowest px-sm py-1 font-label text-label-md text-on-error-container transition-colors duration-state-change ease-state-change hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <RefreshCw size={13} aria-hidden="true" />
            Retry
          </button>
        ) : null}
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss error"
            className="inline-flex h-7 w-7 items-center justify-center rounded text-on-error-container transition-colors duration-state-change ease-state-change hover:bg-error/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
