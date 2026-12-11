export interface RetryContext {
  /** 1-based retry attempt number */
  attempt: number;
  /** Maximum configured retries */
  maxRetries: number;
  /** Computed wait delay in milliseconds before this retry */
  delay: number;
  /** Error that triggered the retry (for network errors or FetchError) */
  error: unknown;
}

export interface RetryOptions {
  /** Total number of retry attempts after the initial request (default: 3) */
  retries?: number;
  /** Base backoff delay in ms; doubles on each retry (default: 1000) */
  backoff?: number;
  /** Adds random jitter to backoff delay to prevent retry storms (default: true) */
  jitter?: boolean;
  /** HTTP status codes that trigger a retry (default: [408, 429, 500, 502, 503, 504]) */
  retryOn?: number[];
  /** Upper bound in ms for backoff / Retry-After delays (default: 30000) */
  maxBackoff?: number;
  /** Optional per-attempt timeout in milliseconds */
  timeout?: number;
  /** Optional hook called before sleeping for each retry */
  onRetry?: (context: RetryContext) => void;
}

export type FetchRetryInit = RequestInit & {
  retry?: RetryOptions;
};
