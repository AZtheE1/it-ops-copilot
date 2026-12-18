export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  readonly retryAfterSeconds: number | null;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId: string | null = null,
    retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  if (error instanceof Error) {
    return new ApiError(0, "CLIENT_ERROR", error.message || "An unexpected error occurred.");
  }
  return new ApiError(0, "CLIENT_ERROR", "An unexpected error occurred.");
}

export interface ErrorPresentation {
  title: string;
  hint: string;
}

export function describeApiError(error: ApiError): ErrorPresentation {
  if (error.status === 401 || error.code === "UNAUTHORIZED") {
    return {
      title: "Session expired",
      hint: "Your session is no longer valid. Redirecting you to sign in.",
    };
  }
  if (error.status === 403 || error.code === "FORBIDDEN") {
    return {
      title: "Access restricted",
      hint: "Your server-verified role does not permit this action.",
    };
  }
  if (error.status === 422 || error.code === "VALIDATION_ERROR") {
    return {
      title: "Validation failed",
      hint: "Check the submitted fields. Chat messages must be between 1 and 2,000 characters.",
    };
  }
  if (error.status === 429 || error.code === "RATE_LIMIT_EXCEEDED") {
    const seconds = error.retryAfterSeconds;
    return {
      title: "Rate limit reached",
      hint:
        seconds !== null && seconds > 0
          ? `Too many requests. Retry in about ${seconds} seconds.`
          : "Too many requests. Wait a moment before retrying.",
    };
  }
  if (error.code === "REQUEST_TIMEOUT" || error.status === 504) {
    return {
      title: "Request timed out",
      hint: "The backend took too long to respond. Check its status and try again.",
    };
  }
  if (error.status === 503 || error.code === "DATABASE_UNAVAILABLE") {
    return {
      title: "Backend unavailable",
      hint: "The FastAPI backend or Supabase is temporarily unavailable. Confirm the API is running and retry.",
    };
  }
  if (error.status === 0 || error.code === "BACKEND_UNAVAILABLE") {
    return {
      title: "Backend offline",
      hint: "Cannot reach the FastAPI service. Start it locally and confirm the API base URL configuration.",
    };
  }
  if (error.status === 404 || error.code === "NOT_FOUND") {
    return {
      title: "Not found",
      hint: "The requested record does not exist or is outside your access scope.",
    };
  }
  return {
    title: "Request failed",
    hint: "The backend returned an error. Review the details and try again.",
  };
}
