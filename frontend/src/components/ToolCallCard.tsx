import { CheckCircle2, Info, Ticket as TicketIcon, Timer, Wrench } from "lucide-react";
import type { ReactNode } from "react";

import { PriorityPill, StatusPill } from "@/components/TicketCard";
import { formatUtc, titleCase } from "@/lib/format";
import { asRecord, asString, safeJsonStringify } from "@/lib/messages";
import type { ToolCall } from "@/lib/types";

const TOOL_LABELS: Record<string, string> = {
  lookup_ticket: "Ticket Lookup",
  lookup_sla: "SLA Policy Lookup",
  create_ticket: "Create Ticket",
};

function displayValue(value: unknown, fallback = "—"): string {
  if (typeof value === "string") {
    return value.trim() ? value : fallback;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return fallback;
}

function ToolField({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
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

function NoResult({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-[12px] text-ink-muted">
      <Info size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}

function TicketToolBody({ call }: { call: ToolCall }) {
  const args = asRecord(call.arguments) ?? {};
  const result = asRecord(call.result);
  const requestedNumber = asString(args.ticket_number, "—");

  if (!result) {
    return (
      <NoResult>
        No accessible ticket was returned for <code className="font-mono text-[11px]">{requestedNumber}</code>.
      </NoResult>
    );
  }

  const ticketNumber = asString(result.ticket_number, requestedNumber);
  const priority = asString(result.priority);
  const status = asString(result.status);
  const errorCode = asString(result.error_code);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[13px] text-ink">{ticketNumber}</span>
        <div className="flex flex-wrap items-center gap-2.5">
          {priority ? <PriorityPill priority={priority} /> : null}
          {status ? <StatusPill status={status} /> : null}
        </div>
      </div>
      <p className="text-[13px] text-ink">{asString(result.summary, "No summary returned.")}</p>
      <dl className="grid grid-cols-1 gap-x-5 sm:grid-cols-2">
        <ToolField label="Assigned to" value={displayValue(result.assigned_to)} />
        <ToolField label="Category" value={titleCase(displayValue(result.category))} />
        <ToolField label="Error code" value={errorCode || "—"} mono={Boolean(errorCode)} />
        <ToolField
          label="SLA due"
          value={typeof result.sla_due_at === "string" ? formatUtc(result.sla_due_at) : "—"}
          mono
        />
      </dl>
    </div>
  );
}

function SlaToolBody({ call }: { call: ToolCall }) {
  const args = asRecord(call.arguments) ?? {};
  const result = asRecord(call.result);
  const requestedPriority = asString(args.priority, "—");

  if (!result) {
    return (
      <NoResult>
        No SLA policy was returned for priority{" "}
        <code className="font-mono text-[11px]">{requestedPriority}</code>.
      </NoResult>
    );
  }

  const priority = asString(result.priority, requestedPriority);
  const label = asString(result.label);
  const firstResponse = displayValue(result.first_response_hr);
  const resolution = displayValue(result.resolution_hr);
  const escalationTeam = displayValue(result.escalation_team);
  const examples = asString(result.examples);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <PriorityPill priority={priority} />
        {label ? <span className="text-[12px] text-ink-secondary">{label}</span> : null}
      </div>
      <dl className="grid grid-cols-1 gap-x-5 sm:grid-cols-2">
        <ToolField
          label="First response"
          value={firstResponse === "—" ? "—" : `${firstResponse} hr`}
          mono
        />
        <ToolField
          label="Resolution target"
          value={resolution === "—" ? "—" : `${resolution} hr`}
          mono
        />
        <ToolField label="Escalation team" value={escalationTeam} />
        <ToolField label="Examples" value={examples || "—"} />
      </dl>
    </div>
  );
}

function CreateTicketToolBody({ call }: { call: ToolCall }) {
  const result = asRecord(call.result);
  if (!result) {
    return (
      <NoResult>
        The ticket tool did not return a created ticket record. Check the Tickets page to create or
        verify it.
      </NoResult>
    );
  }

  const priority = asString(result.priority);
  const status = asString(result.status);
  const errorCode = asString(result.error_code);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[13px] text-ink">
          {asString(result.ticket_number, "Ticket created")}
        </span>
        <div className="flex flex-wrap items-center gap-2.5">
          {priority ? <PriorityPill priority={priority} /> : null}
          {status ? <StatusPill status={status} /> : null}
        </div>
      </div>
      <p className="text-[13px] text-ink">{asString(result.summary, "No summary returned.")}</p>
      <dl className="grid grid-cols-1 gap-x-5 sm:grid-cols-2">
        <ToolField label="Assigned to" value={displayValue(result.assigned_to)} />
        <ToolField label="Category" value={titleCase(displayValue(result.category))} />
        <ToolField label="Error code" value={errorCode || "—"} mono={Boolean(errorCode)} />
        <ToolField
          label="SLA due"
          value={typeof result.sla_due_at === "string" ? formatUtc(result.sla_due_at) : "—"}
          mono
        />
      </dl>
    </div>
  );
}

export function ToolCallCard({ call }: { call: ToolCall }) {
  const isTicket = call.tool === "lookup_ticket" || call.tool === "create_ticket";
  const icon = isTicket ? (
    <TicketIcon size={13} aria-hidden="true" />
  ) : call.tool === "lookup_sla" ? (
    <Timer size={13} aria-hidden="true" />
  ) : (
    <Wrench size={13} aria-hidden="true" />
  );
  const label = TOOL_LABELS[call.tool] ?? "Tool Call";
  const hasResult = call.result !== null && call.result !== undefined;
  const noTicketFound = call.tool === "lookup_ticket" && !hasResult;

  return (
    <div className="flex flex-col gap-2.5 border-t border-hairline pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-tool" aria-hidden="true" />
          <span className="shrink-0 text-ink-muted">{icon}</span>
          <span className="truncate font-mono text-[12px] text-ink">{call.tool}</span>
          <span className="hidden truncate text-[11px] text-ink-muted sm:inline">{label}</span>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-ink-muted">
          <CheckCircle2 size={12} aria-hidden="true" />
          {noTicketFound ? "No accessible record" : "Zero LLM cost"}
        </span>
      </div>

      {call.tool === "lookup_ticket" ? (
        <TicketToolBody call={call} />
      ) : call.tool === "lookup_sla" ? (
        <SlaToolBody call={call} />
      ) : call.tool === "create_ticket" ? (
        <CreateTicketToolBody call={call} />
      ) : (
        <div className="flex flex-col gap-2">
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-subtle p-2.5 font-mono text-[11px] text-ink-secondary">
            {safeJsonStringify({ arguments: call.arguments, result: call.result })}
          </pre>
        </div>
      )}
    </div>
  );
}
