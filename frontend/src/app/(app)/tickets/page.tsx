"use client";

import { Loader2, Plus, Search, Ticket as TicketIcon } from "lucide-react";
import { useState, type FormEvent } from "react";

import { useAuth } from "@/components/AuthProvider";
import { ErrorBanner } from "@/components/ErrorBanner";
import { PageHeader } from "@/components/PageHeader";
import { TicketCard } from "@/components/TicketCard";
import { createTicket, getTicket } from "@/lib/api";
import { toApiError, type ApiError } from "@/lib/errors";
import type {
  CreateTicketRequest,
  Ticket,
  TicketCategory,
  TicketPriority,
} from "@/lib/types";

const TICKET_NUMBER_PATTERN = /^INC-\d{4}$/;
const ERROR_CODE_PATTERN = /^ERR_[A-Z0-9_]+$/;

const CATEGORY_OPTIONS: ReadonlyArray<{ value: TicketCategory; label: string }> = [
  { value: "general", label: "General" },
  { value: "network", label: "Network" },
  { value: "identity", label: "Identity" },
  { value: "hardware", label: "Hardware" },
  { value: "software", label: "Software" },
  { value: "security", label: "Security" },
  { value: "collaboration", label: "Collaboration" },
  { value: "lifecycle", label: "Lifecycle" },
  { value: "infra", label: "Infrastructure" },
];

const PRIORITY_OPTIONS: ReadonlyArray<{ value: TicketPriority; label: string }> = [
  { value: "P1", label: "P1 · Critical outage" },
  { value: "P2", label: "P2 · High impact" },
  { value: "P3", label: "P3 · Standard request" },
  { value: "P4", label: "P4 · Low / inquiry" },
];

const INPUT_CLASS =
  "w-full rounded-md border border-hairline bg-surface px-3 py-2 text-[13px] text-ink placeholder:text-ink-muted transition-colors focus:border-ink-muted focus:outline-none disabled:cursor-not-allowed disabled:opacity-60";

const PRIMARY_BUTTON_CLASS =
  "inline-flex items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-2 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40";

const FORM_ERROR_CLASS = "flex items-start gap-2 text-[12px] leading-relaxed text-ink-secondary";

function TicketsContent() {
  const { token } = useAuth();

  const [lookupNumber, setLookupNumber] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupTicket, setLookupTicket] = useState<Ticket | null>(null);
  const [lookupError, setLookupError] = useState<ApiError | null>(null);
  const [lookupFormError, setLookupFormError] = useState<string | null>(null);

  const [category, setCategory] = useState<TicketCategory>("general");
  const [priority, setPriority] = useState<TicketPriority>("P3");
  const [summary, setSummary] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createdTicket, setCreatedTicket] = useState<Ticket | null>(null);
  const [createError, setCreateError] = useState<ApiError | null>(null);
  const [createFormError, setCreateFormError] = useState<string | null>(null);

  const runLookup = async (ticketNumber: string) => {
    if (!token || lookupBusy) {
      return;
    }
    setLookupBusy(true);
    setLookupError(null);
    try {
      const ticket = await getTicket(token, ticketNumber);
      setLookupTicket(ticket);
    } catch (caught: unknown) {
      setLookupTicket(null);
      setLookupError(toApiError(caught));
    } finally {
      setLookupBusy(false);
    }
  };

  const handleLookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || lookupBusy) {
      return;
    }
    setLookupError(null);
    setLookupFormError(null);
    const normalized = lookupNumber.trim().toUpperCase();
    setLookupNumber(normalized);
    if (!TICKET_NUMBER_PATTERN.test(normalized)) {
      setLookupFormError("Enter a ticket number in the format INC-0000 (for example, INC-1042).");
      return;
    }
    void runLookup(normalized);
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || createBusy) {
      return;
    }
    setCreateError(null);
    setCreateFormError(null);
    const normalizedSummary = summary.trim();
    const normalizedErrorCode = errorCode.trim().toUpperCase();
    if (normalizedSummary.length < 3) {
      setCreateFormError("Summary must be at least 3 characters.");
      return;
    }
    if (normalizedSummary.length > 500) {
      setCreateFormError("Summary must be 500 characters or fewer.");
      return;
    }
    if (normalizedErrorCode && !ERROR_CODE_PATTERN.test(normalizedErrorCode)) {
      setCreateFormError(
        "Error code must look like ERR_VPN_403 (uppercase letters, digits, underscores).",
      );
      return;
    }

    setCreateBusy(true);
    try {
      const payload: CreateTicketRequest = {
        category,
        priority,
        summary: normalizedSummary,
      };
      if (normalizedErrorCode) {
        payload.error_code = normalizedErrorCode;
      }
      const created = await createTicket(token, payload);
      setCreatedTicket(created);
      setSummary("");
      setErrorCode("");
    } catch (caught: unknown) {
      setCreateError(toApiError(caught));
    } finally {
      setCreateBusy(false);
    }
  };

  const handleCategoryChange = (value: string) => {
    const next = CATEGORY_OPTIONS.find((option) => option.value === value)?.value;
    if (next) {
      setCategory(next);
    }
  };

  const handlePriorityChange = (value: string) => {
    const next = PRIORITY_OPTIONS.find((option) => option.value === value)?.value;
    if (next) {
      setPriority(next);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader title="Tickets" />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-6xl flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3 md:px-6">
            <div className="flex items-center gap-2">
              <TicketIcon size={14} className="text-ink-muted" aria-hidden="true" />
              <span className="text-[12px] font-medium text-ink">IT Service Desk tools</span>
            </div>
            <p className="text-[12px] text-ink-muted">
              Lookups are ownership-scoped · new tickets default to Open with an SLA due time
            </p>
          </div>

          <div className="grid grid-cols-1 divide-y divide-hairline xl:grid-cols-2 xl:divide-x xl:divide-y-0">
            <div className="flex min-w-0 flex-col gap-5 px-4 py-5 md:px-6">
              <section className="flex flex-col gap-3">
                <header className="flex items-start gap-2.5">
                  <Search size={15} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
                  <div>
                    <h2 className="text-[13px] font-semibold text-ink">Look up a ticket</h2>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">
                      Search by ticket number. Employees see tickets they own or unassigned tickets;
                      IT Admins can look up any ticket.
                    </p>
                  </div>
                </header>

                <form onSubmit={handleLookup} noValidate className="flex flex-col gap-2">
                  <label
                    htmlFor="lookup-ticket-number"
                    className="text-[12px] text-ink-secondary"
                  >
                    Ticket number
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="lookup-ticket-number"
                      name="ticket_number"
                      type="text"
                      value={lookupNumber}
                      onChange={(event) => setLookupNumber(event.target.value.toUpperCase())}
                      maxLength={8}
                      disabled={lookupBusy}
                      placeholder="INC-1042"
                      autoComplete="off"
                      spellCheck={false}
                      className={`${INPUT_CLASS} font-mono uppercase sm:flex-1`}
                    />
                    <button
                      type="submit"
                      disabled={lookupBusy || !token}
                      className={`${PRIMARY_BUTTON_CLASS} shrink-0`}
                    >
                      {lookupBusy ? (
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Search size={14} aria-hidden="true" />
                      )}
                      {lookupBusy ? "Looking up…" : "Look up"}
                    </button>
                  </div>
                  {lookupFormError ? (
                    <p role="alert" className={FORM_ERROR_CLASS}>
                      <span
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-refusal"
                        aria-hidden="true"
                      />
                      <span>{lookupFormError}</span>
                    </p>
                  ) : null}
                </form>

                {lookupError ? (
                  <ErrorBanner
                    error={lookupError}
                    className="rounded-md"
                    onRetry={
                      TICKET_NUMBER_PATTERN.test(lookupNumber.trim().toUpperCase()) && !lookupBusy
                        ? () => void runLookup(lookupNumber.trim().toUpperCase())
                        : undefined
                    }
                    onDismiss={() => setLookupError(null)}
                  />
                ) : null}
              </section>

              {lookupTicket ? (
                <div aria-live="polite" className="border-t border-hairline pt-4">
                  <TicketCard ticket={lookupTicket} heading="Ticket found" />
                </div>
              ) : null}
            </div>

            <div className="flex min-w-0 flex-col gap-5 px-4 py-5 md:px-6">
              <section className="flex flex-col gap-3">
                <header className="flex items-start gap-2.5">
                  <Plus size={15} className="mt-0.5 shrink-0 text-ink-muted" aria-hidden="true" />
                  <div>
                    <h2 className="text-[13px] font-semibold text-ink">Create a ticket</h2>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">
                      Submit an IT request. Priority sets the SLA target automatically; you can
                      optionally attach the error code you encountered.
                    </p>
                  </div>
                </header>

                <form onSubmit={handleCreate} noValidate className="flex flex-col gap-3.5">
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="ticket-category" className="text-[12px] text-ink-secondary">
                        Category
                      </label>
                      <select
                        id="ticket-category"
                        name="category"
                        value={category}
                        disabled={createBusy}
                        onChange={(event) => handleCategoryChange(event.target.value)}
                        className={INPUT_CLASS}
                      >
                        {CATEGORY_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="ticket-priority" className="text-[12px] text-ink-secondary">
                        Priority
                      </label>
                      <select
                        id="ticket-priority"
                        name="priority"
                        value={priority}
                        disabled={createBusy}
                        onChange={(event) => handlePriorityChange(event.target.value)}
                        className={INPUT_CLASS}
                      >
                        {PRIORITY_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="ticket-summary" className="text-[12px] text-ink-secondary">
                        Summary
                      </label>
                      <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                        {summary.length}/500
                      </span>
                    </div>
                    <textarea
                      id="ticket-summary"
                      name="summary"
                      rows={3}
                      maxLength={500}
                      value={summary}
                      disabled={createBusy}
                      onChange={(event) => setSummary(event.target.value)}
                      placeholder="Briefly describe the issue (3–500 characters)"
                      className={`${INPUT_CLASS} resize-y`}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="ticket-error-code" className="text-[12px] text-ink-secondary">
                      Error code <span className="text-ink-muted">(optional)</span>
                    </label>
                    <input
                      id="ticket-error-code"
                      name="error_code"
                      type="text"
                      value={errorCode}
                      maxLength={64}
                      disabled={createBusy}
                      onChange={(event) => setErrorCode(event.target.value.toUpperCase())}
                      placeholder="ERR_VPN_403"
                      autoComplete="off"
                      spellCheck={false}
                      className={`${INPUT_CLASS} font-mono uppercase`}
                    />
                    <p className="text-[12px] text-ink-muted">
                      Use the <code className="font-mono text-[11px] text-ink-secondary">ERR_</code>{" "}
                      prefix with uppercase letters, digits, or underscores.
                    </p>
                  </div>

                  {createFormError ? (
                    <p role="alert" className={FORM_ERROR_CLASS}>
                      <span
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-refusal"
                        aria-hidden="true"
                      />
                      <span>{createFormError}</span>
                    </p>
                  ) : null}

                  <div>
                    <button
                      type="submit"
                      disabled={createBusy || !token}
                      className={PRIMARY_BUTTON_CLASS}
                    >
                      {createBusy ? (
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus size={14} aria-hidden="true" />
                      )}
                      {createBusy ? "Creating ticket…" : "Create ticket"}
                    </button>
                  </div>
                </form>

                {createError ? (
                  <ErrorBanner
                    error={createError}
                    className="rounded-md"
                    onDismiss={() => setCreateError(null)}
                  />
                ) : null}
              </section>

              {createdTicket ? (
                <div aria-live="polite" className="border-t border-hairline pt-4">
                  <TicketCard ticket={createdTicket} heading="Ticket created" />
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function TicketsPage() {
  return <TicketsContent />;
}
