import { describe, expect, it } from 'vitest';
import { describeImport, loadAtsBoard } from './import-ats.js';

describe('loadAtsBoard', () => {
  it('asks for the API origin and never fetches the careers page itself', async () => {
    const fetched: string[] = [];
    const asked: string[] = [];
    const result = await loadAtsBoard('https://boards.greenhouse.io/acme', {
      requestPermission: async (url) => {
        asked.push(url);
        return true;
      },
      fetchText: async (url) => {
        fetched.push(url);
        return {
          ok: true,
          status: 200,
          text: JSON.stringify({
            jobs: [{ id: 1, title: 'Engineer', content: '<p>Build things.</p>', location: { name: 'Remote' } }],
          }),
        };
      },
    });
    expect(asked).toEqual(['https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true']);
    expect(fetched).toEqual(asked);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.providerLabel).toBe('Greenhouse');
      expect(result.drafts[0]?.title).toBe('Engineer');
    }
  });

  it('does not fetch when the address is unknown or permission is refused', async () => {
    const fetchText = async () => {
      throw new Error('should not fetch');
    };
    const unknown = await loadAtsBoard('https://www.linkedin.com/jobs', {
      requestPermission: async () => true,
      fetchText,
    });
    expect(unknown.ok).toBe(false);
    const denied = await loadAtsBoard('https://jobs.lever.co/acme', {
      requestPermission: async () => false,
      fetchText,
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.message).toContain('权限');
  });

  it('reports an HTTP error without including the response body', async () => {
    const result = await loadAtsBoard('https://jobs.ashbyhq.com/acme', {
      requestPermission: async () => true,
      fetchText: async () => ({ ok: false, status: 404, text: 'secret body sk-should-not-leak' }),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain('404');
      expect(result.message).not.toContain('sk-should-not-leak');
    }
  });
});

describe('describeImport', () => {
  it('says how many were added, merged, and left behind', () => {
    expect(
      describeImport({ label: 'Greenhouse', added: 12, merged: 3, truncated: true, full: false }),
    ).toBe('从 Greenhouse 加入 12 份，合并了 3 份重复。列表还有更多，这次只取了前 50 份。');
    expect(describeImport({ label: 'Lever', added: 0, merged: 2, truncated: false, full: false })).toContain('没有新增');
    expect(describeImport({ label: 'Ashby', added: 0, merged: 0, truncated: false, full: true })).toContain('收件箱已满');
  });
});
