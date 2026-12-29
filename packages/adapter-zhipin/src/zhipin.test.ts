import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHTML } from 'linkedom';
import { describe, expect, it } from 'vitest';
import { extractWithConfig, matchesUrl, resolveExtraction, type PageSnapshot } from '@jc/core/adapters';
import { ZHIPIN_ADAPTER } from './index.js';

const dir = dirname(fileURLToPath(import.meta.url));

function snapshotFromHtml(html: string, url: string): PageSnapshot {
  const { document } = parseHTML(html);
  return {
    url,
    title: document.querySelector('title')?.textContent ?? '',
    innerText: document.body?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    queryText: (selector) => {
      const node = document.querySelector(selector);
      const text = node?.textContent?.replace(/\s+/g, ' ').trim();
      return text && text.length > 0 ? text : null;
    },
  };
}

describe('zhipin adapter (opt-in package)', () => {
  const html = readFileSync(join(dir, '__fixtures__/zhipin-like.html'), 'utf8');
  const page = snapshotFromHtml(html, 'https://www.zhipin.com/job_detail/demo.html');

  it('matches Boss job URLs only', () => {
    expect(matchesUrl('https://www.zhipin.com/job_detail/abc123.html', ZHIPIN_ADAPTER.urlPatterns)).toBe(
      true,
    );
    expect(matchesUrl('https://www.linkedin.com/jobs/view/1', ZHIPIN_ADAPTER.urlPatterns)).toBe(false);
  });

  it('pulls title, company, salary and the full description', () => {
    const fields = extractWithConfig(page, ZHIPIN_ADAPTER);
    expect(fields.title).toBe('AI 应用开发工程师');
    expect(fields.company).toBe('北风数据');
    expect(fields.salaryRange).toBe('25-40K');
    expect(fields.description).toContain('Kubernetes');
  });

  it('reports method=adapter when registered explicitly', () => {
    const outcome = resolveExtraction(page, [ZHIPIN_ADAPTER]);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.method).toBe('adapter');
      expect(outcome.adapterId).toBe('zhipin');
    }
  });
});
