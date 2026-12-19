import { Ticket as TicketIcon } from "lucide-react";

import { formatUtc, titleCase } from "@/lib/format";
import type { Ticket } from "@/lib/types";

function priorityDotClass(priority: string): string {
  switch (priority) {
    case "P1":
      return "bg-refusal";
    case "P2":
      return "bg-tool";
    case "P3":
      return "bg-tier2";
    default:
      return "bg-ink-muted";
  }
}

function statusDotClass(status: string): string {
  if (status === "resolved" || status === "closed") {
    return "bg-tier1";
  }
  return "bg-ink-muted";
}

export function PriorityPill({ priority }: { priority: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[11px] text-ink-secondary">
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${priorityDotClass(priority)}`}
        aria-hidden="true"
      />
      {priority}
    </span>
  );
}

export function StatusPill({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] text-ink-muted">
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDotClass(status)}`}
        aria-hidden="true"
      />
      {titleCase(status)}
    </span>
  );
}

function TicketField({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3 border-b border-hairline py-1.5">
      <dt className="shrink-0 text-[11px] text-ink-muted">{label}</dt>
      <dd
        className={`min-w-0 break-words text-right text-ink ${
          mono ? "font-mono text-[11px] tabular-nums" : "text-[12px]"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

export function TicketCard({ ticket, heading = "Ticket" }: { ticket: Ticket; heading?: string }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <TicketIcon size={15} className="shrink-0 text-ink-muted" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              {heading}
            </p>
            <p className="font-mono text-[13px] text-ink">{ticket.ticket_number}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <PriorityPill priority={ticket.priority} />
          <StatusPill status={ticket.status} />
        </div>
      </div>

      <p className="text-[13px] leading-relaxed text-ink text-pretty">{ticket.summary}</p>

      <dl className="grid grid-cols-1 gap-x-5 sm:grid-cols-2">
        <TicketField label="Category" value={titleCase(ticket.category)} />
        <TicketField label="Assigned to" value={ticket.assigned_to} />
        <TicketField
          label="Requester"
          value={`${ticket.requester_name} · ${ticket.requester_email}`}
        />
        <TicketField
          label="Error code"
          value={ticket.error_code ?? "—"}
          mono={Boolean(ticket.error_code)}
        />
        <TicketField label="SLA due" value={formatUtc(ticket.sla_due_at)} mono />
        <TicketField label="Created" value={formatUtc(ticket.created_at)} mono />
      </dl>
    </section>
  );
}
