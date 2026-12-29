import { describe, expect, it } from 'vitest';
import { addInboxItem, atsInboxItem } from './inbox.js';
import { ATS_IMPORT_CAP, htmlToText, parseAtsBoardUrl, parseAtsJobs } from './ats.js';

describe('parseAtsBoardUrl', () => {
  it('maps public careers pages onto the documented list endpoints', () => {
    expect(parseAtsBoardUrl('https://boards.greenhouse.io/acme')).toEqual({
      provider: 'greenhouse',
      token: 'acme',
      apiUrl: 'https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true',
    });
    expect(parseAtsBoardUrl('https://job-boards.greenhouse.io/embed/job_board?for=acme-corp')).toMatchObject({
      provider: 'greenhouse',
      token: 'acme-corp',
    });
    expect(parseAtsBoardUrl('https://boards.greenhouse.io/acme/jobs/123')?.token).toBe('acme');
    expect(parseAtsBoardUrl('https://jobs.lever.co/acme/some-job')?.apiUrl).toBe(
      'https://api.lever.co/v0/postings/acme?mode=json',
    );
    expect(parseAtsBoardUrl('jobs.eu.lever.co/acme')?.apiUrl).toBe(
      'https://api.eu.lever.co/v0/postings/acme?mode=json',
    );
    expect(parseAtsBoardUrl('https://jobs.ashbyhq.com/acme/018f')?.apiUrl).toBe(
      'https://api.ashbyhq.com/posting-api/job-board/acme?includeCompensation=true',
    );
    expect(parseAtsBoardUrl('https://api.ashbyhq.com/posting-api/job-board/acme')?.token).toBe('acme');
  });

  it('refuses linkedin, internal paths, and cleartext', () => {
    expect(parseAtsBoardUrl('https://www.linkedin.com/jobs/search')).toBeNull();
    expect(parseAtsBoardUrl('https://boards.greenhouse.io/acme%20corp')).toBeNull();
    expect(parseAtsBoardUrl('http://boards.greenhouse.io/acme')).toBeNull();
    expect(parseAtsBoardUrl('https://example.com/acme')).toBeNull();
    expect(parseAtsBoardUrl('')).toBeNull();
  });
});

describe('parseAtsJobs', () => {
  it('strips greenhouse HTML and drops script contents', () => {
    const board = parseAtsBoardUrl('https://boards.greenhouse.io/acme');
    expect(board).not.toBeNull();
    const parsed = parseAtsJobs(board!, {
      jobs: [
        {
          id: 101,
          title: 'AI 应用开发工程师',
          absolute_url: 'https://boards.greenhouse.io/acme/jobs/101',
          location: { name: 'Remote' },
          content:
            '<h2>Requirements</h2><ul><li>5 years of Python</li></ul><script>alert(1)</script>',
        },
      ],
    });
    expect(parsed.truncated).toBe(false);
    expect(parsed.drafts).toHaveLength(1);
    const job = parsed.drafts[0]!;
    expect(job.id).toBe('greenhouse:acme:101');
    expect(job.company).toBe('acme');
    expect(job.location).toBe('Remote');
    expect(job.sourceUrl).toBe('https://boards.greenhouse.io/acme/jobs/101');
    expect(job.description).toContain('Requirements');
    expect(job.description).toContain('5 years of Python');
    expect(job.description).not.toContain('alert');
    expect(job.description).not.toContain('<');
    expect(job.adapterId).toBe('greenhouse-board');
  });

  it('keeps lever requirement lists as headings', () => {
    const board = parseAtsBoardUrl('https://jobs.lever.co/acme')!;
    const parsed = parseAtsJobs(board, [
      {
        id: 'abc',
        text: 'Backend Engineer',
        hostedUrl: 'https://jobs.lever.co/acme/abc',
        categories: { location: 'Beijing', commitment: 'Full-time' },
        descriptionPlain: 'Build services.',
        lists: [{ text: 'Requirements', content: '<li>Go</li>' }],
        workplaceType: 'remote',
      },
    ]);
    const job = parsed.drafts[0]!;
    expect(job.title).toBe('Backend Engineer');
    expect(job.location).toBe('Beijing');
    expect(job.employmentType).toBe('Full-time');
    expect(job.description).toContain('Requirements');
    expect(job.description).toContain('Go');
    expect(job.description).toContain('Remote');
    expect(job.adapterId).toBe('lever-board');
  });

  it('keeps an ashby compensation string for the salary parser', () => {
    const board = parseAtsBoardUrl('https://jobs.ashbyhq.com/acme')!;
    const parsed = parseAtsJobs(board, {
      jobs: [
        {
          id: 'job_1',
          title: 'Engineer',
          location: 'Shanghai',
          employmentType: 'FullTime',
          descriptionPlain: '任职要求：\n熟悉 Python',
          jobUrl: 'https://jobs.ashbyhq.com/acme/job_1',
          compensation: { scrapeableCompensationSalarySummary: '20-30k/月' },
        },
      ],
    });
    expect(parsed.drafts[0]?.salaryRange).toBe('20-30k/月');
    expect(parsed.drafts[0]?.description).toContain('熟悉 Python');
  });

  it('caps a single import', () => {
    const board = parseAtsBoardUrl('https://boards.greenhouse.io/acme')!;
    const jobs = Array.from({ length: ATS_IMPORT_CAP + 3 }, (_, index) => ({
      id: index + 1,
      title: `Engineer ${index}`,
      content: '<p>Build the product with a long enough description for the posting.</p>',
    }));
    const parsed = parseAtsJobs(board, { jobs });
    expect(parsed.drafts).toHaveLength(ATS_IMPORT_CAP);
    expect(parsed.truncated).toBe(true);
  });

  it('returns nothing for a malformed payload', () => {
    const board = parseAtsBoardUrl('https://jobs.lever.co/acme')!;
    expect(parseAtsJobs(board, { jobs: [] }).drafts).toEqual([]);
  });
});

describe('htmlToText', () => {
  it('turns block tags into line breaks', () => {
    expect(htmlToText('<p>Hello</p><p>there</p>')).toBe('Hello\nthere');
  });
});

describe('ats inbox', () => {
  it('merges a second import of the same posting', () => {
    const board = parseAtsBoardUrl('https://boards.greenhouse.io/acme')!;
    const parsed = parseAtsJobs(board, {
      jobs: [
        {
          id: 7,
          title: 'AI 应用开发工程师',
          content: '<p>任职要求：熟悉 Python，能独立完成检索增强问答。</p>',
        },
      ],
    });
    const now = new Date('2026-10-09T00:00:00.000Z');
    const first = atsInboxItem(parsed.drafts[0]!, now);
    const again = addInboxItem([first], atsInboxItem(parsed.drafts[0]!, now));
    expect(again.merged).toBe(true);
    expect(again.items).toHaveLength(1);
    expect(again.items[0]?.sources).toEqual(['ats_board']);
    expect(first.posting.extractionMethod).toBe('adapter');
  });
});
