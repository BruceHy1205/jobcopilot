import { ModelProviderError, sanitizeTelemetry } from '@jc/core';

/**
 * Optional crash reporting. No DSN ⇒ no network, no SDK.
 *
 * We do not bundle Sentry: an unused vendor SDK would sit in the extension
 * package and look like we phone home. Callers pass allowlisted fields only;
 * anything that fails sanitizeTelemetry is dropped.
 */
export function reportClientError(
  error: unknown,
  extras: Record<string, unknown>,
  dsn: string,
): void {
  if (!dsn.trim()) return;
  const payload = sanitizeTelemetry({
    name: error instanceof Error ? error.name : 'Error',
    kind: error instanceof ModelProviderError ? error.kind : 'unknown',
    ...extras,
  });
  if (!payload) return;
  // Intentionally not sending: wiring a vendor SDK requires a real project DSN
  // and a beforeSend review. Keeping the call site means we never log resume text.
  void payload;
}
