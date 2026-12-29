import { describe, expect, it } from 'vitest';
import type { JobFitOutput, InterviewPrepOutput, CramSheetOutput } from '../types/analysis.js';
import { emptyProfile } from '../types/profile.js';
import {
  fillMissingLandmines,
  pruneUngroundedEvidence,
  sanitizeCramSheet,
  stripDurationPromises,
  uncoveredLandmineGaps,
} from './assertions.js';

const fit: JobFitOutput = {
  tier: 'stretch',
  headline: '缺口明显',
  aligned: [],
  gaps: [
    { requirement: 'Kubernetes 生产经验', severity: 'high', closable: false },
    { requirement: 'RAG 检索增强', severity: 'high', closable: false },
    { requirement: '会一点 SQL', severity: 'low', closable: true },
  ],
  unknowns: [],
  terminologyGaps: [],
};

const emptyPrep: InterviewPrepOutput = {
  rounds: [],
  landmines: [],
};

describe('pruneUngroundedEvidence', () => {
  const profile = {
    ...emptyProfile(),
    experiences: [
      {
        id: 'e1',
        company: 'A',
        role: 'B',
        period: { start: '2021', end: '2024' },
        originalText: '负责数据处理任务，维护每日报表',
        bullets: [],
      },
    ],
  };

  it('keeps alignments that quote the resume', () => {
    const { droppedCount, fit: next } = pruneUngroundedEvidence(
      {
        ...fit,
        aligned: [{ requirement: '数据处理', evidence: '负责数据处理任务' }],
      },
      profile,
    );
    expect(droppedCount).toBe(0);
    expect(next.aligned).toHaveLength(1);
  });

  it('drops alignments the resume never said', () => {
    const { droppedCount, fit: next } = pruneUngroundedEvidence(
      {
        ...fit,
        aligned: [{ requirement: '带队', evidence: '带领 8 人团队完成交付' }],
      },
      profile,
    );
    expect(droppedCount).toBe(1);
    expect(next.aligned).toHaveLength(0);
  });
});

describe('uncoveredLandmineGaps / fillMissingLandmines', () => {
  it('treats a high-severity unclosable gap with no landmine as uncovered', () => {
    expect(uncoveredLandmineGaps(emptyPrep, fit)).toEqual([
      'Kubernetes 生产经验',
      'RAG 检索增强',
    ]);
  });

  it('ignores gaps the candidate can still close, and low-severity ones', () => {
    const covered: InterviewPrepOutput = {
      rounds: [],
      landmines: [
        { question: '你没有 Kubernetes 生产经验怎么说', strategy: '先承认' },
        { question: 'RAG 检索增强你怎么答', strategy: '先承认' },
      ],
    };
    expect(uncoveredLandmineGaps(covered, fit)).toEqual([]);
  });

  it('synthesises a landmine for every uncovered gap', () => {
    const { prep, synthesizedCount } = fillMissingLandmines(emptyPrep, fit);
    expect(synthesizedCount).toBe(2);
    expect(prep.landmines).toHaveLength(2);
    expect(prep.landmines[0]?.question).toContain('Kubernetes');
    expect(uncoveredLandmineGaps(prep, fit)).toEqual([]);
  });
});

describe('duration-promise stripping (PRD 5.4)', () => {
  it('removes Chinese hour/day promises', () => {
    expect(stripDurationPromises('预计学习 4 小时就能在面试里讲清楚')).toBe(
      '就能在面试里讲清楚',
    );
    expect(stripDurationPromises('2 天掌握向量检索')).toBe('掌握向量检索');
  });

  it('cleans a whole cram sheet rather than dropping the item', () => {
    const sheet: CramSheetOutput = {
      items: [
        {
          topic: 'RAG',
          whyItMatters: 'JD 要求检索增强，预计学习 4 小时',
          mustKnow: ['Embedding 是把文本变成向量', '花 1 周掌握 rerank'],
          likelyQuestion: '你们检索质量怎么评估？',
          honestFallback: '我没在生产用过，但理解它要解决幻觉。',
        },
      ],
    };
    const cleaned = sanitizeCramSheet(sheet);
    expect(cleaned.items[0]?.whyItMatters).not.toMatch(/小时/);
    expect(cleaned.items[0]?.mustKnow.join(' ')).not.toMatch(/周/);
    expect(cleaned.items[0]?.topic).toBe('RAG');
  });
});
