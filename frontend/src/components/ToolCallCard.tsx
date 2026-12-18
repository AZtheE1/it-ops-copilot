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

function NoResult({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-sm rounded border border-outline-variant bg-surface-container-lowest px-md py-sm text-on-surface-variant">
      <Info size={14} className="mt-0.5 shrink-0 text-outline" aria-hidden="true" />
      <p className="font-body text-body-sm">{children}</p>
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
        No accessible ticket was returned for <code className="font-mono text-mono-xs">{requestedNumber}</code>.
      </NoResult>
    );
  }

  const ticketNumber = asString(result.ticket_number, requestedNumber);
  const priority = asString(result.priority);
  const status = asString(result.status);
  const errorCode = asString(result.error_code);

  return (
    <div className="flex flex-col gap-sm">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <span className="font-mono text-mono-md text-on-surface">{ticketNumber}</span>
        <div className="flex flex-wrap items-center gap-xs">
          {priority ? <PriorityPill priority={priority} /> : null}
          {status ? <StatusPill status={status} /> : null}
        </div>
      </div>
      <p className="font-body text-body-sm text-on-surface">
        {asString(result.summary, "No summary returned.")}
      </p>
      <dl className="grid grid-cols-1 gap-sm rounded border border-outline-variant bg-surface-container-lowest p-md sm:grid-cols-2">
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
        <code className="font-mono text-mono-xs">{requestedPriority}</code>.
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
    <div className="flex flex-col gap-sm">
      <div className="flex flex-wrap items-center gap-sm">
        <PriorityPill priority={priority} />
        {label ? (
          <span className="font-body text-body-sm text-on-surface-variant">{label}</span>
        ) : null}
      </div>
      <dl className="grid grid-cols-1 gap-sm rounded border border-outline-variant bg-surface-container-lowest p-md sm:grid-cols-2">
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
    <div className="flex flex-col gap-sm">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <span className="font-mono text-mono-md text-on-surface">
          {asString(result.ticket_number, "Ticket created")}
        </span>
        <div className="flex flex-wrap items-center gap-xs">
          {priority ? <PriorityPill priority={priority} /> : null}
          {status ? <StatusPill status={status} /> : null}
        </div>
      </div>
      <p className="font-body text-body-sm text-on-surface">
        {asString(result.summary, "No summary returned.")}
      </p>
      <dl className="grid grid-cols-1 gap-sm rounded border border-outline-variant bg-surface-container-lowest p-md sm:grid-cols-2">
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
    <TicketIcon size={14} aria-hidden="true" />
  ) : call.tool === "lookup_sla" ? (
    <Timer size={14} aria-hidden="true" />
  ) : (
    <Wrench size={14} aria-hidden="true" />
  );
  const label = TOOL_LABELS[call.tool] ?? "Tool Call";
  const hasResult = call.result !== null && call.result !== undefined;
  const noTicketFound = call.tool === "lookup_ticket" && !hasResult;

  return (
    <div className="flex flex-col gap-sm rounded-md border border-outline-variant bg-surface p-md">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <div className="flex min-w-0 items-center gap-sm">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-outline-variant bg-surface-container-lowest text-primary">
            {icon}
          </div>
          <div className="min-w-0">
            <p className="font-label text-label-sm uppercase tracking-wider text-outline">Tool call</p>
            <p className="truncate font-mono text-mono-sm text-on-surface">{call.tool}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-xs">
          <span className="inline-flex items-center rounded-sm border border-outline-variant bg-surface-container-lowest px-xs py-0.5 font-label text-label-sm text-on-surface-variant">
            {label}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-sm border px-xs py-0.5 font-label text-label-sm ${
              noTicketFound
                ? "border-warning/25 bg-warning-container text-on-warning-container"
                : "border-success/20 bg-success-container text-on-success-container"
            }`}
          >
            <CheckCircle2 size={12} aria-hidden="true" />
            {noTicketFound ? "No accessible record" : "Zero LLM cost"}
          </span>
        </div>
      </div>

      {call.tool === "lookup_ticket" ? (
        <TicketToolBody call={call} />
      ) : call.tool === "lookup_sla" ? (
        <SlaToolBody call={call} />
      ) : call.tool === "create_ticket" ? (
        <CreateTicketToolBody call={call} />
      ) : (
        <div className="flex flex-col gap-sm">
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded border border-outline-variant bg-surface-container-lowest p-sm font-mono text-mono-xs text-on-surface-variant">
            {safeJsonStringify({ arguments: call.arguments, result: call.result })}
          </pre>
        </div>
      )}
    </div>
  );
}
