import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROVIDER_SETTINGS,
  effectiveMode,
  hydrateSettings,
  isConfigured,
} from './provider-config.js';

describe('hydrateSettings', () => {
  it('fills locale and mode for settings saved before those fields existed', () => {
    const next = hydrateSettings({
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-test',
      models: { fast: 'deepseek-chat' },
      demoMode: false,
    } as Partial<typeof DEFAULT_PROVIDER_SETTINGS>);
    expect(next.locale).toBe('zh');
    expect(next.mode).toBe('byok');
    expect(next.baseUrl).toBe('https://api.deepseek.com/v1');
    expect(next.models.fast).toBe('deepseek-chat');
    expect(next.models.deep).toBe('mimo-v2.6-pro');
    expect(next.hostedToken).toBe('');
    expect(next.embeddingModel).toBe('');
  });

  it('moves an untouched DeepSeek default onto MiMo Token Plan and keeps demo mode', () => {
    const next = hydrateSettings({
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      models: { fast: 'deepseek-chat', deep: 'deepseek-chat' },
      demoMode: true,
      mode: 'demo',
    });
    expect(next.baseUrl).toBe(DEFAULT_PROVIDER_SETTINGS.baseUrl);
    expect(next.models).toEqual(DEFAULT_PROVIDER_SETTINGS.models);
    expect(next.demoMode).toBe(true);
    expect(effectiveMode(next)).toBe('demo');
  });

  it('keeps demoMode authoritative over a stale mode field', () => {
    const next = hydrateSettings({
      ...DEFAULT_PROVIDER_SETTINGS,
      demoMode: true,
      mode: 'byok',
    });
    expect(effectiveMode(next)).toBe('demo');
    expect(isConfigured(next)).toBe(true);
  });
});

describe('isConfigured', () => {
  it('requires a hosted token in hosted mode and an API key in BYOK', () => {
    expect(
      isConfigured({ ...DEFAULT_PROVIDER_SETTINGS, mode: 'hosted', hostedToken: '' }),
    ).toBe(false);
    expect(
      isConfigured({ ...DEFAULT_PROVIDER_SETTINGS, mode: 'hosted', hostedToken: 'tok' }),
    ).toBe(true);
    expect(isConfigured({ ...DEFAULT_PROVIDER_SETTINGS, apiKey: '' })).toBe(false);
    expect(isConfigured({ ...DEFAULT_PROVIDER_SETTINGS, apiKey: 'sk-x' })).toBe(true);
  });
});
