import { describe, expect, it } from 'vitest';
import { sanitizeTelemetry } from './telemetry.js';

describe('sanitizeTelemetry', () => {
  it('keeps allowlisted diagnostic fields', () => {
    expect(
      sanitizeTelemetry({ name: 'ModelProviderError', kind: 'rate_limited', adapterId: 'greenhouse' }),
    ).toEqual({
      name: 'ModelProviderError',
      kind: 'rate_limited',
      adapterId: 'greenhouse',
    });
  });

  it('drops events that look like secrets or resume text', () => {
    expect(sanitizeTelemetry({ kind: 'sk-live-abcdefghijklmnopqrstuvwxyz' })).toBeNull();
    expect(sanitizeTelemetry({ name: 'error', extra: 'resume: I led Spark' })).toEqual({ name: 'error' });
    expect(sanitizeTelemetry({ kind: 'unknown', promptVersion: 'x'.repeat(200) })).toBeNull();
  });
});
