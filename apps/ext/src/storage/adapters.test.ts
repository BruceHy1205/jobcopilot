import { AdapterConfigSchema } from '@jc/core/adapters';
import { describe, expect, it } from 'vitest';

describe('user-supplied adapter JSON', () => {
  it('accepts the documented template shape', () => {
    const parsed = AdapterConfigSchema.parse({
      id: 'example-board',
      version: 1,
      urlPatterns: ['https://jobs.example.com/*'],
      selectors: {
        title: ['h1'],
        company: ['.company-name'],
        description: ['article'],
      },
    });
    expect(parsed.id).toBe('example-board');
  });

  it('rejects executable-looking configs', () => {
    expect(() =>
      AdapterConfigSchema.parse({
        id: 'x',
        version: 1,
        urlPatterns: ['*'],
        selectors: { title: ['h1'] },
      }),
    ).toThrow();
  });
});
