import { describe, expect, it } from 'vitest';
import { originPatternOf } from './permissions.js';

describe('originPatternOf', () => {
  it('turns an OpenAI-compatible base URL into a host permission pattern', () => {
    expect(originPatternOf('https://api.deepseek.com/v1')).toBe('https://api.deepseek.com/*');
    expect(originPatternOf('http://localhost:11434/v1/')).toBe('http://localhost:11434/*');
  });

  it('rejects non-http schemes', () => {
    expect(originPatternOf('chrome://extensions')).toBeNull();
    expect(originPatternOf('not-a-url')).toBeNull();
  });
});
