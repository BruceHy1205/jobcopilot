import { describe, expect, it } from 'vitest';
import { emptyProfile, type CareerProfile } from '../types/profile.js';
import { annotateSemanticHits, cosine, requirementLines, semanticHitCount, SEMANTIC_HIT } from './semantic.js';

describe('cosine', () => {
  it('is 1 for the same direction, 0 for orthogonal or empty vectors', () => {
    expect(cosine([1, 0], [1, 0])).toBe(1);
    expect(cosine([1, 0], [0, 1])).toBe(0);
    expect(cosine([0, 0], [1, 0])).toBe(0);
    expect(cosine([1, 0], [0.9, 0.1])).toBeGreaterThan(SEMANTIC_HIT);
  });
});

describe('requirementLines', () => {
  it('ignores a posting that has no requirement heading', () => {
    expect(requirementLines('我们是一家很好的公司，欢迎投递。职责很多，待遇很好。')).toEqual([]);
  });
});

describe('semanticHitCount', () => {
  it('counts a requirement line only when its vector sits near the profile', () => {
    const background = ['把内部文档切成小段，按相似度找出相关段落再生成回答'];
    const required = ['能把内部文档切块后按相似度检索再生成回答', '负责销售线索跟进和客户拜访'];
    const vectors = new Map<string, number[]>([
      [background[0]!, [1, 0]],
      [required[0]!, [1, 0]],
      [required[1]!, [0, 1]],
    ]);
    expect(semanticHitCount(required, background, vectors)).toBe(1);
    expect(semanticHitCount(required, background, new Map())).toBe(0);
  });
});

describe('annotateSemanticHits', () => {
  it('stamps the profile version onto every item', () => {
    const profile: CareerProfile = {
      ...emptyProfile(),
      version: 4,
      experiences: [
        {
          id: 'e',
          company: 'A',
          role: 'AI 应用开发工程师',
          period: { start: '2020-01', end: '2024-01' },
          originalText: '把内部文档切成小段，按相似度找出相关段落再生成回答',
          bullets: [],
        },
      ],
    };
    const description = '任职要求：\n能把内部文档切块后按相似度检索再生成回答\n熟悉 Kubernetes 与 Terraform';
    const line = requirementLines(description)[0]!;
    const vectors = new Map<string, number[]>([
      [profile.experiences[0]!.originalText, [1, 0]],
      [line, [1, 0]],
    ]);
    const [item] = annotateSemanticHits(
      profile,
      [
        {
          id: 'job-1',
          posting: {
            id: 'job-1',
            title: 'AI 应用开发工程师',
            company: 'acme',
            description,
            requirements: [],
            extractedAt: '2026-10-09T00:00:00.000Z',
            extractionMethod: 'manual',
          },
          sources: ['paste'],
          addedAt: '2026-10-09T00:00:00.000Z',
        },
      ],
      vectors,
    );
    expect(item?.semanticForVersion).toBe(4);
    expect(item?.semanticHits).toBe(1);
  });
});
