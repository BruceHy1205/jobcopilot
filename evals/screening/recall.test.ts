import { describe, expect, it } from 'vitest';
import {
  emptyProfile,
  manualInboxItem,
  NUMERIC_SCORE_RE,
  parseSalary,
  parseWorkMode,
  parseYearsRequired,
  queueForReview,
  screenCandidates,
  splitSections,
  type CareerProfile,
  type ScreeningCandidate,
} from '../../packages/core/src/index.ts';

const NOW = new Date('2026-10-09T00:00:00.000Z');
const PAD =
  '团队会在面试里讲具体业务、协作方式和汇报关系。这里把职责和要求写完整，避免因为正文太短而被标成信息不够。补充说明只为把篇幅写够，不新增技术要求。';

function body(duties: string, required: string, tail = ''): string {
  return `岗位职责：\n${duties}\n${PAD}\n任职要求：\n${required}\n${tail}`.trim();
}

interface Row {
  title: string;
  label: 'want' | 'look' | 'skip';
  description: string;
  location?: string;
  salaryRange?: string;
}

function techProfile(): CareerProfile {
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
        originalText: '使用 Python、Spark、Airflow 和 FastAPI 做日报和内部检索工具。',
        bullets: [],
      },
    ],
    skills: ['Python', 'Spark', 'Airflow', 'FastAPI'].map((name) => ({ name, sourceRefs: ['exp-1'] })),
    constraints: { remoteOnly: true, locations: ['北京'], minSalary: 300_000, salaryCurrency: 'CNY' },
  };
}

function switchProfile(): CareerProfile {
  return {
    ...emptyProfile(),
    version: 1,
    targetRoles: ['AI 应用开发工程师'],
    seniority: 'mid',
    experiences: [
      {
        id: 'exp-j',
        company: '甲',
        role: '后端工程师',
        period: { start: '2019-01', end: '2025-01' },
        originalText: '用 Java 和 Spring Boot 做订单服务。',
        bullets: [],
      },
    ],
    skills: [
      { name: 'Java', sourceRefs: ['exp-j'] },
      { name: 'Spring Boot', sourceRefs: ['exp-j'] },
    ],
    constraints: {},
  };
}

function productProfile(): CareerProfile {
  return {
    ...emptyProfile(),
    version: 1,
    targetRoles: ['产品经理'],
    seniority: 'senior',
    experiences: [
      {
        id: 'exp-p',
        company: '乙',
        role: '产品经理',
        period: { start: '2018-06', end: '2025-06' },
        originalText: '负责电商交易链路，写 PRD，做用户访谈和需求拆解。',
        bullets: [],
      },
    ],
    skills: [],
    constraints: {},
  };
}

function techRows(): Row[] {
  const remote = '支持远程\n工作地点：北京\n25-40K·14薪';
  const wants: Row[] = [
    ['AI 应用开发工程师', '负责问答链路并看线上效果。', '熟悉 Python 与 FastAPI。'],
    ['AI 应用开发工程师', '负责检索和生成两段链路。', '熟悉 Python、FastAPI、RAG 和 Kubernetes。'],
    ['数据开发工程师', '维护离线数仓和日报。', '熟悉 Python、Spark 和 Airflow。'],
    ['LLM 应用工程师', '把模型接到业务系统里。', '熟悉 Python 与 FastAPI。'],
    ['AI 应用开发工程师', '迭代内部问答助手。', '熟悉 Python 与 FastAPI。薪资面议'],
    ['AI Application Engineer', 'Build the assistant and the retrieval path.', 'Python and FastAPI in production.'],
  ].map(([title, duties, required]) => ({
    title: title!,
    label: 'want' as const,
    description: body(duties!, required!, remote),
  }));
  wants[4] = {
    ...wants[4]!,
    description: body('迭代内部问答助手，对回答质量负责。', '熟悉 Python 与 FastAPI。', '支持远程\n工作地点：北京\n薪资面议'),
  };
  wants[5] = {
    ...wants[5]!,
    description: body(
      'Build and operate the assistant used by the support team.',
      'Python and FastAPI in production, with tests.',
      'Remote.\n$180,000 - $220,000',
    ),
    salaryRange: '$180,000 - $220,000',
    location: 'Remote',
  };

  const skips: Row[] = [
    ['产品经理', '负责需求池和版本节奏。', '3年以上产品经验，能写 PRD，做过用户访谈。'],
    ['前端工程师', '负责中后台页面。', '熟悉 React 与 TypeScript，做过复杂表单。'],
    ['测试工程师', '负责接口自动化。', '熟悉测试开发，会写自动化用例和测试计划。'],
    ['UI Designer', '负责组件和视觉规范。', 'A portfolio of product UI work and design systems.'],
    ['运营', '负责活动增长和渠道。', '有用户增长经验，能独立做活动复盘。'],
    ['iOS 开发工程师', '负责客户端功能。', '熟悉 Swift 和 iOS 客户端开发。'],
    ['AI 应用开发工程师', '维护内部工具，需要到场。', '熟悉 Python 与 FastAPI。\n需每周坐班\n工作地点：上海\n25-40K·14薪'],
    ['AI 应用开发工程师', '维护报表页面。', '熟悉 Python 与 FastAPI。\n支持远程\n工作地点：北京\n10-15K'],
  ].map(([title, duties, required], index) => ({
    title: title!,
    label: 'skip' as const,
    description: index >= 6 ? body(duties!, required!) : body(duties!, required!, remote),
  }));

  const looks: Row[] = [
    ['后端工程师', '负责业务服务。', '熟悉 Java 与 MySQL，做过订单系统。'],
    ['算法工程师', '做排序模型。', '熟悉机器学习和 Python，有线上模型经验。'],
    ['SRE', '负责发布和监控。', '熟悉 Kubernetes 和监控告警，能值班。'],
    ['数据开发工程师', '做实时链路。', '熟悉 Flink 和 Kafka，有实时数仓经验。'],
    ['AI 应用开发工程师', '方向对，但 JD 很短。', 'Python'],
    ['全栈工程师', '同时写页面和服务。', '熟悉 React 和 Node.js。'],
  ].map(([title, duties, required], index) => ({
    title: title!,
    label: 'look' as const,
    description: index === 4 ? 'Python FastAPI 远程 北京' : body(duties!, required!, remote),
  }));

  return [...wants, ...skips, ...looks];
}

function switchRows(): Row[] {
  const tail = '工作地点：北京';
  const wants = [
    ['AI 应用开发工程师', '把现有服务接到模型上。', '熟悉 Java 与 Spring Boot。'],
    ['LLM 应用工程师', '做对内的问答接口。', '熟悉 Java，有 Spring 项目经验。'],
    ['后端工程师', '继续做交易服务，并探索模型接入。', '熟悉 Java 与 Spring Boot。'],
    ['AI 应用开发工程师', '英文岗位，栈还是 Java。', 'Java and Spring Boot for the API layer.'],
    ['数据开发工程师', '离 Java 近一些的数据岗位。', '熟悉 Java，了解数据处理。'],
    ['AI 应用开发工程师', '服务端仍是 Java。', '熟悉 Java 与 Spring Boot，能看简单页面。'],
  ].map(([title, duties, required]) => ({
    title: title!,
    label: 'want' as const,
    description: body(duties!, required!, tail),
  }));
  const skips = [
    ['产品经理', '负责路线图。', '3年以上产品经验，独立写 PRD。'],
    ['UI Designer', '负责视觉。', 'A portfolio and experience shipping UI.'],
    ['运营', '负责活动。', '有活动运营和渠道经验。'],
    ['iOS 开发工程师', '负责客户端。', '熟悉 Swift 和 iOS。'],
    ['测试工程师', '负责质量。', '熟悉测试开发，能写自动化。'],
    ['前端工程师', '负责页面。', '熟悉 React 与 TypeScript。'],
    ['算法工程师', '做训练。', '熟悉 PyTorch 和机器学习训练。'],
    ['SRE', '负责集群。', '熟悉 Kubernetes 和值班。'],
  ].map(([title, duties, required]) => ({
    title: title!,
    label: 'skip' as const,
    description: body(duties!, required!, tail),
  }));
  const looks = [
    ['AI 应用开发工程师', '要求是模型栈。', '熟悉 Python、PyTorch 和 RAG。'],
    ['后端工程师', '要求 Go。', '熟悉 Go 和 gRPC。'],
    ['数据开发工程师', '要求实时计算。', '熟悉 Flink 和 Kafka。'],
    ['机器学习工程师', '要求训练经验。', '熟悉 PyTorch 和模型部署。'],
    ['后端工程师', '含糊的 JD。', '经验丰富即可'],
    ['AI 应用开发工程师', '只有公司介绍。', '我们是一家很好的公司，欢迎你。'],
  ].map(([title, duties, required], index) => ({
    title: title!,
    label: 'look' as const,
    description: index >= 4 ? `${duties} ${required} ${PAD}` : body(duties!, required!, tail),
  }));
  return [...wants, ...skips, ...looks];
}

function productRows(): Row[] {
  const tail = '工作地点：上海';
  const wants = [
    ['产品经理', '负责交易链路。', '3年以上产品经验，能写 PRD，做过用户访谈。'],
    ['产品经理', '负责商家后台。', '有 B 端产品经验，能独立做需求拆解和 PRD。'],
    ['产品负责人', '带一条业务线。', '5年以上产品经验，做过从零到一，能写 PRD。'],
    ['Product Manager', 'Own the checkout journey.', '3+ years as a product manager, writing PRDs and running user interviews.'],
    ['产品经理', '负责增长但不偏运营。', '有产品经验，能把增长问题拆成需求和实验。'],
    ['产品经理', '平台型产品。', '熟悉平台产品，能协调研发和设计，产出 PRD。'],
  ].map(([title, duties, required]) => ({
    title: title!,
    label: 'want' as const,
    description: body(duties!, required!, tail),
  }));
  const skips = [
    ['后端工程师', '写服务。', '熟悉 Java 与 MySQL。'],
    ['前端工程师', '写页面。', '熟悉 React 与 TypeScript。'],
    ['算法工程师', '做模型。', '熟悉机器学习和 Python。'],
    ['数据开发工程师', '做数仓。', '熟悉 Spark 和 Hive。'],
    ['iOS 开发工程师', '写客户端。', '熟悉 Swift。'],
    ['SRE', '管集群。', '熟悉 Kubernetes。'],
    ['测试工程师', '做自动化。', '熟悉测试开发。'],
    ['UI Designer', '做视觉。', 'A UI portfolio and design system work.'],
  ].map(([title, duties, required]) => ({
    title: title!,
    label: 'skip' as const,
    description: body(duties!, required!, tail),
  }));
  const looks = [
    ['运营', '做活动和渠道。', '有用户运营经验，能独立复盘活动。'],
    ['产品经理', '信息很少。', '产品'],
    ['后端工程师', '和产品搭档。', '熟悉 Java，需要理解业务。'],
    ['产品设计', '偏设计的产品岗。', '有产品设计经验，能出原型和流程。'],
    ['数据分析师', '看指标。', '熟悉 SQL 和指标体系。'],
    ['项目经理', '推项目。', '有项目管理经验，能协调排期。'],
  ].map(([title, duties, required], index) => ({
    title: title!,
    label: 'look' as const,
    description: index === 1 ? '产品 上海' : body(duties!, required!, tail),
  }));
  return [...wants, ...skips, ...looks];
}

function screen(profile: CareerProfile, rows: Row[]): ScreeningCandidate[] {
  const items = rows.map((row, index) => {
    const item = manualInboxItem(
      { title: row.title, company: `公司${index}`, description: row.description },
      'paste',
      new Date(NOW.getTime() + index * 1000),
    );
    item.id = `row-${index}`;
    item.posting = {
      ...item.posting,
      id: item.id,
      location: row.location,
      salaryRange: row.salaryRange,
    };
    return item;
  });
  return screenCandidates(profile, items, { now: NOW, locale: 'zh' });
}

/**
 * Initial labelled set: 20 postings per profile (6 want / 8 skip / 6 look).
 * Recall@5 is capped at 5/6 while there are 6 wanted jobs. The stricter gate is
 * that no wanted job is hard-killed, and every wanted job sorts before every
 * skipped job that is still in the review order.
 */
const RECALL_AT_5 = 5 / 6;

function expectOrdering(profile: CareerProfile, rows: Row[]): void {
  const screened = screen(profile, rows);
  expect(screened).toHaveLength(20);
  const byId = new Map(screened.map((candidate) => [candidate.id, candidate]));
  const wants = rows.map((row, index) => ({ row, id: `row-${index}` })).filter((item) => item.row.label === 'want');
  const skips = rows.map((row, index) => ({ row, id: `row-${index}` })).filter((item) => item.row.label === 'skip');

  const hardKills = wants.filter((item) => byId.get(item.id)?.bucket === 'conflict');
  expect(hardKills.map((item) => item.row.title)).toEqual([]);

  for (const candidate of screened) {
    expect(candidate.reasons.join('\n')).not.toMatch(NUMERIC_SCORE_RE);
    expect(candidate.reasons.join('\n')).not.toMatch(/匹配度|综合评分/);
  }

  const order = queueForReview(screened, screened.length);
  const indexOf = (id: string) => order.indexOf(id);
  for (const want of wants) {
    expect(indexOf(want.id), want.row.title).toBeGreaterThanOrEqual(0);
  }
  const skipInOrder = skips.filter((item) => indexOf(item.id) >= 0);
  const worstWant = Math.max(...wants.map((item) => indexOf(item.id)));
  const bestSkip = Math.min(...skipInOrder.map((item) => indexOf(item.id)));
  expect(worstWant).toBeLessThan(bestSkip);

  const top = new Set(order.slice(0, 5));
  const recall = wants.filter((item) => top.has(item.id)).length / wants.length;
  expect(recall).toBeGreaterThanOrEqual(RECALL_AT_5);
}

describe('parser mistakes', () => {
  it('returns unknown instead of a wrong salary, mode, or year floor', () => {
    let wrong = 0;
    const salaries: { text: string; min?: number; currency?: string }[] = [
      { text: '25-40K·14薪', min: 350_000, currency: 'CNY' },
      { text: '2-3万/月', min: 240_000, currency: 'CNY' },
      { text: '$150k–$180k', min: 150_000, currency: 'USD' },
      { text: '薪资面议' },
      { text: '25-40' },
    ];
    for (const row of salaries) {
      const parsed = parseSalary({ description: row.text });
      if (row.min === undefined) {
        if (parsed) wrong += 1;
      } else if (parsed?.min !== row.min || parsed.currency !== row.currency) {
        wrong += 1;
      }
    }
    if (parseWorkMode('可远程，也要求坐班').value !== 'unknown') wrong += 1;
    if (parseWorkMode('支持远程').value !== 'remote') wrong += 1;
    const vague = splitSections('经验丰富，沟通能力强');
    if (parseYearsRequired('经验丰富，沟通能力强', vague) !== undefined) wrong += 1;
    expect(wrong).toBe(0);
  });
});

describe('batch screening recall', () => {
  it('keeps wanted technical jobs ahead of skips, with no hard-constraint kills', () => {
    expectOrdering(techProfile(), techRows());
  });

  it('keeps a career-switch profile from being told every AI job is a miss', () => {
    expectOrdering(switchProfile(), switchRows());
  });

  it('does not score a non-technical profile as having zero technology coverage', () => {
    const profile = productProfile();
    const rows = productRows();
    expectOrdering(profile, rows);
    const screened = screen(profile, rows);
    const product = screened.find((candidate) => candidate.posting.title === 'Product Manager');
    expect(product?.signals.required.band).toBe('unknown');
    expect(product?.bucket).not.toBe('unlikely');
  });
});
