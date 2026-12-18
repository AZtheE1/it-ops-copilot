import { Ticket as TicketIcon } from "lucide-react";

import { formatUtc, titleCase } from "@/lib/format";
import type { Ticket } from "@/lib/types";

export function priorityPillClass(priority: string): string {
  switch (priority) {
    case "P1":
      return "border-error/25 bg-error-container text-on-error-container";
    case "P2":
      return "border-warning/25 bg-warning-container text-on-warning-container";
    case "P3":
      return "border-sky-200 bg-sky-50 text-sky-800";
    default:
      return "border-outline-variant bg-surface-container-low text-on-surface-variant";
  }
}

export function statusPillClass(status: string): string {
  switch (status) {
    case "open":
      return "border-primary/20 bg-primary-container text-on-primary-container";
    case "in_progress":
      return "border-sky-200 bg-sky-50 text-sky-800";
    case "waiting_user":
      return "border-warning/25 bg-warning-container text-on-warning-container";
    case "resolved":
    case "closed":
      return "border-success/20 bg-success-container text-on-success-container";
    default:
      return "border-outline-variant bg-surface-container-low text-on-surface-variant";
  }
}

export function PriorityPill({ priority }: { priority: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-sm border px-sm py-0.5 font-mono text-mono-xs ${priorityPillClass(priority)}`}
    >
      {priority}
    </span>
  );
}

export function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-sm border px-sm py-0.5 font-label text-label-sm ${statusPillClass(status)}`}
    >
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
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="font-label text-label-sm uppercase tracking-wider text-outline">{label}</dt>
      <dd
        className={`break-words text-on-surface ${
          mono ? "font-mono text-mono-xs" : "font-body text-body-sm"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

export function TicketCard({ ticket, heading = "Ticket" }: { ticket: Ticket; heading?: string }) {
  return (
    <section className="flex flex-col gap-md rounded-lg border border-outline-variant bg-surface-container-lowest p-lg">
      <div className="flex flex-wrap items-start justify-between gap-sm">
        <div className="flex min-w-0 items-center gap-sm">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-primary-container text-primary">
            <TicketIcon size={15} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="font-label text-label-sm uppercase tracking-wider text-outline">{heading}</p>
            <p className="font-mono text-mono-md text-on-surface">{ticket.ticket_number}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-xs">
          <PriorityPill priority={ticket.priority} />
          <StatusPill status={ticket.status} />
        </div>
      </div>

      <p className="font-body text-body-md text-on-surface text-pretty">{ticket.summary}</p>

      <dl className="grid grid-cols-1 gap-md border-t border-outline-variant pt-md sm:grid-cols-2">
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
