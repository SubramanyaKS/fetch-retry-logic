# Changelog

## [1.2.0] - 2026-12-11

### Added
- Re-exported `FetchError`, `RetryOptions`, `RetryContext`, and `FetchRetryInit` from the package entry point.
- Added `onRetry` callback hook and optional per-attempt `timeout` option.
- Honored `Retry-After` headers on `503 Service Unavailable` in addition to `429 Too Many Requests`.
- Expanded Vitest suite from 3 to 11 tests covering network failures, non-retryable statuses, `AbortSignal`, HTTP-date `Retry-After`, `maxBackoff`, `onRetry`, and timeouts.
- Added GitHub Actions CI (`ci.yml`) and Trusted Publishing release workflow (`release.yml`).

### Changed
- Replaced recursive retry implementation with an iterative loop and immediate `AbortError` short-circuiting.

## [1.1.0]
- Added `Retry-After`, `maxBackoff`, and abortable sleep support.

## [1.0.0] - 2026-02-15
- Initial release of `fetch-retry-logic`.
