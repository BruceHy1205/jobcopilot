/**
 * Allowlisted error metadata for optional crash reporting.
 *
 * Default policy: drop the event unless every remaining field is in this list.
 * Resume text, job descriptions, API keys, and prompt bodies are never allowed
 * through — a future Sentry `beforeSend` must call this before any network I/O.
 */
export const TELEMETRY_ALLOWLIST = [
  'name',
  'kind',
  'adapterId',
  'extractionMethod',
  'promptVersion',
  'locale',
] as const;

export type TelemetryField = (typeof TELEMETRY_ALLOWLIST)[number];

const SECRETISH = /api[_-]?key|authorization|bearer|sk-[a-z0-9]|resume|job.?description|prompt/i;

export function sanitizeTelemetry(
  payload: Record<string, unknown>,
): Record<string, string> | null {
  const out: Record<string, string> = {};
  for (const key of TELEMETRY_ALLOWLIST) {
    const value = payload[key];
    if (value === undefined || value === null) continue;
    const text = String(value);
    if (text.length > 80) return null;
    if (SECRETISH.test(key) || SECRETISH.test(text)) return null;
    out[key] = text;
  }
  return Object.keys(out).length > 0 ? out : null;
}
