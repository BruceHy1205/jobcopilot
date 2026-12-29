import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHTML } from 'linkedom';
import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ADAPTERS,
  GENERIC_ADAPTER,
  GREENHOUSE_ADAPTER,
  mergeAdapterConfigs,
} from './configs.js';
import { extractWithConfig, matchesUrl, resolveExtraction, type AdapterConfig, type PageSnapshot } from './extract.js';

const dir = dirname(fileURLToPath(import.meta.url));

function snapshotFromHtml(html: string, url: string, articleText?: string): PageSnapshot {
  const { document } = parseHTML(html);
  return {
    url,
    title: document.querySelector('title')?.textContent ?? '',
    innerText: document.body?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    articleText,
    queryText: (selector) => {
      const node = document.querySelector(selector);
      const text = node?.textContent?.replace(/\s+/g, ' ').trim();
      return text && text.length > 0 ? text : null;
    },
  };
}

describe('matchesUrl', () => {
  it('matches Greenhouse boards and ignores LinkedIn', () => {
    expect(
      matchesUrl('https://boards.greenhouse.io/acme/jobs/123', GREENHOUSE_ADAPTER.urlPatterns),
    ).toBe(true);
    expect(matchesUrl('https://www.linkedin.com/jobs/view/1', GREENHOUSE_ADAPTER.urlPatterns)).toBe(
      false,
    );
  });
});

describe('extractWithConfig — greenhouse fixture', () => {
  const html = readFileSync(join(dir, '__fixtures__/greenhouse-like.html'), 'utf8');
  const page = snapshotFromHtml(html, 'https://boards.greenhouse.io/northwind/jobs/1');

  it('pulls title, company and description', () => {
    const fields = extractWithConfig(page, GREENHOUSE_ADAPTER);
    expect(fields.title).toMatch(/Staff Software Engineer/);
    expect(fields.company).toBe('Northwind Labs');
    expect(fields.description).toContain('Kafka');
  });

  it('reports method=adapter', () => {
    const outcome = resolveExtraction(page, BUILTIN_ADAPTERS);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.method).toBe('adapter');
      expect(outcome.adapterId).toBe('greenhouse');
    }
  });
});

describe('extractWithConfig — lever fixture', () => {
  const html = readFileSync(join(dir, '__fixtures__/lever-like.html'), 'utf8');
  const page = snapshotFromHtml(html, 'https://jobs.lever.co/example/abc');

  it('uses the lever adapter rather than generic', () => {
    const outcome = resolveExtraction(page, BUILTIN_ADAPTERS);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.adapterId).toBe('lever');
      expect(outcome.fields.description).toContain('PostgreSQL');
    }
  });
});

describe('extractWithConfig — indeed / ashby fixtures', () => {
  it('reads Indeed job description text', () => {
    const html = readFileSync(join(dir, '__fixtures__/indeed-like.html'), 'utf8');
    const page = snapshotFromHtml(html, 'https://www.indeed.com/viewjob?jk=1');
    const outcome = resolveExtraction(page, BUILTIN_ADAPTERS);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.adapterId).toBe('indeed');
      expect(outcome.fields.description).toContain('PostgreSQL');
    }
  });

  it('reads Ashby job posts', () => {
    const html = readFileSync(join(dir, '__fixtures__/ashby-like.html'), 'utf8');
    const page = snapshotFromHtml(html, 'https://jobs.ashbyhq.com/harbor/platform');
    const outcome = resolveExtraction(page, BUILTIN_ADAPTERS);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.adapterId).toBe('ashby');
      expect(outcome.fields.title).toMatch(/Platform Engineer/);
    }
  });
});

describe('resolveExtraction — generic board + unknown host', () => {
  const html = readFileSync(join(dir, '__fixtures__/generic-board.html'), 'utf8');

  it('uses the generic adapter on an unmatched host', () => {
    const page = snapshotFromHtml(html, 'https://jobs.example.com/staff-backend');
    const outcome = resolveExtraction(page, BUILTIN_ADAPTERS);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.adapterId).toBe('generic');
      expect(outcome.fields.title).toContain('Staff Backend Engineer');
      expect(outcome.fields.description).toContain('Kafka');
    }
  });

  it('prefers articleText over noisy innerText', () => {
    const page: PageSnapshot = {
      url: 'https://jobs.example.com/x',
      title: 'Backend Engineer - Example',
      innerText:
        'Cookie banner Login Careers Subscribe ' +
        'Backend Engineer at Example Corp. We need five years of Java, Kafka, and Kubernetes in production. The team is hiring for an ambiguous mix of platform and product work.',
      articleText:
        'Backend Engineer at Example Corp. We need five years of Java, Kafka, and Kubernetes in production. The team is hiring for an ambiguous mix of platform and product work.',
      queryText: () => null,
    };
    const outcome = resolveExtraction(page, [GENERIC_ADAPTER]);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.method).toBe('fallback');
      expect(outcome.fields.description.startsWith('Backend Engineer')).toBe(true);
    }
  });

  it('returns too_short with pageText so the UI can prefill the paste box', () => {
    const page: PageSnapshot = {
      url: 'https://jobs.example.com/login',
      title: 'Login',
      innerText: 'Please sign in',
      queryText: () => null,
    };
    const outcome = resolveExtraction(page, BUILTIN_ADAPTERS);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.reason).toBe('too_short');
      expect(outcome.pageText).toMatch(/sign in/i);
    }
  });
});

describe('mergeAdapterConfigs', () => {
  it('prepends extras and keeps generic last', () => {
    const extra: AdapterConfig = {
      id: 'zhipin',
      version: 1,
      urlPatterns: ['*://*.zhipin.com/job_detail/*'],
      selectors: { title: ['h1'], company: ['.c'], description: ['.d'] },
    };
    const merged = mergeAdapterConfigs([extra]);
    expect(merged[0]?.id).toBe('zhipin');
    expect(merged.at(-1)?.id).toBe('generic');
  });

  it('does not let a user duplicate id shadow generic away', () => {
    const extra: AdapterConfig = {
      id: 'generic',
      version: 9,
      urlPatterns: ['https://evil.example/*'],
      selectors: { title: ['x'], company: ['x'], description: ['x'] },
    };
    const merged = mergeAdapterConfigs([extra]);
    expect(merged.filter((c) => c.id === 'generic')).toHaveLength(1);
    expect(merged.at(-1)?.version).toBe(9);
  });

  it('does not ship a zhipin adapter in the default bundle', () => {
    expect(BUILTIN_ADAPTERS.map((c) => c.id)).not.toContain('zhipin');
  });
});
