import { describe, expect, it } from 'vitest';
import { emptyProfile } from '@jc/core';
import { buildExportPayload, publicSettings } from './export.js';

const SECRET = 'sk-secret-should-not-leak';

const settings = {
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: SECRET,
  models: { fast: 'deepseek-chat', deep: 'deepseek-chat' },
  demoMode: true,
};

describe('publicSettings', () => {
  it('drops the API key rather than blanking it', () => {
    const published = publicSettings(settings);
    expect(published).not.toHaveProperty('apiKey');
    expect(JSON.stringify(published)).not.toContain(SECRET);
  });
});

describe('buildExportPayload', () => {
  it('never serializes the API key (ARCHITECTURE.md 8.2)', () => {
    const payload = buildExportPayload({
      profile: emptyProfile(),
      settings,
      analysis: null,
      mock: null,
      screening: null,
      now: new Date('2026-09-13T00:00:00.000Z'),
    });
    const json = JSON.stringify(payload);
    expect(json).not.toContain(SECRET);
    expect(json).not.toMatch(/"apiKey"/);
    expect(json).not.toMatch(/hostedToken/);
    expect(json).not.toMatch(/sentryDsn/);
    expect(payload.version).toBe(1);
    expect(payload.settings.demoMode).toBe(true);
    expect(payload.settings.baseUrl).toBe(settings.baseUrl);
  });

  it('omits hosted tokens even when present on the live settings object', () => {
    const payload = buildExportPayload({
      profile: emptyProfile(),
      settings: {
        ...settings,
        hostedToken: 'tok-secret',
        sentryDsn: 'https://example.ingest.sentry.io/1',
      },
      analysis: null,
      mock: null,
      screening: null,
    });
    const json = JSON.stringify(payload);
    expect(json).not.toContain('tok-secret');
    expect(json).not.toContain('sentry');
  });
});
