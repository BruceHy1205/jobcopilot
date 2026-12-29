import { describe, expect, it } from 'vitest';
import type { CareerProfile } from '../types/profile.js';
import { emptyProfile } from '../types/profile.js';
import type { JobPosting } from '../types/job.js';
import type { ChatTurn, JobFitOutput } from '../types/analysis.js';
import type { ModelProvider, StructuredRequest } from '../ports/provider.js';
import { prepareInterview } from './interview.js';
import { generateCramSheet } from './cram.js';
import { parseResume } from './parse-resume.js';
import {
  MAX_INTERVIEWER_TURNS,
  appendTurn,
  canRequestFeedback,
  mergeWeakSpots,
  shouldEndInterview,
  startMockInterview,
} from './mock.js';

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
  requirements: [],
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

function scriptedProvider(payloads: unknown[]): ModelProvider {
  const calls: StructuredRequest<unknown>[] = [];
  return {
    async generateStructured<T>(request: StructuredRequest<T>) {
      calls.push(request as unknown as StructuredRequest<unknown>);
      const payload = payloads[Math.min(calls.length - 1, payloads.length - 1)];
      return { data: payload as T, modelId: 'fake-model' };
    },
    streamChat(): AsyncIterable<string> {
      throw new Error('streamChat is not exercised by these tests');
    },
  };
}

describe('prepareInterview', () => {
  it('fills in a landmine when the model skipped a high-severity unclosable gap', async () => {
    const provider = scriptedProvider([
      {
        rounds: [
          {
            type: 'technical',
            questions: [
              {
                question: '日报是怎么跑的？',
                why: 'JD 提到数据处理',
                yourAngle: '负责数据处理任务',
                risk: 'safe',
              },
            ],
          },
        ],
        landmines: [],
      },
    ]);
    const { prep, synthesizedCount } = await prepareInterview(
      { provider },
      profile,
      posting,
      fit,
    );
    expect(synthesizedCount).toBe(1);
    expect(prep.landmines[0]?.question).toContain('RAG');
    expect(prep.meta.promptVersion).toBe('interview-prep.cn@1');
  });
});

describe('generateCramSheet', () => {
  it('strips duration promises before returning', async () => {
    const provider = scriptedProvider([
      {
        items: [
          {
            topic: 'RAG',
            whyItMatters: 'JD 要求检索增强，预计学习 4 小时',
            mustKnow: ['Embedding 把文本变成向量'],
            likelyQuestion: '检索质量怎么评估？',
            honestFallback: '我没在生产用过。',
          },
        ],
      },
    ]);
    const sheet = await generateCramSheet({ provider }, profile, posting, fit);
    expect(sheet.items[0]?.whyItMatters).not.toMatch(/小时/);
    expect(sheet.meta.promptVersion).toBe('cram-sheet.cn@1');
  });
});

describe('parseResume', () => {
  it('flags experiences whose originalText was rewritten', async () => {
    const provider = scriptedProvider([
      {
        experiences: [
          {
            company: 'Northwind',
            role: '工程师',
            start: '2021-03',
            end: '2024-08',
            originalText: '设计并维护基于 Spark 的数据处理流程',
          },
        ],
        skills: ['Python'],
        education: [],
        seniority: 'mid',
      },
    ]);
    const { alteredExperiences, profile: parsed } = await parseResume(
      { provider },
      '负责数据处理任务，维护每日报表',
    );
    expect(alteredExperiences).toHaveLength(1);
    expect(parsed.experiences[0]?.originalText).toContain('Spark');
  });

  it('accepts a verbatim originalText and links matching skills', async () => {
    const text = '负责数据处理任务，维护每日报表，使用 Python';
    const provider = scriptedProvider([
      {
        experiences: [
          {
            company: 'Northwind',
            role: '工程师',
            start: '2021-03',
            end: '2024-08',
            originalText: '负责数据处理任务，维护每日报表，使用 Python',
          },
        ],
        skills: ['Python', 'K8s'],
        education: [],
        seniority: 'mid',
      },
    ]);
    const { alteredExperiences, profile: parsed } = await parseResume({ provider }, text);
    expect(alteredExperiences).toEqual([]);
    expect(parsed.skills.find((s) => s.name === 'Python')?.sourceRefs).toEqual([
      parsed.experiences[0]?.id,
    ]);
    expect(parsed.skills.find((s) => s.name === 'K8s')?.sourceRefs).toEqual([
      'resume:skills-section',
    ]);
  });
});

describe('mock interview state machine', () => {
  it('caps interviewer turns so a session cannot run away with the token budget', () => {
    let turns: ChatTurn[] = [];
    for (let i = 0; i < MAX_INTERVIEWER_TURNS; i += 1) {
      turns = appendTurn(turns, 'interviewer', `q${i}`, '2026-01-01T00:00:00Z');
      turns = appendTurn(turns, 'candidate', `a${i}`, '2026-01-01T00:00:00Z');
    }
    expect(shouldEndInterview(turns)).toBe(true);
    expect(canRequestFeedback(turns)).toBe(true);
  });

  it('refuses feedback before the candidate has said anything', () => {
    const session = startMockInterview('technical', 'job-1');
    expect(canRequestFeedback(session.turns)).toBe(false);
  });

  it('writes new weak spots onto the profile without duplicating topics', () => {
    const once = mergeWeakSpots(profile, ['检索质量评估']);
    expect(once.weakSpots).toHaveLength(1);
    expect(once.version).toBe(profile.version + 1);
    const twice = mergeWeakSpots(once, ['检索质量评估', '贡献边界']);
    expect(twice.weakSpots.map((w) => w.topic)).toEqual(['检索质量评估', '贡献边界']);
    expect(twice.version).toBe(once.version + 1);
  });
});
