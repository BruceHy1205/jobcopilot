import { describe, expect, it } from 'vitest';
import { CareerProfileSchema } from '../types/profile.js';
import type { RewriteSuggestion } from '../types/analysis.js';
import {
  applyAcceptedRewrites,
  toResumeDate,
  toJsonResume,
} from './json-resume.js';

const profile = CareerProfileSchema.parse({
  version: 1,
  targetRoles: ['AI 应用开发工程师'],
  seniority: 'senior',
  experiences: [
    {
      id: 'e1',
      company: '示例科技',
      role: '数据工程师',
      period: { start: '2021-03', end: 'present' },
      originalText: '负责离线数仓与日报，使用 Spark 和 Airflow 维护每日报表。',
      bullets: [],
    },
    {
      id: 'e2',
      company: '另一家',
      role: '大数据开发',
      period: { start: '2018-01', end: '2021-02' },
      originalText: '搭建用户行为分析系统。',
      bullets: [{ id: 'b1', text: '使用 Spark 完成行为统计', charRange: [0, 10] }],
    },
  ],
  skills: [
    { name: 'Spark', sourceRefs: ['e1', 'e2'] },
    { name: 'Airflow', sourceRefs: ['e1'], selfRated: 'proficient' },
  ],
  education: [
    {
      school: '示例大学',
      degree: '本科',
      field: '计算机',
      period: { start: '2013-09', end: '2017-06' },
    },
  ],
  constraints: {},
  confirmedFacts: [],
  weakSpots: [],
});

describe('toResumeDate', () => {
  it('normalizes year-month and drops present', () => {
    expect(toResumeDate('2021-03')).toBe('2021-03-01');
    expect(toResumeDate('present')).toBeUndefined();
    expect(toResumeDate('至今', true)).toBeUndefined();
    expect(toResumeDate('2020-05-12')).toBe('2020-05-12');
    expect(toResumeDate('2019')).toBe('2019-01-01');
  });
});

describe('applyAcceptedRewrites', () => {
  it('replaces only accepted rewrite suggestions', () => {
    const accepted: RewriteSuggestion[] = [
      {
        id: '1',
        kind: 'rewrite',
        targetRef: 'e1',
        original: '维护每日报表',
        proposed: '维护日报与数据质量校验',
        rationale: '',
        status: 'accepted',
      },
      {
        id: '2',
        kind: 'rewrite',
        targetRef: 'e1',
        original: '不存在的句子',
        proposed: '不该出现',
        rationale: '',
        status: 'accepted',
      },
      {
        id: '3',
        kind: 'rewrite',
        targetRef: 'e1',
        original: '离线数仓',
        proposed: '被拒绝的改法',
        rationale: '',
        status: 'rejected',
      },
    ];
    const out = applyAcceptedRewrites(
      '负责离线数仓与日报，使用 Spark 和 Airflow 维护每日报表。',
      accepted,
    );
    expect(out).toContain('维护日报与数据质量校验');
    expect(out).toContain('离线数仓');
    expect(out).not.toContain('被拒绝的改法');
    expect(out).not.toContain('不该出现');
  });

  it('leaves text alone without suggestions', () => {
    expect(applyAcceptedRewrites('原文', undefined)).toBe('原文');
    expect(applyAcceptedRewrites('原文', [])).toBe('原文');
  });
});

describe('toJsonResume', () => {
  it('maps work, education, skills and sorts work reverse-chronologically', () => {
    const doc = toJsonResume(profile, {
      contact: {
        name: '海洋',
        email: 'hy9078@126.com',
        phone: '17557289078',
        city: '上海',
      },
    });

    expect(doc.$schema).toContain('jsonresume');
    expect(doc.basics.name).toBe('海洋');
    expect(doc.basics.label).toBe('AI 应用开发工程师');
    expect(doc.basics.email).toBe('hy9078@126.com');
    expect(doc.basics.location?.city).toBe('上海');

    // Newest first
    expect(doc.work.map((w) => w.name)).toEqual(['示例科技', '另一家']);
    expect(doc.work[0].endDate).toBeUndefined();
    expect(doc.work[1].endDate).toBe('2021-02-01');
    expect(doc.work[1].highlights?.[0]).toBe('使用 Spark 完成行为统计');

    expect(doc.education[0]).toMatchObject({
      institution: '示例大学',
      studyType: '本科',
      area: '计算机',
    });
    expect(doc.skills.map((s) => s.name)).toEqual(['Spark', 'Airflow']);
    expect(doc.skills[1].level).toBe('proficient');
    expect(doc.meta?.generator).toContain('RoleReady');
  });

  it('feeds accepted rewrites into work summary', () => {
    const doc = toJsonResume(profile, {
      acceptedRewrites: [
        {
          id: 'r',
          kind: 'rewrite',
          targetRef: 'e1',
          original: '维护每日报表',
          proposed: '维护报表并保障质量',
          rationale: '',
          status: 'accepted',
        },
      ],
    });
    const e1 = doc.work.find((w) => w.name === '示例科技');
    expect(e1?.summary).toContain('维护报表并保障质量');
    expect(e1?.highlights?.join(' ')).toContain('维护报表并保障质量');
  });

  it('omits missing contact instead of inventing fields', () => {
    const doc = toJsonResume(profile);
    expect(doc.basics.name).toBeUndefined();
    expect(doc.basics.email).toBeUndefined();
    expect(doc.basics.phone).toBeUndefined();
  });
});
