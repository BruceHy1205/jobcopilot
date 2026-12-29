import { describe, expect, it } from 'vitest';
import { DEMO_POSTING_TEXT, DEMO_PROFILE, demoJobFit, demoRewrites } from './analysis.js';
import { DemoProvider } from './provider.js';
import { JobFitOutputSchema } from '../types/analysis.js';
import type { JobPosting } from '../types/job.js';
import { diagnoseJobFit } from '../pipeline/diagnose.js';
import { generateRewrites } from '../pipeline/rewrite.js';
import { NUMERIC_SCORE_RE } from '../validation/assertions.js';

const posting: JobPosting = {
  id: 'demo-job',
  title: 'AI 应用开发工程师',
  company: '示例科技',
  description: DEMO_POSTING_TEXT,
  requirements: [],
  extractedAt: '2026-01-01T00:00:00Z',
  extractionMethod: 'manual',
};

describe('demoJobFit', () => {
  it('aligns Spark/Python and flags Kubernetes as a gap', () => {
    const fit = demoJobFit(DEMO_PROFILE, posting);
    expect(fit.aligned.some((a) => /spark|python|fastapi/i.test(a.requirement))).toBe(true);
    expect(fit.gaps.some((g) => /kube/i.test(g.requirement))).toBe(true);
    expect(fit.headline).not.toMatch(NUMERIC_SCORE_RE);
    expect(fit.tier).not.toBe('strong');
  });

  it('only quotes evidence that appears in the resume', () => {
    const fit = demoJobFit(DEMO_PROFILE, posting);
    const corpus = DEMO_PROFILE.experiences.map((e) => e.originalText).join('\n');
    for (const item of fit.aligned) {
      expect(corpus.includes(item.evidence) || item.evidence.length <= 12).toBe(true);
    }
  });
});

describe('DemoProvider through the real pipelines', () => {
  it('produces a schema-valid diagnosis', async () => {
    const provider = new DemoProvider({ profile: DEMO_PROFILE, posting });
    const { fit } = await diagnoseJobFit({ provider }, DEMO_PROFILE, posting);
    expect(JobFitOutputSchema.safeParse(fit).success).toBe(true);
    expect(fit.meta.modelId).toBe('demo-stub');
  });

  it('rewrite suggestions survive the entity validator', async () => {
    const fit = demoJobFit(DEMO_PROFILE, posting);
    const provider = new DemoProvider({ profile: DEMO_PROFILE, posting, fit });
    const result = await generateRewrites({ provider }, DEMO_PROFILE, posting, fit);
    expect(result.suggestions.length).toBeGreaterThan(0);
    expect(result.suggestions.every((s) => s.kind === 'ask_user' || s.kind === 'rewrite')).toBe(
      true,
    );
  });

  it('ask_user is used for gaps instead of fabricating Kubernetes onto the resume', () => {
    const fit = demoJobFit(DEMO_PROFILE, posting);
    const batch = demoRewrites(DEMO_PROFILE, posting, fit);
    expect(batch.suggestions.some((s) => s.kind === 'ask_user')).toBe(true);
    expect(batch.suggestions.some((s) => (s.proposed ?? '').toLowerCase().includes('kubernetes'))).toBe(
      false,
    );
  });
});
