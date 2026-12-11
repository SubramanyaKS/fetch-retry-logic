import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchRetry, type RetryContext } from "../src/index.js";

describe("fetchRetry", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("retries 2 times on 500 and then succeeds", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ data: "success" }),
      });

    globalThis.fetch = mockFetch;

    const res = await fetchRetry("https://api.test.com", {
      retry: { retries: 3, backoff: 5, jitter: false },
    });

    expect(res.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("does not forward the `retry` option to the underlying fetch call", async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({ ok: true, status: 200 });
    globalThis.fetch = mockFetch;

    await fetchRetry("https://api.test.com", {
      method: "GET",
      retry: { retries: 1, backoff: 5 },
    });

    const calledOptions = mockFetch.mock.calls[0][1];
    expect(calledOptions).not.toHaveProperty("retry");
  });

  it("does not retry non-retryable HTTP status codes like 404 or 400", async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 404 });
    globalThis.fetch = mockFetch;

    const res = await fetchRetry("https://api.test.com/missing", {
      retry: { retries: 3, backoff: 5 },
    });

    expect(res.status).toBe(404);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("returns the final failed Response when retries are exhausted on retryable status", async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    globalThis.fetch = mockFetch;

    const res = await fetchRetry("https://api.test.com", {
      retry: { retries: 2, backoff: 1, jitter: false },
    });

    expect(res.status).toBe(503);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("retries network errors and rethrows once retries are exhausted", async () => {
    const mockFetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    globalThis.fetch = mockFetch;

    await expect(
      fetchRetry("https://api.test.com", {
        retry: { retries: 2, backoff: 1, jitter: false },
      })
    ).rejects.toThrow("Failed to fetch");

    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("honors numeric `Retry-After` (seconds) on both 429 and 503", async () => {
    vi.useFakeTimers();

    const firstResp = {
      ok: false,
      status: 429,
      statusText: "Too Many Requests",
      headers: { get: (n: string) => (n === "Retry-After" ? "1" : null) },
    };
    const secondResp = {
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
      headers: { get: (n: string) => (n === "Retry-After" ? "2" : null) },
    };
    const thirdResp = { ok: true, status: 200 };

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(firstResp)
      .mockResolvedValueOnce(secondResp)
      .mockResolvedValueOnce(thirdResp);

    globalThis.fetch = mockFetch;

    const p = fetchRetry("https://api.test.com", {
      retry: { retries: 2, backoff: 10 },
    });

    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(2000);

    const res = await p;
    expect(res.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("honors HTTP-date `Retry-After` header", async () => {
    vi.useFakeTimers();
    const now = new Date("2026-12-11T00:00:00.000Z").getTime();
    vi.setSystemTime(now);

    const futureDate = new Date(now + 1500).toUTCString();
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: { get: (n: string) => (n === "Retry-After" ? futureDate : null) },
      })
      .mockResolvedValueOnce({ ok: true, status: 200 });

    globalThis.fetch = mockFetch;

    const p = fetchRetry("https://api.test.com", { retry: { retries: 1, backoff: 10 } });
    await vi.advanceTimersByTimeAsync(1500);

    const res = await p;
    expect(res.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("immediately rejects without retrying when AbortSignal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    const mockFetch = vi.fn();
    globalThis.fetch = mockFetch;

    await expect(
      fetchRetry("https://api.test.com", {
        signal: controller.signal,
        retry: { retries: 3, backoff: 10 },
      })
    ).rejects.toThrow("Aborted");

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("aborts during retry sleep when AbortSignal fires", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();

    const mockFetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 500 });
    globalThis.fetch = mockFetch;

    const p = fetchRetry("https://api.test.com", {
      signal: controller.signal,
      retry: { retries: 2, backoff: 5000, jitter: false },
    });

    await Promise.resolve();
    controller.abort();

    await expect(p).rejects.toThrow("Aborted");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("clamps exponential backoff to maxBackoff and invokes onRetry callback", async () => {
    const delays: number[] = [];
    const attempts: number[] = [];

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: true, status: 200 });

    globalThis.fetch = mockFetch;

    await fetchRetry("https://api.test.com", {
      retry: {
        retries: 3,
        backoff: 10,
        jitter: false,
        maxBackoff: 15,
        onRetry: (ctx: RetryContext) => {
          attempts.push(ctx.attempt);
          delays.push(ctx.delay);
        },
      },
    });

    expect(attempts).toEqual([1, 2]);
    expect(delays).toEqual([10, 15]);
  });

  it("retries when a per-attempt timeout expires", async () => {
    vi.useFakeTimers();

    const mockFetch = vi
      .fn()
      .mockImplementationOnce(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError"))
            );
          })
      )
      .mockResolvedValueOnce({ ok: true, status: 200 });

    globalThis.fetch = mockFetch;

    const p = fetchRetry("https://api.test.com", {
      retry: { retries: 1, backoff: 50, jitter: false, timeout: 100 },
    });

    await vi.advanceTimersByTimeAsync(100);
    await vi.advanceTimersByTimeAsync(50);

    const res = await p;
    expect(res.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
