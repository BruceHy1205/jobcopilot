import { describe, expect, it } from 'vitest';
import { DEMO_POSTING_TEXT } from '../demo/analysis.js';
import { emptyProfile, type CareerProfile } from '../types/profile.js';
import type { JobPosting } from '../types/job.js';
import { NUMERIC_SCORE_RE } from '../validation/assertions.js';
import { addInboxItem, fitCacheKey, manualInboxItem } from './inbox.js';
import { pendingAfterFailure, reviewErrorAction } from './review-policy.js';
import { isSamePosting, normalizeOrgName } from './dedup.js';
import { parseSalary } from './facts/salary.js';
import { parseLocations, parseWorkMode } from './facts/work-mode.js';
import { experienceYears, parseYearsRequired } from './facts/years.js';
import { parseVisa } from './facts/visa.js';
import { splitSections } from './sections.js';
import { screenCandidates } from './screen.js';
import { MAX_INBOX } from '../types/screening.js';

const NOW = new Date('2026-10-09T00:00:00.000Z');

function posting(patch: Partial<JobPosting> & Pick<JobPosting, 'title' | 'description'>): JobPosting {
  return {
    id: patch.id ?? 'job-1',
    company: patch.company ?? 'Acme',
    requirements: [],
    extractedAt: '2026-10-09T00:00:00.000Z',
    extractionMethod: 'manual',
    ...patch,
  };
}

function profile(patch: Partial<CareerProfile> = {}): CareerProfile {
  return {
    ...emptyProfile(),
    version: 1,
    targetRoles: ['AI 应用开发工程师'],
    seniority: 'mid',
    experiences: [
      {
        id: 'exp-1',
        company: '北风数据',
        role: '数据工程师',
        period: { start: '2021-03', end: '2024-08' },
        originalText: '使用 Python、Spark、Airflow 和 FastAPI。',
        bullets: [],
      },
    ],
    skills: [
      { name: 'Python', sourceRefs: ['exp-1'] },
      { name: 'FastAPI', sourceRefs: ['exp-1'] },
      { name: 'Spark', sourceRefs: ['exp-1'] },
      { name: 'Airflow', sourceRefs: ['exp-1'] },
    ],
    ...patch,
    constraints: { ...emptyProfile().constraints, ...patch.constraints },
  };
}

describe('review queue failures', () => {
  it('stops the batch on quota or credentials and retries a timeout once', () => {
    expect(reviewErrorAction('quota_exhausted')).toBe('stop');
    expect(reviewErrorAction('invalid_credentials')).toBe('stop');
    expect(reviewErrorAction('missing_credentials')).toBe('stop');
    expect(reviewErrorAction('timeout')).toBe('retry');
    expect(reviewErrorAction('rate_limited')).toBe('retry');
    expect(reviewErrorAction('schema_mismatch')).toBe('skip');
  });

  it('keeps the failed id when the batch stops, and drops it otherwise', () => {
    expect(pendingAfterFailure(['a', 'b', 'c'], 'b', 'stop')).toEqual(['a', 'b', 'c']);
    expect(pendingAfterFailure(['a', 'b', 'c'], 'b', 'skip')).toEqual(['a', 'c']);
  });
});

describe('splitSections', () => {
  it('sends the demo "更佳" line to preferred and drops a negated requirement', () => {
    const sections = splitSections(`${DEMO_POSTING_TEXT}\n- 无需了解 Kubernetes 以外的编排`);
    expect(sections.structure).toBe('headed');
    expect(sections.responsibilities.map((line) => line.text).join('\n')).toContain('RAG');
    expect(sections.required.map((line) => line.text).some((line) => line.includes('FastAPI'))).toBe(true);
    expect(sections.preferred.map((line) => line.text).join('\n')).toContain('Spark');
    expect(sections.required.map((line) => line.text).join('\n')).not.toContain('无需');
  });

  it('does not invent a requirements section when the posting has no headings', () => {
    const sections = splitSections('我们是一家很好的公司，欢迎加入，一起做有意义的事。'.repeat(5));
    expect(sections.structure).toBe('unheaded');
    expect(sections.required).toHaveLength(0);
  });
});

describe('parseSalary', () => {
  const cases: { text: string; min?: number; max?: number; currency?: string }[] = [
    { text: '25-40K·14薪', min: 350000, max: 560000, currency: 'CNY' },
    { text: '2-3万/月', min: 240000, max: 360000, currency: 'CNY' },
    { text: '年薪50-80万', min: 500000, max: 800000, currency: 'CNY' },
    { text: '$150,000 - $180,000', min: 150000, max: 180000, currency: 'USD' },
    { text: '$150k–$180k', min: 150000, max: 180000, currency: 'USD' },
    { text: '$70/hr', min: 145600, max: 145600, currency: 'USD' },
    { text: '€60.000', min: 60000, max: 60000, currency: 'EUR' },
  ];

  it.each(cases)('parses $text', ({ text, min, max, currency }) => {
    const salary = parseSalary({ description: text });
    expect(salary?.min).toBe(min);
    expect(salary?.max).toBe(max);
    expect(salary?.currency).toBe(currency);
    expect(salary?.period).toBe('year');
  });

  it('leaves negotiable, bare ranges, and vague words unknown', () => {
    expect(parseSalary({ description: '薪资面议，团队 30 人' })).toBeUndefined();
    expect(parseSalary({ salaryRange: '面议', description: '另外每天处理 30 万条' })).toBeUndefined();
    expect(parseSalary({ description: '25-40，经验丰富' })).toBeUndefined();
    expect(parseSalary({ description: 'competitive salary' })).toBeUndefined();
  });
});

describe('work mode, location, years, visa', () => {
  it('reads remote, hybrid, onsite, and refuses contradictions', () => {
    expect(parseWorkMode('支持远程').value).toBe('remote');
    expect(parseWorkMode('混合办公，每周两天到岗').value).toBe('hybrid');
    expect(parseWorkMode('需坐班').value).toBe('onsite');
    expect(parseWorkMode('可远程，也要求坐班').value).toBe('unknown');
    expect(parseWorkMode('不支持远程，需要坐班').value).toBe('onsite');
    expect(parseWorkMode('远程协作，不要求坐班').value).toBe('remote');
  });

  it('reads cities from the location field and ignores a nationwide label', () => {
    expect(parseLocations({ location: 'Beijing', description: '服务上海客户' }).map((c) => c.normalized)).toEqual([
      'beijing',
    ]);
    expect(parseLocations({ location: '全国', description: '工作地点：北京' })).toEqual([]);
    expect(parseLocations({ description: '工作地点：杭州 / 上海' }).map((c) => c.normalized)).toEqual([
      'shanghai',
      'hangzhou',
    ]);
  });

  it('reads year floors and ignores vague seniority', () => {
    const sections = splitSections('任职要求：\n3年以上经验\n加分项：\n5年以上管理');
    expect(parseYearsRequired('经验丰富', sections)?.min).toBe(3);
    expect(parseYearsRequired('经验丰富，沟通能力强', splitSections('经验丰富，沟通能力强'))).toBeUndefined();
    expect(parseYearsRequired('at least 3 years of experience', splitSections('no heading'))?.min).toBe(3);
  });

  it('merges overlapping experience when summing years', () => {
    const years = experienceYears(
      profile({
        experiences: [
          {
            id: 'a',
            company: 'A',
            role: 'r',
            period: { start: '2020-01', end: '2022-01' },
            originalText: 'a',
            bullets: [],
          },
          {
            id: 'b',
            company: 'B',
            role: 'r',
            period: { start: '2021-01', end: '2023-01' },
            originalText: 'b',
            bullets: [],
          },
        ],
      }),
      NOW,
    );
    expect(years).toBe(3);
  });

  it('reads a named city outside the original short list, and leaves an unnamed place unknown', () => {
    expect(parseLocations({ location: '苏州', description: '服务北京客户' }).map((c) => c.normalized)).toEqual([
      'suzhou',
    ]);
    expect(parseLocations({ location: '总部大楼', description: '欢迎加入' })).toEqual([]);
  });

  it('does not treat silence as a visa answer, and flags an explicit refusal', () => {
    expect(parseVisa('熟悉 Python').value).toBe('unknown');
    expect(parseVisa('We are unable to sponsor visas.').value).toBe('no_sponsorship');
    expect(parseVisa('Visa sponsorship available. Must be authorized to work.').value).toBe('unknown');
  });
});

describe('dedup and inbox', () => {
  it('folds company suffixes and keeps different bodies apart', () => {
    expect(normalizeOrgName('示例科技有限公司')).toBe(normalizeOrgName('示例科技'));
    const left = posting({ title: '后端工程师', company: '示例科技有限公司', description: '负责支付清算与对账，使用 Java。' });
    const right = posting({
      title: '后端工程师',
      company: '示例科技',
      description: '负责推荐系统与特征平台，使用 Go。',
    });
    expect(isSamePosting(left, right)).toBe(false);
    expect(isSamePosting(left, { ...left, company: '示例科技 Inc.' })).toBe(true);
  });

  it('merges a duplicate instead of growing past the cap', () => {
    const first = manualInboxItem(
      { title: '后端', company: '甲', description: '任职要求：熟悉 Java 与 MySQL，负责交易链路三年以上。' },
      'paste',
      new Date('2026-01-01T00:00:00Z'),
    );
    const items = Array.from({ length: MAX_INBOX - 1 }, (_, index) => ({
      ...first,
      id: `id-${index}`,
      posting: { ...first.posting, id: `id-${index}`, title: `岗位${index}`, description: `独特正文${index}，足够长以避免误判重复。` },
    }));
    items.push(first);
    const extra = manualInboxItem(
      { title: '新产品', company: '乙', description: '完全不同的一份职位描述，讲的是设计系统与组件库。' },
      'paste',
    );
    expect(addInboxItem(items, extra).rejected).toBe('full');
    const longer = {
      ...first,
      id: 'other',
      sources: ['selection' as const],
      posting: { ...first.posting, id: 'other', description: `${first.posting.description} 补充。` },
    };
    const merged = addInboxItem(items, longer);
    expect(merged.merged).toBe(true);
    expect(merged.items).toHaveLength(MAX_INBOX);
    expect(merged.items.at(-1)?.sources).toContain('selection');
    expect(merged.items.at(-1)?.posting.description).toContain('补充');
  });

  it('changes the diagnosis cache key when the posting text changes', () => {
    const a = fitCacheKey(1, { title: 't', company: 'c', description: 'one' }, 'p1', 'demo');
    const b = fitCacheKey(1, { title: 't', company: 'c', description: 'two' }, 'p1', 'demo');
    const c = fitCacheKey(2, { title: 't', company: 'c', description: 'one' }, 'p1', 'demo');
    expect(a).not.toBe(b);
    expect(a).not.toBe(c);
  });
});

describe('screenCandidates', () => {
  const base = profile({
    constraints: { remoteOnly: true, locations: ['北京'], minSalary: 300000, salaryCurrency: 'CNY' },
  });

  function run(title: string, description: string, company = 'Acme') {
    const item = manualInboxItem({ title, company, description }, 'paste', NOW);
    return screenCandidates(base, [item], { now: NOW, locale: 'zh' })[0]!;
  }

  it('puts the demo posting in maybe: direction matches, coverage is partial, Spark is preferred', () => {
    const result = run('AI 应用开发工程师', DEMO_POSTING_TEXT);
    expect(result.signals.role).toBe('match');
    expect(result.signals.required.covered.map((item) => item.normalized).sort()).toEqual(['fastapi', 'python']);
    expect(result.signals.required.missing.map((item) => item.normalized)).toContain('kubernetes');
    expect(result.signals.preferred.covered.map((item) => item.normalized)).toContain('spark');
    expect(result.bucket).toBe('maybe');
    expect(result.reasons.join('\n')).not.toMatch(NUMERIC_SCORE_RE);
  });

  it('does not treat a non-technical posting as a technology miss', () => {
    const pm = profile({
      targetRoles: ['产品经理'],
      skills: [],
      experiences: [
        {
          id: 'p',
          company: '甲',
          role: '产品经理',
          period: { start: '2020-01', end: '2024-01' },
          originalText: '负责电商详情页改版，写 PRD，跟进用户访谈。',
          bullets: [],
        },
      ],
      constraints: {},
    });
    const description =
      '岗位职责：\n负责交易链路的需求拆解，从用户问题写到上线验收，并跟进数据复盘。\n任职要求：\n3年以上产品经验，能独立写 PRD，做过用户访谈和数据分析，能推动研发排期。\n加分项：\n有 B 端经验更佳。\n我们希望你对业务结果负责，而不是只交文档。';
    const item = manualInboxItem({ title: '产品经理', company: '甲', description }, 'paste', NOW);
    const result = screenCandidates(pm, [item], { now: NOW })[0]!;
    expect(result.signals.required.band).toBe('unknown');
    expect(result.bucket).toBe('prioritize');
  });

  it('conflicts only on an explicit miss and lets unknown facts through', () => {
    const onsite = run(
      'AI 应用开发工程师',
      `岗位职责：\n搭建问答服务。\n任职要求：\n熟悉 Python 与 FastAPI。\n工作地点：上海\n需每周坐班。\n薪资 25-40K·14薪`,
    );
    expect(onsite.hard.filter((check) => check.status === 'conflict').map((check) => check.constraint).sort()).toEqual([
      'location',
      'remote',
    ]);
    expect(onsite.bucket).toBe('conflict');
    expect(onsite.hard.find((check) => check.constraint === 'remote')?.jdEvidence).toContain('坐班');

    const quiet = run(
      'AI 应用开发工程师',
      `岗位职责：\n搭建问答服务，并对线上效果负责，和业务一起迭代。\n任职要求：\n熟悉 Python 与 FastAPI，有检索或问答项目经验。\n薪资面议`,
    );
    expect(quiet.hard.every((check) => check.status !== 'conflict')).toBe(true);
    expect(quiet.bucket).not.toBe('conflict');
  });

  it('drops a posting whose pay ceiling is under the floor, same currency only', () => {
    const low = run(
      'AI 应用开发工程师',
      `岗位职责：\n维护内部工具。\n任职要求：\n熟悉 Python 与 FastAPI。\n支持远程。\n工作地点：北京\n薪资 10-15K`,
    );
    expect(low.hard.find((check) => check.constraint === 'salary')?.status).toBe('conflict');

    const dollars = run(
      'AI Application Engineer',
      `Responsibilities:\nBuild the assistant.\nRequirements:\nPython and FastAPI in production, plus RAG experience on a real project.\nRemote.\n$180,000 - $220,000`,
    );
    expect(dollars.hard.find((check) => check.constraint === 'salary')?.status).toBe('unknown');
    expect(dollars.bucket).not.toBe('conflict');
  });

  it('ranks a wanted title ahead of a different family without emitting a score', () => {
    const wanted = manualInboxItem(
      {
        title: 'AI 应用开发工程师',
        company: '甲',
        description:
          '岗位职责：\n负责问答链路的检索与生成，把接口接到业务系统里，并持续看线上效果和失败案例。\n任职要求：\n熟悉 Python 与 FastAPI，能独立把服务部署上线，对回答质量负责。\n支持远程\n工作地点：北京\n25-40K·14薪\n协作方式是远程。',
      },
      'paste',
      NOW,
    );
    const other = manualInboxItem(
      {
        title: '产品经理',
        company: '乙',
        description:
          '岗位职责：\n负责需求池和版本节奏，把业务问题拆成可交付的需求，并跟进上线后的数据。\n任职要求：\n3年以上产品经验，独立产出 PRD，做过用户访谈，能协调设计与研发。\n支持远程\n工作地点：北京\n25-40K·14薪\n团队在北京，远程协作，不要求坐班。',
      },
      'paste',
      NOW,
    );
    const ranked = screenCandidates(base, [other, wanted], { now: NOW, locale: 'zh' });
    expect(ranked[0]?.posting.title).toBe('AI 应用开发工程师');
    expect(ranked[1]?.bucket).toBe('unlikely');
    for (const candidate of ranked) {
      expect(candidate.reasons.join('\n')).not.toMatch(NUMERIC_SCORE_RE);
      expect(JSON.stringify(candidate.reasons)).not.toMatch(/匹配度|综合评分/);
    }
  });

  it('treats 检索增强问答 as RAG when the resume already says RAG', () => {
    const rag = profile({
      constraints: {},
      experiences: [
        {
          id: 'exp-1',
          company: '北风数据',
          role: '应用工程师',
          period: { start: '2022-01', end: '2025-06' },
          originalText: '用 Python 做过 RAG 问答链路，并接到 FastAPI。',
          bullets: [],
        },
      ],
      skills: [
        { name: 'Python', sourceRefs: ['exp-1'] },
        { name: 'RAG', sourceRefs: ['exp-1'] },
        { name: 'FastAPI', sourceRefs: ['exp-1'] },
      ],
    });
    const description = [
      '岗位职责：',
      '负责问答产品的检索和生成，对线上回答质量负责，并和业务一起迭代失败案例。',
      '任职要求：',
      '熟悉 Python 与 FastAPI，有检索增强问答的项目经验。',
    ].join('\n');
    const item = manualInboxItem({ title: 'AI 应用开发工程师', company: '甲', description }, 'paste', NOW);
    const result = screenCandidates(rag, [item], { now: NOW })[0]!;
    expect(result.signals.required.covered.map((mention) => mention.normalized)).toContain('rag');
    expect(result.signals.required.missing.map((mention) => mention.normalized)).not.toContain('rag');
  });

  it('conflicts when the posting names a different city from the one the user listed', () => {
    const local = profile({ constraints: { locations: ['北京'] } });
    const description = [
      '岗位职责：',
      '负责问答链路的检索与生成，把接口接到业务系统里，并持续看线上效果。',
      '任职要求：',
      '熟悉 Python 与 FastAPI。',
      '工作地点：苏州',
    ].join('\n');
    const item = manualInboxItem(
      { title: 'AI 应用开发工程师', company: '甲', description },
      'paste',
      NOW,
    );
    item.posting = { ...item.posting, location: '苏州' };
    const result = screenCandidates(local, [item], { now: NOW })[0]!;
    expect(result.hard.find((check) => check.constraint === 'location')?.status).toBe('conflict');
    expect(result.hard.find((check) => check.constraint === 'location')?.jdEvidence).toContain('苏州');
  });

  it('does not screen anyone out when the user set no constraints', () => {
    const open = profile();
    const item = manualInboxItem(
      {
        title: '后端工程师',
        company: '丙',
        description: '岗位职责：\n写服务。\n任职要求：\n熟悉 Java 与 MySQL，3年以上。\n需坐班\n工作地点：上海\n10-15K',
      },
      'paste',
      NOW,
    );
    const result = screenCandidates(open, [item], { now: NOW })[0]!;
    expect(result.hard).toHaveLength(0);
    expect(result.bucket).not.toBe('conflict');
  });
});
