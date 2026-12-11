import { FetchError } from "./error.js";
import type { FetchRetryInit, RetryContext, RetryOptions } from "./types.js";

export { FetchError } from "./error.js";
export type { FetchRetryInit, RetryContext, RetryOptions } from "./types.js";

const DEFAULT_OPTIONS = {
  retries: 3,
  backoff: 1000,
  jitter: true,
  retryOn: [408, 429, 500, 502, 503, 504],
  maxBackoff: 30_000,
};

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function parseRetryAfterMs(headers?: Headers): number | undefined {
  const retryAfter = headers?.get("Retry-After");
  if (!retryAfter) return undefined;

  const seconds = Number(retryAfter);
  if (!Number.isNaN(seconds)) {
    return Math.max(0, seconds * 1000);
  }

  const parsedDate = Date.parse(retryAfter);
  if (!Number.isNaN(parsedDate)) {
    return Math.max(0, parsedDate - Date.now());
  }

  return undefined;
}

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }

    const id = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(id);
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    };

    function cleanup() {
      signal?.removeEventListener("abort", onAbort);
    }

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchWithOptionalTimeout(
  url: string | URL,
  fetchOptions: RequestInit,
  timeoutMs?: number
): Promise<Response> {
  if (!timeoutMs || timeoutMs <= 0) {
    return fetch(url, fetchOptions);
  }

  const controller = new AbortController();
  const externalSignal = fetchOptions.signal;

  if (externalSignal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  let timedOut = false;
  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  try {
    return await fetch(url, { ...fetchOptions, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new Error(`Request timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timerId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export async function fetchRetry(
  url: string | URL,
  options: FetchRetryInit = {}
): Promise<Response> {
  const { retry = {}, ...fetchOptions } = options;
  const maxRetries = retry.retries ?? DEFAULT_OPTIONS.retries;
  const baseBackoff = retry.backoff ?? DEFAULT_OPTIONS.backoff;
  const useJitter = retry.jitter ?? DEFAULT_OPTIONS.jitter;
  const retryOn = retry.retryOn ?? DEFAULT_OPTIONS.retryOn;
  const maxBackoff = retry.maxBackoff ?? DEFAULT_OPTIONS.maxBackoff;
  const timeout = retry.timeout;
  const onRetry = retry.onRetry;

  let currentBackoff = baseBackoff;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (fetchOptions.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    try {
      const response = await fetchWithOptionalTimeout(url, fetchOptions, timeout);

      if (!response.ok && attempt < maxRetries && retryOn.includes(response.status)) {
        throw new FetchError(
          response.statusText || `HTTP ${response.status}`,
          response.status,
          response.headers
        );
      }

      return response;
    } catch (error: unknown) {
      // Never retry caller-initiated aborts
      if (isAbortError(error)) {
        throw error;
      }
      if (fetchOptions.signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      if (attempt >= maxRetries) {
        throw error;
      }

      let delay: number | undefined;
      if (error instanceof FetchError && (error.status === 429 || error.status === 503)) {
        delay = parseRetryAfterMs(error.headers);
      }

      if (delay === undefined) {
        const jitter = useJitter ? Math.random() * currentBackoff : 0;
        delay = currentBackoff + jitter;
      }

      delay = Math.min(delay, maxBackoff);

      onRetry?.({
        attempt: attempt + 1,
        maxRetries,
        delay,
        error,
      });

      await sleep(delay, fetchOptions.signal);
      currentBackoff = Math.min(currentBackoff * 2, maxBackoff);
    }
  }

  throw new Error("Unexpected retry loop termination");
}
