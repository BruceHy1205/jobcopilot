import { describe, expect, it } from 'vitest';
import { demoCram, demoInterview, demoJobFit, demoRewrites, DEMO_JOB_INPUT, DEMO_PROFILE } from '../demo/analysis.js';
import { formatAnalysisMarkdown } from './brief.js';
import type { JobPosting } from '../types/job.js';

function posting(): JobPosting {
  return {
    id: 'job-1',
    title: DEMO_JOB_INPUT.title,
    company: DEMO_JOB_INPUT.company,
    description: DEMO_JOB_INPUT.description,
    requirements: [],
    extractedAt: '2026-09-13T00:00:00.000Z',
    extractionMethod: 'manual',
  };
}

describe('formatAnalysisMarkdown', () => {
  it('includes the posting, fit headline, and no resume dump', () => {
    const job = posting();
    const fit = demoJobFit(DEMO_PROFILE, job);
    const md = formatAnalysisMarkdown({
      posting: job,
      fit,
      rewrite: demoRewrites(DEMO_PROFILE, job, fit),
      prep: demoInterview(DEMO_PROFILE, job, fit),
      cram: demoCram(DEMO_PROFILE, job, fit),
      outcome: 'applied',
    });
    expect(md).toContain(job.title);
    expect(md).toContain(job.company);
    expect(md).toContain(fit.headline);
    expect(md).toContain('已投递');
    expect(md).not.toMatch(/sk-/i);
    expect(md.toLowerCase()).not.toContain('api key');
  });
});
