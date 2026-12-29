import { describe, expect, it } from 'vitest';
import { ModelProviderError, type ModelProvider, type StructuredRequest } from '../ports/provider.js';
import { generateStructuredRetry } from './retry.js';
import { z } from 'zod';

const Schema = z.object({ ok: z.boolean() });

describe('generateStructuredRetry', () => {
  it('retries once on schema_mismatch then succeeds', async () => {
    let calls = 0;
    const provider: ModelProvider = {
      async generateStructured<T>(_req: StructuredRequest<T>) {
        calls += 1;
        if (calls === 1) throw new ModelProviderError('bad shape', 'schema_mismatch');
        return { data: { ok: true } as T, modelId: 'test' };
      },
      async *streamChat() {
        yield '';
      },
    };
    const result = await generateStructuredRetry(provider, {
      schema: Schema,
      system: '',
      user: '',
      tier: 'fast',
    });
    expect(calls).toBe(2);
    expect(result.data).toEqual({ ok: true });
  });

  it('does not retry invalid credentials', async () => {
    const provider: ModelProvider = {
      async generateStructured() {
        throw new ModelProviderError('nope', 'invalid_credentials');
      },
      async *streamChat() {
        yield '';
      },
    };
    await expect(
      generateStructuredRetry(provider, { schema: Schema, system: '', user: '', tier: 'fast' }),
    ).rejects.toMatchObject({ kind: 'invalid_credentials' });
  });
});
