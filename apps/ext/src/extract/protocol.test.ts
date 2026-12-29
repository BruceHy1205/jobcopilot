import { describe, expect, it } from 'vitest';
import type { ExtractionOutcome } from '@jc/core';
import {
  blockedHostResponse,
  classifyExtractUrl,
  EXTRACT_COPY,
  injectFailed,
  outcomeToResponse,
  PAGE_TEXT_LIMIT,
  responseAfterInject,
} from './protocol.js';

describe('outcomeToResponse', () => {
  it('copies adapter fields onto the UI-facing success shape', () => {
    const outcome: ExtractionOutcome = {
      ok: true,
      method: 'adapter',
      adapterId: 'zhipin',
      fields: {
        title: 'AI 应用开发工程师',
        company: '北风数据',
        description: '负责 RAG 与 FastAPI。'.repeat(8),
        salaryRange: '25-40K',
      },
    };
    const res = outcomeToResponse('https://www.zhipin.com/job_detail/x.html', outcome);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.adapterId).toBe('zhipin');
      expect(res.title).toBe('AI 应用开发工程师');
      expect(res.description).toContain('RAG');
    }
  });

  it('keeps whatever text was found so the paste box is not empty', () => {
    const outcome: ExtractionOutcome = {
      ok: false,
      reason: 'too_short',
      fields: { title: '登录后查看' },
      pageText: '请登录',
    };
    const res = outcomeToResponse('https://www.zhipin.com/job_detail/x.html', outcome);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.pageText).toBe('请登录');
      expect(res.title).toBe('登录后查看');
      expect(res.message).toMatch(/粘贴/);
    }
  });

  it('refuses LinkedIn before any DOM read', () => {
    const res = blockedHostResponse('https://www.linkedin.com/jobs/view/1');
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('blocked_host');
    expect(res.message).toMatch(/粘贴/);
  });
});

describe('classifyExtractUrl', () => {
  it('treats a missing url as no tab', () => {
    expect(classifyExtractUrl(undefined)).toEqual({
      kind: 'failure',
      response: { ok: false, reason: 'no_tab', message: EXTRACT_COPY.noTab },
    });
    expect(classifyExtractUrl('')).toMatchObject({ kind: 'failure', response: { reason: 'no_tab' } });
  });

  it('refuses browser UI pages before a host permission', () => {
    for (const url of [
      'chrome://extensions',
      'chrome-extension://abc/panel.html',
      'about:blank',
      'edge://settings',
      'devtools://devtools/bundled/inspector.html',
    ]) {
      const classified = classifyExtractUrl(url);
      expect(classified.kind).toBe('failure');
      if (classified.kind === 'failure') expect(classified.response.reason).toBe('unsupported');
    }
  });

  it('refuses LinkedIn without an origin grant', () => {
    const classified = classifyExtractUrl('https://www.linkedin.com/jobs/view/1');
    expect(classified.kind).toBe('failure');
    if (classified.kind === 'failure') expect(classified.response.reason).toBe('blocked_host');
  });

  it('returns the host pattern for a normal https page', () => {
    expect(classifyExtractUrl('https://example.com/jobs/1')).toEqual({
      kind: 'ready',
      origin: 'https://example.com/*',
      url: 'https://example.com/jobs/1',
    });
  });

  it('rejects addresses that cannot become a host permission', () => {
    const classified = classifyExtractUrl('not a url');
    expect(classified.kind).toBe('failure');
    if (classified.kind === 'failure') expect(classified.response.reason).toBe('unsupported');
  });
});

describe('inject failure leftover text', () => {
  it('drops blank leftovers and keeps real ones', () => {
    expect(injectFailed(EXTRACT_COPY.injectMissing)).not.toHaveProperty('pageText');
    expect(injectFailed(EXTRACT_COPY.injectMissing, '  \n  ')).not.toHaveProperty('pageText');
    expect(injectFailed(EXTRACT_COPY.injectBlocked, ' Example Domain ')).toMatchObject({
      reason: 'inject_failed',
      pageText: 'Example Domain',
    });
  });

  it('clips a huge body', () => {
    const res = injectFailed('读取页面失败。请手动粘贴 JD。', 'x'.repeat(PAGE_TEXT_LIMIT + 50));
    expect(res.pageText).toHaveLength(PAGE_TEXT_LIMIT);
  });

  it('attaches visible text when the injected result is missing', async () => {
    const res = await responseAfterInject({
      url: 'https://example.com',
      outcome: undefined,
      scriptInjected: false,
      readPageText: async () => ' Example Domain\nThis domain is for use in illustrative examples. ',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('inject_failed');
      expect(res.pageText).toContain('Example Domain');
      expect(res.message).toMatch(/输入框/);
    }
  });

  it('still fails cleanly when the fallback read throws', async () => {
    const res = await responseAfterInject({
      url: 'https://example.com',
      outcome: undefined,
      scriptInjected: true,
      readPageText: async () => {
        throw new Error('cannot access');
      },
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.pageText).toBeUndefined();
      expect(res.message).toMatch(/粘贴/);
    }
  });

  it('does not re-read the page when extraction already returned text', async () => {
    let reads = 0;
    const res = await responseAfterInject({
      url: 'https://example.com',
      outcome: {
        ok: false,
        reason: 'too_short',
        fields: { title: 'Example' },
        pageText: '请登录',
      },
      scriptInjected: true,
      readPageText: async () => {
        reads += 1;
        return 'should not be used';
      },
    });
    expect(reads).toBe(0);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.pageText).toBe('请登录');
  });
});
