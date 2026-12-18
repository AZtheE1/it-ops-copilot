import type {
  ChatResponse,
  Citation,
  MessageCitation,
  MessageRow,
  TierUsed,
  ToolCall,
  UiMessage,
} from "@/lib/types";

const TIER_VALUES: readonly TierUsed[] = [
  "tier1_rule",
  "tier2_cache",
  "tool_call",
  "tier3_rag_llm",
  "refusal",
];

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

export function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function asNumberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  return null;
}

export function isTierUsed(value: unknown): value is TierUsed {
  return typeof value === "string" && (TIER_VALUES as readonly string[]).includes(value);
}

export function isFullCitation(citation: MessageCitation): citation is Citation {
  return "chunk_id" in citation;
}

export function normalizeCitations(raw: unknown): MessageCitation[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const citations: MessageCitation[] = [];
  for (const item of raw) {
    const record = asRecord(item);
    if (!record) {
      continue;
    }
    const docCode = asString(record.doc_code).trim();
    if (!docCode) {
      continue;
    }
    if ("chunk_id" in record || "rrf_score" in record) {
      citations.push({
        chunk_id: asString(record.chunk_id),
        doc_code: docCode,
        doc_title: asString(record.doc_title),
        section: asString(record.section),
        access_level: asString(record.access_level, "public") || "public",
        rrf_score: asNumberOrNull(record.rrf_score) ?? 0,
        vec_sim: asNumberOrNull(record.vec_sim),
        fts_rank: asNumberOrNull(record.fts_rank),
      });
    } else {
      const rawSection = record.section;
      citations.push({
        doc_code: docCode,
        section: typeof rawSection === "string" ? rawSection : null,
      });
    }
  }
  return citations;
}

export function normalizeToolCalls(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const calls: ToolCall[] = [];
  for (const item of raw) {
    const record = asRecord(item);
    if (!record) {
      continue;
    }
    const tool = asString(record.tool).trim() || "unknown_tool";
    const args = asRecord(record.arguments) ?? {};
    calls.push({
      tool,
      arguments: args,
      result: record.result ?? null,
    });
  }
  return calls;
}

export function safeJsonStringify(value: unknown): string {
  if (value === undefined) {
    return "null";
  }
  try {
    const serialized = JSON.stringify(value, null, 2);
    return typeof serialized === "string" ? serialized : String(value);
  } catch {
    return String(value);
  }
}

export function rowToUiMessage(row: MessageRow): UiMessage | null {
  const role = row.role === "user" ? "user" : row.role === "assistant" ? "assistant" : null;
  if (!role) {
    return null;
  }
  return {
    id: asString(row.id),
    role,
    content: asString(row.content),
    created_at: typeof row.created_at === "string" ? row.created_at : null,
    tier_used: isTierUsed(row.tier_used) ? row.tier_used : null,
    citations: normalizeCitations(row.citations),
    tool_calls: normalizeToolCalls(row.tool_calls),
    latency_ms: asNumberOrNull(row.latency_ms),
    prompt_tokens: asNumberOrNull(row.prompt_tokens),
    completion_tokens: asNumberOrNull(row.completion_tokens),
    estimated_cost_usd: asNumberOrNull(row.estimated_cost_usd),
    pii_redacted: null,
    injection_flagged: null,
    matched_rule_key: null,
    persisted: true,
  };
}

export function responseToUiMessage(data: ChatResponse, fallbackId: string): UiMessage {
  const messageId = typeof data.message_id === "string" && data.message_id ? data.message_id : fallbackId;
  const telemetry = asRecord(data.telemetry);
  const piiValue = telemetry ? telemetry.pii_redacted : data.telemetry?.pii_redacted;
  const injectionValue = telemetry
    ? telemetry.injection_flagged
    : data.telemetry?.injection_flagged;

  return {
    id: messageId,
    role: "assistant",
    content: asString(data.reply, ""),
    created_at: new Date().toISOString(),
    tier_used: isTierUsed(data.tier_used) ? data.tier_used : null,
    citations: normalizeCitations(data.citations),
    tool_calls: normalizeToolCalls(data.tool_calls),
    latency_ms: asNumberOrNull(telemetry?.latency_ms),
    prompt_tokens: asNumberOrNull(telemetry?.prompt_tokens),
    completion_tokens: asNumberOrNull(telemetry?.completion_tokens),
    estimated_cost_usd: asNumberOrNull(telemetry?.estimated_cost_usd),
    pii_redacted: typeof piiValue === "boolean" ? piiValue : null,
    injection_flagged: typeof injectionValue === "boolean" ? injectionValue : null,
    matched_rule_key: typeof data.matched_rule_key === "string" && data.matched_rule_key ? data.matched_rule_key : null,
    persisted: Boolean(data.message_id),
  };
}

export function normalizeSectionToken(value: string | null | undefined): string {
  if (!value) {
    return "";
  }
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function buildReplyExcerpt(reply: string, docCode: string, maxLength = 260): string {
  const collapsed = reply.replace(/\s+/g, " ").trim();
  if (!collapsed) {
    return "No reply text available.";
  }
  const codeIndex = collapsed.toUpperCase().indexOf(docCode.toUpperCase());
  if (codeIndex === -1) {
    return collapsed.length <= maxLength ? collapsed : `${collapsed.slice(0, maxLength - 1).trimEnd()}…`;
  }
  const start = Math.max(0, codeIndex - 90);
  const end = Math.min(collapsed.length, codeIndex + docCode.length + 170);
  const slice = collapsed.slice(start, end).trim();
  return `${start > 0 ? "…" : ""}${slice}${end < collapsed.length ? "…" : ""}`;
}
