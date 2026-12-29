import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ModelProviderError } from '@jc/core';
import { DEFAULT_PROVIDER_SETTINGS } from '../storage/provider-config.js';
import { HostedProvider } from './hosted.js';

const Tiny = z.object({ ok: z.boolean() });

describe('HostedProvider', () => {
  it('fails closed when no token is configured', async () => {
    const provider = new HostedProvider({
      ...DEFAULT_PROVIDER_SETTINGS,
      mode: 'hosted',
      hostedBaseUrl: 'https://api.example.com',
      hostedToken: '',
    });
    await expect(
      provider.generateStructured({
        schema: Tiny,
        system: 'x',
        user: 'y',
        tier: 'fast',
      }),
    ).rejects.toThrow(ModelProviderError);
  });

  it('rejects streaming until the hosted API exists', async () => {
    const provider = new HostedProvider({
      ...DEFAULT_PROVIDER_SETTINGS,
      mode: 'hosted',
      hostedBaseUrl: 'https://api.example.com',
      hostedToken: 'tok',
    });
    await expect(async () => {
      for await (const _chunk of provider.streamChat({
        messages: [{ role: 'user', content: 'hi' }],
        tier: 'deep',
      })) {
        void _chunk;
      }
    }).rejects.toBeInstanceOf(ModelProviderError);
  });
});
