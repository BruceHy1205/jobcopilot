import type { CareerProfile } from '../types/profile.js';
import { emptyProfile } from '../types/profile.js';
import type { JobPosting } from '../types/job.js';
import type {
  CramSheetOutput,
  InterviewPrepOutput,
  JobFitOutput,
  MockFeedbackOutput,
  RewriteBatchOutput,
} from '../types/analysis.js';
import { entityKey, extractEntities, extractEntitySet, type Entity } from '../entities/index.js';
import { profileTextCorpus } from '../types/profile.js';
import { fillMissingLandmines } from '../validation/assertions.js';

/**
 * Deterministic stand-in for a model.
 *
 * Used when the user has no API key (demo mode) and by evals that must not spend
 * tokens. Output is labelled `demo-stub` in AnalysisMeta so it can never be mistaken
 * for a real diagnosis. Quality is not the point: being able to walk the UI and the
 * validator without a vendor account is.
 */
export const DEMO_MODEL_ID = 'demo-stub';

export const DEMO_PROFILE: CareerProfile = {
  ...emptyProfile(),
  version: 1,
  targetRoles: ['AI 应用开发工程师'],
  seniority: 'mid',
  experiences: [
    {
      id: 'exp-demo-1',
      company: '北风数据',
      role: '数据工程师',
      period: { start: '2021-03', end: '2024-08' },
      originalText:
        '负责离线数仓与日报，使用 Spark 和 Airflow 维护每日报表。' +
        '参与过内部检索工具，用 Python 写过 FastAPI 接口。',
      bullets: [],
    },
  ],
  skills: [
    { name: 'Python', sourceRefs: ['exp-demo-1'] },
    { name: 'Spark', sourceRefs: ['exp-demo-1'] },
    { name: 'Airflow', sourceRefs: ['exp-demo-1'] },
    { name: 'FastAPI', sourceRefs: ['exp-demo-1'] },
  ],
  education: [{ school: '示例大学', degree: '本科', field: '计算机' }],
};

export const DEMO_POSTING_TEXT = `岗位职责：
负责 RAG 问答系统的检索与生成链路，用 FastAPI 提供模型服务，部署到 Kubernetes。

任职要求：
- 熟悉 Python / FastAPI
- 有 RAG / 向量检索项目经验
- 熟悉 Kubernetes 生产环境
- 了解 Spark 数据管道更佳`;

export const DEMO_JOB_INPUT = {
  title: 'AI 应用开发工程师',
  company: '示例科技',
  description: DEMO_POSTING_TEXT,
};

function techOf(text: string): Entity[] {
  return extractEntities(text).filter((e) => e.kind === 'tech');
}

export function demoJobFit(profile: CareerProfile, posting: JobPosting): JobFitOutput {
  const allowed = extractEntitySet(profileTextCorpus(profile));
  const jdTech = techOf(`${posting.title}\n${posting.description}`);
  const aligned = jdTech.filter((e) => allowed.has(entityKey(e)));
  const missing = jdTech.filter((e) => !allowed.has(entityKey(e)));

  const gaps = missing.slice(0, 8).map((e) => ({
    requirement: e.raw,
    severity: (['Kubernetes', 'K8s', 'RAG'].some((k) =>
      e.raw.toLowerCase().includes(k.toLowerCase()),
    )
      ? 'high'
      : 'medium') as 'high' | 'medium',
    closable: e.normalized !== 'kubernetes',
  }));

  let tier: JobFitOutput['tier'] = 'worth_applying';
  if (gaps.filter((g) => g.severity === 'high').length >= 2) tier = 'stretch';
  if (aligned.length === 0 && gaps.length >= 3) tier = 'not_recommended';
  if (gaps.length === 0 && aligned.length >= 2) tier = 'strong';

  const headline =
    tier === 'strong'
      ? '你的现有技术栈和这份 JD 对得上，面试会围绕深度而不是缺口。'
      : `你对得上 ${aligned.length} 项技术，缺口主要在 ${gaps.map((g) => g.requirement).slice(0, 3).join('、') || '岗位描述较含糊的部分'}。`;

  return {
    tier,
    headline,
    aligned: aligned
      .map((e) => {
        const fromExp = profile.experiences.find((exp) =>
          exp.originalText.toLowerCase().includes(e.raw.toLowerCase()),
        );
        const fromSkill = profile.skills.find(
          (s) => s.name.toLowerCase() === e.raw.toLowerCase(),
        );
        const evidence = fromExp
          ? e.raw
          : fromSkill
            ? fromSkill.name
            : null;
        if (!evidence) return null;
        return { requirement: e.raw, evidence };
      })
      .filter((item): item is { requirement: string; evidence: string } => item !== null)
      .slice(0, 6),
    gaps,
    unknowns: [
      'JD 没有说明团队规模，以及这是从零搭还是维护存量系统。',
      '「熟悉 Kubernetes」没有写清是要独立值夜班还是会用即可。',
    ],
    terminologyGaps: aligned
      .filter((e) => e.normalized === 'spark' || e.normalized === 'fastapi')
      .slice(0, 1)
      .map((e) => ({ theirTerm: e.raw, yourTerm: e.raw })),
  };
}

export function demoRewrites(
  profile: CareerProfile,
  _posting: JobPosting,
  fit: JobFitOutput,
): RewriteBatchOutput {
  const exp = profile.experiences[0];
  const suggestions: RewriteBatchOutput['suggestions'] = [];

  if (exp) {
    suggestions.push({
      kind: 'rewrite',
      targetRef: exp.id,
      original: exp.originalText.slice(0, 20),
      proposed: exp.originalText.slice(0, 20),
      rationale: '演示模式只重排你已经写过的原句，不引入新事实。',
    });
  }

  for (const gap of fit.gaps.slice(0, 3)) {
    suggestions.push({
      kind: 'ask_user',
      targetRef: exp?.id ?? 'exp-demo-1',
      original: exp?.originalText.slice(0, 12) ?? '经历',
      question: `JD 提到「${gap.requirement}」。你有没有做过哪怕接近的事？没有就直接说没有。`,
      rationale: '缺事实时提问，而不是写进简历。',
    });
  }

  return { suggestions };
}

export function demoInterview(
  profile: CareerProfile,
  posting: JobPosting,
  fit: JobFitOutput,
): InterviewPrepOutput {
  const exp = profile.experiences[0];
  const prep: InterviewPrepOutput = {
    rounds: [
      {
        type: 'technical',
        questions: [
          {
            question: `结合 ${posting.title} 的职责，你在「${exp?.company ?? '上一段经历'}」里做过的哪件事最接近？`,
            why: 'JD 要求能讲清楚自己真实做过的链路，而不是背概念。',
            yourAngle: exp?.originalText.slice(0, 80) ?? '简历里没有直接对应的原话',
            risk: fit.gaps.length > 0 ? 'shaky' : 'safe',
          },
          {
            question: '如果检索质量变差，你怎么判断是召回问题还是生成问题？',
            why: '这份岗位写了 RAG / 检索，面试官会追问质量而不是「用过某某框架」。',
            yourAngle: '简历里没有直接对应的原话',
            risk: 'exposed',
          },
        ],
      },
    ],
    landmines: [],
  };
  return fillMissingLandmines(prep, fit).prep;
}

export function demoCram(_profile: CareerProfile, _posting: JobPosting, fit: JobFitOutput): CramSheetOutput {
  const topics = fit.gaps.length > 0 ? fit.gaps.map((g) => g.requirement) : ['系统设计表达'];
  return {
    items: topics.slice(0, 4).map((topic) => ({
      topic,
      whyItMatters: `这份 JD 把它列为要求，面试里大概率会问到。`,
      mustKnow: [
        '它要解决什么问题，不解决什么问题',
        '常见失败模式（一句就够）',
        '你能迁移的最接近经历',
      ],
      likelyQuestion: `你在生产里怎么用过 ${topic}？`,
      honestFallback: `我没有在生产环境用过${topic}。我理解它要解决的问题是 X，如果要上手我会先从最小可运行的例子做起，再补监控和失败处理。`,
    })),
  };
}

export function demoFeedback(): MockFeedbackOutput {
  return {
    perQuestion: [
      {
        question: '最接近的项目经历',
        whatWorked: '你提到了真实做过的系统，没有编造新项目。',
        whatMissed: '没有先讲要解决的问题，直接进了实现细节。',
        betterAngle: '先用一句话说业务目标，再讲你做了哪一层、为什么这么选。',
      },
    ],
    patterns: ['你习惯先讲技术细节，面试官还不知道上下文。'],
    weakSpots: ['先讲问题再讲方案', '承认缺口时的迁移路径'],
  };
}

export function demoParseResume(resumeText: string): {
  experiences: Array<{ company: string; role: string; start: string; end: string; originalText: string }>;
  skills: string[];
  education: Array<{ school: string; degree: string; field?: string }>;
  seniority: 'junior' | 'mid' | 'senior' | 'staff+';
} {
  const chunks = resumeText
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20)
    .slice(0, 6);
  return {
    experiences: (chunks.length > 0 ? chunks : [resumeText.trim()]).map((originalText, i) => ({
      company: `经历 ${i + 1}`,
      role: '待确认',
      start: '',
      end: '',
      originalText,
    })),
    skills: extractEntities(resumeText)
      .filter((e) => e.kind === 'tech')
      .map((e) => e.raw)
      .slice(0, 12),
    education: [],
    seniority: 'mid',
  };
}

export const DEMO_INTERVIEWER_LINES = [
  '我是这个岗位的面试官。先请你用两分钟介绍一下，你做过的和这份工作最接近的一件事。',
  '你刚才说的「负责」，是你自己设计的，还是在别人的方案上实现？',
  '如果上线之后效果不好，你怎么知道问题出在哪一层？',
  '你没有直接的生产经验，那最接近的一次是什么？当时你卡在哪？',
  '今天就到这里。',
];
