import { beforeEach, describe, expect, it } from 'vitest';
import { EXTRACT_COPY, EXTRACT_MESSAGE } from './protocol.js';
import { resetExtractGestureForTests, runPageExtract, type RunExtractDeps } from './run-extract.js';

beforeEach(() => {
  resetExtractGestureForTests();
});

const readyTab = { id: 7, url: 'https://example.com/' };

function harness(overrides: RunExtractDeps = {}) {
  const requests: chrome.permissions.Permissions[] = [];
  let sends = 0;
  let reads = 0;
  const deps: RunExtractDeps = {
    requestPermissions: async (permissions) => {
      requests.push(permissions);
      if (permissions.origins) return true;
      return true;
    },
    queryTabs: async () => [readyTab],
    sendExtract: async (message) => {
      sends += 1;
      expect(message).toEqual({ type: EXTRACT_MESSAGE });
      return {
        ok: true,
        url: readyTab.url,
        title: 'Example',
        company: 'Example',
        description: 'Example Domain is for use in illustrative examples. '.repeat(6),
        method: 'fallback',
      };
    },
    readPageText: async () => {
      reads += 1;
      return 'Example Domain leftover';
    },
    permissionMs: 200,
    messageMs: 200,
    ...overrides,
  };
  return { deps, requests, get sends() { return sends; }, get reads() { return reads; } };
}

describe('runPageExtract', () => {
  it('requests the tabs permission before the first await', async () => {
    let called = false;
    const pending = runPageExtract({
      requestPermissions: () => {
        called = true;
        return Promise.resolve(false);
      },
      queryTabs: async () => {
        throw new Error('should not query');
      },
      sendExtract: async () => {
        throw new Error('should not send');
      },
      readPageText: async () => {
        throw new Error('should not read');
      },
    });
    expect(called).toBe(true);
    const res = await pending;
    expect(res).toMatchObject({ ok: false, reason: 'permission_denied' });
  });

  it('does not message the worker when the tabs permission is denied', async () => {
    const { deps } = harness({
      requestPermissions: async () => false,
      queryTabs: async () => {
        throw new Error('should not query');
      },
      sendExtract: async () => {
        throw new Error('should not send');
      },
      readPageText: async () => {
        throw new Error('should not read');
      },
    });
    const res = await runPageExtract(deps);
    expect(res).toMatchObject({ ok: false, reason: 'permission_denied', message: EXTRACT_COPY.tabsDenied });
  });

  it('does not request a host permission or message the worker for LinkedIn', async () => {
    const { deps, requests } = harness({
      queryTabs: async () => [{ id: 4, url: 'https://www.linkedin.com/jobs/view/1' }],
      sendExtract: async () => {
        throw new Error('should not send');
      },
      readPageText: async () => {
        throw new Error('should not read LinkedIn');
      },
    });
    const res = await runPageExtract(deps);
    expect(res).toMatchObject({ ok: false, reason: 'blocked_host' });
    expect(requests).toEqual([{ permissions: ['tabs'] }]);
  });

  it('does not message the worker when the host permission is denied', async () => {
    const { deps, requests } = harness({
      requestPermissions: async (permissions) => {
        requests.push(permissions);
        return !permissions.origins;
      },
      sendExtract: async () => {
        throw new Error('should not send');
      },
      readPageText: async () => {
        throw new Error('should not read');
      },
    });
    const res = await runPageExtract(deps);
    expect(res).toMatchObject({ ok: false, reason: 'permission_denied', message: EXTRACT_COPY.hostDenied });
    expect(requests).toEqual([{ permissions: ['tabs'] }, { origins: ['https://example.com/*'] }]);
  });

  it('returns a failure instead of hanging when the permission prompt never settles', async () => {
    const res = await runPageExtract({
      permissionMs: 20,
      requestPermissions: () => new Promise(() => undefined),
      queryTabs: async () => {
        throw new Error('should not query');
      },
      sendExtract: async () => {
        throw new Error('should not send');
      },
    });
    expect(res).toMatchObject({ ok: false, reason: 'permission_denied' });
  });

  it('fills leftover text when the worker rejects the message', async () => {
    const box = harness({
      sendExtract: async () => {
        throw new Error('The message port closed before a response was received.');
      },
    });
    const res = await runPageExtract(box.deps);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('inject_failed');
      expect(res.message).toBe(EXTRACT_COPY.workerUnreachableKept);
      expect(res.pageText).toBe('Example Domain leftover');
    }
    expect(box.reads).toBe(1);
  });

  it('fills leftover text when the worker never answers', async () => {
    const res = await runPageExtract({
      ...harness().deps,
      messageMs: 20,
      sendExtract: () => new Promise(() => undefined),
      readPageText: async () => 'still on the page',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toMatch(/无法联系后台脚本/);
      expect(res.pageText).toBe('still on the page');
    }
  });

  it('keeps a worker failure that already includes page text', async () => {
    let reads = 0;
    const res = await runPageExtract({
      ...harness().deps,
      sendExtract: async () => ({
        ok: false,
        reason: 'inject_failed',
        message: EXTRACT_COPY.injectBlockedKept,
        pageText: 'from the worker',
      }),
      readPageText: async () => {
        reads += 1;
        return 'from the panel';
      },
    });
    expect(reads).toBe(0);
    expect(res).toMatchObject({ ok: false, pageText: 'from the worker' });
  });

  it('requests the known host in the same click as the tabs permission', async () => {
    const seen: chrome.permissions.Permissions[] = [];
    const pending = runPageExtract({
      activeTab: { id: readyTab.id, url: 'https://example.com/jobs/1' },
      permissionMs: 200,
      messageMs: 200,
      requestPermissions: async (permissions) => {
        seen.push(permissions);
        return true;
      },
      queryTabs: async () => [{ id: readyTab.id, url: 'https://example.com/jobs/1' }],
      sendExtract: async () => ({
        ok: true,
        url: 'https://example.com/jobs/1',
        title: 'Example',
        company: 'Example',
        description: 'Example Domain is for use in illustrative examples. '.repeat(6),
        method: 'fallback',
      }),
      readPageText: async () => {
        throw new Error('should not scrape a successful extract');
      },
    });
    expect(seen).toEqual([{ permissions: ['tabs'], origins: ['https://example.com/*'] }]);
    const res = await pending;
    expect(res.ok).toBe(true);
    expect(seen).toHaveLength(1);
  });

  it('does not ask for a LinkedIn origin even if that tab is already known', async () => {
    const seen: chrome.permissions.Permissions[] = [];
    const res = await runPageExtract({
      activeTab: { id: 4, url: 'https://www.linkedin.com/jobs/view/1' },
      permissionMs: 200,
      messageMs: 200,
      requestPermissions: async (permissions) => {
        seen.push(permissions);
        return true;
      },
      queryTabs: async () => [{ id: 4, url: 'https://www.linkedin.com/jobs/view/1' }],
      sendExtract: async () => {
        throw new Error('should not send');
      },
      readPageText: async () => {
        throw new Error('should not read LinkedIn');
      },
    });
    expect(res).toMatchObject({ ok: false, reason: 'blocked_host' });
    expect(seen).toEqual([{ permissions: ['tabs'] }]);
  });

  it('puts the host prompt on the next click when this one lost the gesture', async () => {
    let calls = 0;
    const first = await runPageExtract({
      permissionMs: 20,
      messageMs: 20,
      requestPermissions: () => {
        calls += 1;
        if (calls === 1) return Promise.resolve(true);
        return new Promise(() => undefined);
      },
      queryTabs: async () => [readyTab],
      sendExtract: async () => {
        throw new Error('should not send before the host is granted');
      },
      readPageText: async () => {
        throw new Error('should not read');
      },
    });
    expect(first).toMatchObject({ ok: false, reason: 'permission_denied', message: EXTRACT_COPY.hostAgain });

    let spec: chrome.permissions.Permissions | undefined;
    const second = runPageExtract({
      permissionMs: 200,
      messageMs: 200,
      requestPermissions: (permissions) => {
        spec = permissions;
        return Promise.resolve(true);
      },
      queryTabs: async () => [readyTab],
      sendExtract: async () => ({
        ok: false,
        reason: 'inject_failed',
        message: EXTRACT_COPY.injectBlocked,
        pageText: 'Example Domain',
      }),
      readPageText: async () => {
        throw new Error('worker already returned text');
      },
    });
    expect(spec).toEqual({ permissions: ['tabs'], origins: ['https://example.com/*'] });
    const res = await second;
    expect(res).toMatchObject({ ok: false, pageText: 'Example Domain' });
  });

  it('attaches a panel-side read when the worker injection failed with no text', async () => {
    const res = await runPageExtract({
      ...harness().deps,
      sendExtract: async () => ({
        ok: false,
        reason: 'inject_failed',
        message: EXTRACT_COPY.injectBlocked,
      }),
      readPageText: async () => 'Example Domain',
    });
    expect(res).toMatchObject({
      ok: false,
      reason: 'inject_failed',
      message: EXTRACT_COPY.injectBlockedKept,
      pageText: 'Example Domain',
    });
  });
});
