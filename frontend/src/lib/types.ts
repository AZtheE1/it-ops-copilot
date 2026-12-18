export type UserRole = "employee" | "it_admin";

export type TierUsed =
  | "tier1_rule"
  | "tier2_cache"
  | "tier3_rag_llm"
  | "tool_call"
  | "refusal";

export type TicketPriority = "P1" | "P2" | "P3" | "P4";

export type TicketCategory =
  | "network"
  | "identity"
  | "hardware"
  | "software"
  | "security"
  | "general"
  | "collaboration"
  | "lifecycle"
  | "infra";

export type TicketStatus = "open" | "in_progress" | "waiting_user" | "resolved" | "closed";

export type DocAccessLevel = "public" | "it_admin";

export interface HealthResponse {
  status: string;
  version: string;
}

export interface Telemetry {
  latency_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  estimated_cost_usd: number;
  pii_redacted: boolean;
  injection_flagged: boolean;
}

export interface Citation {
  chunk_id: string;
  doc_code: string;
  doc_title: string;
  section: string;
  access_level: string;
  rrf_score: number;
  vec_sim: number | null;
  fts_rank: number | null;
}

export interface CacheCitation {
  doc_code: string;
  section?: string | null;
}

export type MessageCitation = Citation | CacheCitation;

export interface ToolCall {
  tool: string;
  arguments: Record<string, unknown>;
  result: unknown;
}

export interface ChatRequest {
  domain_id?: string;
  conversation_id?: string | null;
  message: string;
}

export interface ChatResponse {
  request_id: string;
  conversation_id: string | null;
  message_id: string | null;
  reply: string;
  tier_used: TierUsed;
  matched_rule_key: string | null;
  citations: MessageCitation[];
  tool_calls: ToolCall[];
  telemetry: Telemetry;
}

export interface FeedbackRequest {
  message_id: string;
  rating: -1 | 1;
  comment?: string | null;
}

export interface FeedbackRow {
  id: string;
  message_id: string;
  user_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  domain_id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  tier_used: TierUsed | null;
  citations: MessageCitation[];
  tool_calls: ToolCall[];
  latency_ms: number | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  estimated_cost_usd: number | null;
  created_at: string;
}

export interface DocumentRow {
  id: string;
  domain_id: string;
  doc_code: string;
  title: string;
  category: string;
  access_level: DocAccessLevel;
  version: string;
  owner_team: string;
  source_path: string | null;
  is_active: boolean;
  updated_at: string;
  created_at: string;
}

export type RuleMatchType = "keyword" | "regex" | "exact";

export interface RuleRow {
  id: string;
  domain_id: string;
  rule_key: string;
  category: string;
  match_type: RuleMatchType;
  patterns: string[];
  reply_text: string;
  action_hint: string | null;
  priority: number;
  is_active: boolean;
  created_at: string;
}

export interface Ticket {
  id: string;
  ticket_number: string;
  domain_id: string;
  user_id: string | null;
  requester_name: string;
  requester_email: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  error_code: string | null;
  summary: string;
  description: string | null;
  assigned_to: string;
  sla_due_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateTicketRequest {
  category: TicketCategory;
  priority: TicketPriority;
  summary: string;
  error_code?: string | null;
}

export interface AuditTrace {
  id: string;
  request_id: string;
  conversation_id: string | null;
  user_id: string | null;
  domain_id: string;
  user_role_snapshot: UserRole;
  tier_fired: TierUsed;
  matched_rule_key: string | null;
  retrieved_chunk_ids: string[];
  top_score: number | null;
  pii_redacted: boolean;
  injection_flagged: boolean;
  latency_ms: number | null;
  created_at: string;
}

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string | null;
  tier_used: TierUsed | null;
  citations: MessageCitation[];
  tool_calls: ToolCall[];
  latency_ms: number | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  estimated_cost_usd: number | null;
  pii_redacted: boolean | null;
  injection_flagged: boolean | null;
  matched_rule_key: string | null;
  pending?: boolean;
  persisted?: boolean;
}
