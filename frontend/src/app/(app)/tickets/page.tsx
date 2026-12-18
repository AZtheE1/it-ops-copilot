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
  "w-full rounded-md border border-outline-variant bg-surface-container-lowest px-md py-sm font-body text-body-md text-on-surface placeholder:text-outline transition-colors duration-state-change ease-state-change focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-60";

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

      <div className="min-h-0 flex-1 overflow-y-auto px-lg py-xl md:px-xl">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
          <div className="flex flex-wrap items-center justify-between gap-sm rounded-md border border-outline-variant bg-surface-container-lowest px-md py-sm">
            <div className="flex items-center gap-sm">
              <TicketIcon size={15} className="text-primary" aria-hidden="true" />
              <span className="font-label text-label-md text-on-surface">IT Service Desk tools</span>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              Lookups are ownership-scoped · new tickets default to Open with an SLA due time from
              the priority policy
            </p>
          </div>

          <div className="grid grid-cols-1 gap-lg xl:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-lg">
              <section className="flex flex-col gap-md rounded-lg border border-outline-variant bg-surface-container-lowest p-lg">
                <header className="flex items-start gap-sm">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-primary-container text-primary">
                    <Search size={15} aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-title text-title-md text-on-surface">Look up a ticket</h2>
                    <p className="mt-0.5 font-body text-body-sm text-on-surface-variant">
                      Search by ticket number. Employees see tickets they own or unassigned tickets;
                      IT Admins can look up any ticket.
                    </p>
                  </div>
                </header>

                <form onSubmit={handleLookup} noValidate className="flex flex-col gap-sm">
                  <label
                    htmlFor="lookup-ticket-number"
                    className="font-label text-label-md text-on-surface"
                  >
                    Ticket number
                  </label>
                  <div className="flex flex-col gap-sm sm:flex-row">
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
                      className={`${INPUT_CLASS} font-mono text-mono-md uppercase sm:flex-1`}
                    />
                    <button
                      type="submit"
                      disabled={lookupBusy || !token}
                      className="inline-flex shrink-0 items-center justify-center gap-sm rounded bg-primary px-lg py-sm font-label text-label-lg text-on-primary transition-colors duration-state-change ease-state-change hover:bg-on-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {lookupBusy ? (
                        <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Search size={15} aria-hidden="true" />
                      )}
                      {lookupBusy ? "Looking up…" : "Look up"}
                    </button>
                  </div>
                  {lookupFormError ? (
                    <p
                      role="alert"
                      className="rounded border border-error/20 bg-error-container px-md py-sm font-body text-body-sm text-on-error-container"
                    >
                      {lookupFormError}
                    </p>
                  ) : null}
                </form>

                {lookupError ? (
                  <ErrorBanner
                    error={lookupError}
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
                <div aria-live="polite">
                  <TicketCard ticket={lookupTicket} heading="Ticket found" />
                </div>
              ) : null}
            </div>

            <div className="flex min-w-0 flex-col gap-lg">
              <section className="flex flex-col gap-md rounded-lg border border-outline-variant bg-surface-container-lowest p-lg">
                <header className="flex items-start gap-sm">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-primary-container text-primary">
                    <Plus size={15} aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-title text-title-md text-on-surface">Create a ticket</h2>
                    <p className="mt-0.5 font-body text-body-sm text-on-surface-variant">
                      Submit an IT request. Priority sets the SLA target automatically; you can
                      optionally attach the error code you encountered.
                    </p>
                  </div>
                </header>

                <form onSubmit={handleCreate} noValidate className="flex flex-col gap-md">
                  <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
                    <div className="flex flex-col gap-xs">
                      <label
                        htmlFor="ticket-category"
                        className="font-label text-label-md text-on-surface"
                      >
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
                    <div className="flex flex-col gap-xs">
                      <label
                        htmlFor="ticket-priority"
                        className="font-label text-label-md text-on-surface"
                      >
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

                  <div className="flex flex-col gap-xs">
                    <div className="flex items-center justify-between gap-sm">
                      <label
                        htmlFor="ticket-summary"
                        className="font-label text-label-md text-on-surface"
                      >
                        Summary
                      </label>
                      <span className="font-mono text-mono-xs text-outline tabular-nums">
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

                  <div className="flex flex-col gap-xs">
                    <label
                      htmlFor="ticket-error-code"
                      className="font-label text-label-md text-on-surface"
                    >
                      Error code <span className="font-body text-body-sm text-outline">(optional)</span>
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
                      className={`${INPUT_CLASS} font-mono text-mono-md uppercase`}
                    />
                    <p className="font-body text-body-sm text-on-surface-variant">
                      Use the <code className="font-mono text-mono-xs">ERR_</code> prefix with
                      uppercase letters, digits, or underscores.
                    </p>
                  </div>

                  {createFormError ? (
                    <p
                      role="alert"
                      className="rounded border border-error/20 bg-error-container px-md py-sm font-body text-body-sm text-on-error-container"
                    >
                      {createFormError}
                    </p>
                  ) : null}

                  <div>
                    <button
                      type="submit"
                      disabled={createBusy || !token}
                      className="inline-flex items-center justify-center gap-sm rounded bg-primary px-lg py-sm font-label text-label-lg text-on-primary transition-colors duration-state-change ease-state-change hover:bg-on-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {createBusy ? (
                        <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus size={15} aria-hidden="true" />
                      )}
                      {createBusy ? "Creating ticket…" : "Create ticket"}
                    </button>
                  </div>
                </form>

                {createError ? (
                  <ErrorBanner error={createError} onDismiss={() => setCreateError(null)} />
                ) : null}
              </section>

              {createdTicket ? (
                <div aria-live="polite">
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
