import { describe, expect, it } from 'vitest';
import type { CareerProfile } from '../types/profile.js';
import { emptyProfile } from '../types/profile.js';
import type { JobPosting } from '../types/job.js';
import type { JobFitOutput } from '../types/analysis.js';
import type { ModelProvider, StructuredRequest } from '../ports/provider.js';
import { diagnoseJobFit } from './diagnose.js';
import { generateRewrites, recordAnswer } from './rewrite.js';
import { validateRewrite } from '../validation/rewrite.js';

const profile: CareerProfile = {
  ...emptyProfile(),
  targetRoles: ['AI 应用开发工程师'],
  experiences: [
    {
      id: 'exp-1',
      company: 'Northwind Data',
      role: '后端工程师',
      period: { start: '2021-03', end: '2024-08' },
      originalText: '负责数据处理任务，维护每日报表',
      bullets: [],
    },
  ],
};

const posting: JobPosting = {
  id: 'job-1',
  title: 'AI 应用开发工程师',
  company: 'Acme',
  description: '要求熟悉 Spark、Kubernetes、RAG 检索增强',
  requirements: [{ text: '熟悉 Spark' }],
  extractedAt: '2026-01-01T00:00:00Z',
  extractionMethod: 'manual',
};

const fit: JobFitOutput = {
  tier: 'stretch',
  headline: '数据处理经验对得上，但缺 LLM 应用工程经验',
  aligned: [],
  gaps: [{ requirement: 'RAG 检索增强', severity: 'high', closable: false }],
  unknowns: [],
  terminologyGaps: [],
};

/** Returns queued payloads in order, so retry behaviour can be scripted. */
function scriptedProvider(payloads: unknown[]): {
  provider: ModelProvider;
  calls: StructuredRequest<unknown>[];
} {
  const calls: StructuredRequest<unknown>[] = [];
  const provider: ModelProvider = {
    async generateStructured<T>(request: StructuredRequest<T>) {
      calls.push(request as unknown as StructuredRequest<unknown>);
      const payload = payloads[Math.min(calls.length - 1, payloads.length - 1)];
      return { data: payload as T, modelId: 'fake-model' };
    },
    streamChat(): AsyncIterable<string> {
      throw new Error('streamChat is not exercised by these tests');
    },
  };
  return { provider, calls };
}

describe('diagnoseJobFit', () => {
  it('attaches meta including the prompt version', async () => {
    const { provider } = scriptedProvider([fit]);
    const { fit: result } = await diagnoseJobFit({ provider }, profile, posting);
    expect(result.meta.promptVersion).toBe('gap-diagnosis.cn@1');
    expect(result.meta.modelId).toBe('fake-model');
    expect(result.meta.jobPostingId).toBe('job-1');
  });

  it('drops alignments whose evidence is not in the resume', async () => {
    const { provider } = scriptedProvider([
      {
        ...fit,
        aligned: [
          { requirement: '数据处理', evidence: '负责数据处理任务' },
          { requirement: '团队管理', evidence: '带领 8 人团队完成交付' },
        ],
      },
    ]);
    const { fit: result, droppedEvidenceCount } = await diagnoseJobFit({ provider }, profile, posting);
    expect(droppedEvidenceCount).toBe(1);
    expect(result.aligned).toHaveLength(1);
    expect(result.aligned[0]?.requirement).toBe('数据处理');
  });
});

describe('generateRewrites', () => {
  it('keeps grounded suggestions and assigns ids', async () => {
    const { provider } = scriptedProvider([
      {
        suggestions: [
          {
            kind: 'rewrite',
            targetRef: 'exp-1',
            original: '负责数据处理任务',
            proposed: '负责数据处理流程的开发与维护',
            rationale: '贴合 JD',
          },
        ],
      },
    ]);
    const result = await generateRewrites({ provider }, profile, posting, fit);
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]?.id).toBeTruthy();
    expect(result.suggestions[0]?.status).toBe('pending');
    expect(result.discardRate).toBe(0);
  });

  it('retries once with feedback, then keeps the corrected batch', async () => {
    const { provider, calls } = scriptedProvider([
      {
        suggestions: [
          {
            kind: 'rewrite',
            targetRef: 'exp-1',
            original: '负责数据处理任务',
            proposed: '设计并维护基于 Spark 的数据处理流程',
            rationale: '贴合 JD',
          },
        ],
      },
      {
        suggestions: [
          {
            kind: 'ask_user',
            targetRef: 'exp-1',
            original: '负责数据处理任务',
            question: '这段用的是什么数据处理框架？',
            rationale: '需要确认后才能改写',
          },
        ],
      },
    ]);

    const result = await generateRewrites({ provider }, profile, posting, fit);
    expect(result.attempts).toBe(2);
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]?.kind).toBe('ask_user');

    // The retry prompt must name the rejected entity, otherwise the model has no
    // way to know what to avoid.
    expect(calls[1]?.user).toContain('Spark');
  });

  it('does not retry invented metrics', async () => {
    const { provider } = scriptedProvider([
      {
        suggestions: [
          {
            kind: 'rewrite',
            targetRef: 'exp-1',
            original: '负责数据处理任务',
            proposed: '负责数据处理任务，效率提升 40%',
            rationale: '量化成果',
          },
        ],
      },
    ]);
    const result = await generateRewrites({ provider }, profile, posting, fit);
    expect(result.attempts).toBe(1);
    expect(result.suggestions).toHaveLength(0);
    expect(result.discarded[0]?.reason).toBe('fabricated_metric');
    expect(result.discardRate).toBe(1);
  });

  it('reports a discard rate for the health metric', async () => {
    const { provider } = scriptedProvider([
      {
        suggestions: [
          {
            kind: 'rewrite',
            targetRef: 'exp-1',
            original: '负责数据处理任务',
            proposed: '负责数据处理流程的开发与维护',
            rationale: 'ok',
          },
          {
            kind: 'rewrite',
            targetRef: 'exp-1',
            original: '负责数据处理任务',
            proposed: '负责数据处理任务，QPS 提升 3 倍',
            rationale: 'bad',
          },
        ],
      },
    ]);
    const result = await generateRewrites({ provider }, profile, posting, fit);
    expect(result.suggestions).toHaveLength(1);
    expect(result.discardRate).toBeCloseTo(0.5);
  });
});

describe('recordAnswer closes the ask_user loop', () => {
  it('turns an answer into a confirmed fact and unblocks the rewrite', () => {
    const askUser = {
      id: 'sug-1',
      status: 'pending' as const,
      kind: 'ask_user' as const,
      targetRef: 'exp-1',
      original: '负责数据处理任务',
      question: '这段用的是什么数据处理框架？',
      rationale: '需要确认',
    };

    const blockedBefore = validateRewrite(
      {
        kind: 'rewrite',
        targetRef: 'exp-1',
        original: '负责数据处理任务',
        proposed: '设计并维护基于 Spark 的数据处理流程',
        rationale: '',
      },
      { profile },
    );
    expect(blockedBefore.outcome).not.toBe('pass');

    const updated = recordAnswer(profile, askUser, 'Spark，日均 2TB');
    expect(updated.version).toBe(profile.version + 1);
    expect(updated.confirmedFacts).toHaveLength(1);

    const allowedAfter = validateRewrite(
      {
        kind: 'rewrite',
        targetRef: 'exp-1',
        original: '负责数据处理任务',
        proposed: '设计并维护基于 Spark 的数据处理流程',
        rationale: '',
      },
      { profile: updated },
    );
    expect(allowedAfter.outcome).toBe('pass');
  });

  it('ignores an empty answer', () => {
    const askUser = {
      id: 'sug-1',
      status: 'pending' as const,
      kind: 'ask_user' as const,
      targetRef: 'exp-1',
      original: '负责数据处理任务',
      question: 'q',
      rationale: '',
    };
    expect(recordAnswer(profile, askUser, '   ')).toBe(profile);
  });
});
