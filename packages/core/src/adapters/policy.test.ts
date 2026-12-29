import { describe, expect, it } from 'vitest';
import { isBlockedExtractionHost } from './policy.js';

describe('isBlockedExtractionHost', () => {
  it('blocks LinkedIn job pages and subdomains', () => {
    expect(isBlockedExtractionHost('https://www.linkedin.com/jobs/view/123')).toBe(true);
    expect(isBlockedExtractionHost('https://linkedin.com/jobs/view/123')).toBe(true);
    expect(isBlockedExtractionHost('https://ae.linkedin.com/jobs/view/123')).toBe(true);
  });

  it('allows ATS hosts the product does support', () => {
    expect(isBlockedExtractionHost('https://boards.greenhouse.io/acme/jobs/1')).toBe(false);
    expect(isBlockedExtractionHost('https://jobs.lever.co/acme/abc')).toBe(false);
    expect(isBlockedExtractionHost('https://www.indeed.com/viewjob?jk=x')).toBe(false);
  });

  it('does not throw on garbage', () => {
    expect(isBlockedExtractionHost('not a url')).toBe(false);
  });
});
