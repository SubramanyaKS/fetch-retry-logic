# 🚀 fetch-retry-logic

[![npm version](https://img.shields.io/npm/v/fetch-retry-logic.svg)](https://www.npmjs.com/package/fetch-retry-logic)
[![npm downloads](https://img.shields.io/npm/dm/fetch-retry-logic.svg)](https://www.npmjs.com/package/fetch-retry-logic)
[![CI](https://github.com/SubramanyaKS/fetch-retry-logic/actions/workflows/ci.yml/badge.svg)](https://github.com/SubramanyaKS/fetch-retry-logic/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

A lightweight, **zero-dependency** wrapper for the native Fetch API that adds exponential backoff, jitter, `Retry-After` handling (`429` & `503`), per-attempt timeouts, `onRetry` hooks, and `AbortSignal` support.

## Features

- ⚡ **Zero Dependencies:** Built directly on the native Fetch API.
- 📈 **Exponential Backoff + Jitter:** Prevents retry storms with `maxBackoff` clamping.
- ⏱️ **`Retry-After` Aware:** Honors both numeric (seconds) and HTTP-date `Retry-After` headers on `429` and `503` responses.
- 🛑 **Abortable & Timeout Ready:** Supports standard `AbortSignal` and optional per-attempt `timeout`.
- 🔒 **TypeScript First:** Exports `fetchRetry`, `FetchError`, `RetryOptions`, `RetryContext`, and `FetchRetryInit`.

## Installation

```bash
npm install fetch-retry-logic
```

## Usage

```ts
import { fetchRetry, type RetryOptions } from "fetch-retry-logic";

const response = await fetchRetry("https://api.example.com/data", {
  method: "GET",
  retry: {
    retries: 4,
    backoff: 500,
    jitter: true,
    maxBackoff: 15_000,
    timeout: 5_000,
    retryOn: [408, 429, 500, 502, 503, 504],
    onRetry: ({ attempt, delay }) => {
      console.warn(`Retry #${attempt} in ${Math.round(delay)}ms`);
    },
  },
});

const data = await response.json();
```

## Configuration Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `retries` | `number` | `3` | Total retry attempts after the initial request |
| `backoff` | `number` | `1000` | Base delay in ms (doubles on each retry) |
| `jitter` | `boolean` | `true` | Adds random jitter to the backoff delay |
| `retryOn` | `number[]` | `[408, 429, 500, 502, 503, 504]` | HTTP status codes that trigger a retry |
| `maxBackoff` | `number` | `30000` | Maximum delay cap in ms |
| `timeout` | `number` | — | Optional per-attempt timeout in ms |
| `onRetry` | `(ctx: RetryContext) => void` | — | Optional callback invoked before each retry wait |

## Author

[Subramanya KS](https://github.com/SubramanyaKS)

## License

MIT — see [LICENSE](./LICENSE) for details.
