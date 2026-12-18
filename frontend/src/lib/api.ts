import { ApiError } from "@/lib/errors";
import type {
  AuditTrace,
  ChatRequest,
  ChatResponse,
  Conversation,
  CreateTicketRequest,
  DocumentRow,
  FeedbackRequest,
  FeedbackRow,
  HealthResponse,
  MessageRow,
  RuleRow,
  Ticket,
} from "@/lib/types";

const FALLBACK_API_BASE_URL = "http://127.0.0.1:8000";
export const UNAUTHORIZED_EVENT = "northstar:unauthorized";
let unauthorizedDispatched = false;

function resolveApiBaseUrl(raw: string | undefined): string {
  const value = raw?.trim();
  if (!value) {
    return FALLBACK_API_BASE_URL;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return FALLBACK_API_BASE_URL;
    }
    // A query/hash base URL is not a valid API origin and must never receive auth tokens.
    if (parsed.search || parsed.hash) {
      return FALLBACK_API_BASE_URL;
    }
    return value.replace(/\/+$/, "");
  } catch {
    return FALLBACK_API_BASE_URL;
  }
}

export const API_BASE_URL = resolveApiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL);

interface RequestOptions {
  method?: "GET" | "POST";
  token?: string;
  body?: unknown;
  timeoutMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const root = isRecord(payload) ? payload : null;
  const envelope = root && isRecord(root.error) ? root.error : null;

  const code =
    envelope && typeof envelope.code === "string" ? envelope.code : `HTTP_${response.status}`;
  const message =
    envelope && typeof envelope.message === "string"
      ? envelope.message
      : response.statusText || `Request failed with status ${response.status}.`;
  const requestId =
    envelope && typeof envelope.request_id === "string"
      ? envelope.request_id
      : response.headers.get("X-Request-ID");

  const retryHeader = response.headers.get("Retry-After");
  const parsedRetry = retryHeader ? Number.parseInt(retryHeader, 10) : Number.NaN;
  const retryAfterSeconds =
    Number.isFinite(parsedRetry) && parsedRetry >= 0 ? parsedRetry : null;

  return new ApiError(response.status, code, message, requestId, retryAfterSeconds);
}

function notifyUnauthorized(error: ApiError): void {
  if (typeof window === "undefined" || unauthorizedDispatched) {
    return;
  }
  unauthorizedDispatched = true;
  window.dispatchEvent(new CustomEvent<ApiError>(UNAUTHORIZED_EVENT, { detail: error }));
  setTimeout(() => {
    unauthorizedDispatched = false;
  }, 2_000);
}

async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  if (options.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 60_000);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw new ApiError(
        504,
        "REQUEST_TIMEOUT",
        "The request timed out before FastAPI responded.",
        null,
        null,
      );
    }
    throw new ApiError(
      0,
      "BACKEND_UNAVAILABLE",
      `Unable to reach the FastAPI backend at ${API_BASE_URL}.`,
      null,
      null,
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const apiError = await parseErrorResponse(response);
    if (response.status === 401) {
      notifyUnauthorized(apiError);
    }
    throw apiError;
  }

  unauthorizedDispatched = false;

  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(
      502,
      "INVALID_RESPONSE",
      "The backend returned a response that was not valid JSON.",
    );
  }
}

export function getHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>("/health", { timeoutMs: 5_000 });
}

export function sendChat(token: string, payload: ChatRequest): Promise<ChatResponse> {
  return apiRequest<ChatResponse>("/api/v1/chat", {
    method: "POST",
    token,
    body: payload,
  });
}

export function submitFeedback(token: string, payload: FeedbackRequest): Promise<FeedbackRow> {
  return apiRequest<FeedbackRow>("/api/v1/feedback", {
    method: "POST",
    token,
    body: payload,
  });
}

export function getConversations(token: string): Promise<Conversation[]> {
  return apiRequest<Conversation[]>("/api/v1/conversations", { token });
}

export function getConversationMessages(token: string, conversationId: string): Promise<MessageRow[]> {
  return apiRequest<MessageRow[]>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`,
    { token },
  );
}

export function getDocuments(token: string): Promise<DocumentRow[]> {
  return apiRequest<DocumentRow[]>("/api/v1/documents", { token });
}

export function getRules(token: string, domainId?: string): Promise<RuleRow[]> {
  const query = domainId ? `?domain_id=${encodeURIComponent(domainId)}` : "";
  return apiRequest<RuleRow[]>(`/api/v1/rules${query}`, { token });
}

export function getTicket(token: string, ticketNumber: string): Promise<Ticket> {
  return apiRequest<Ticket>(`/api/v1/tickets/${encodeURIComponent(ticketNumber)}`, { token });
}

export function createTicket(token: string, payload: CreateTicketRequest): Promise<Ticket> {
  return apiRequest<Ticket>("/api/v1/tickets", {
    method: "POST",
    token,
    body: payload,
  });
}

export function getAdminTraces(token: string): Promise<AuditTrace[]> {
  return apiRequest<AuditTrace[]>("/api/v1/admin/traces", { token });
}
