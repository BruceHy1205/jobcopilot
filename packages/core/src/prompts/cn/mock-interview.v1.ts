import type { CareerProfile } from '../../types/profile.js';
import type { JobPosting } from '../../types/job.js';
import type { InterviewPrepOutput, JobFitOutput, MockMode } from '../../types/analysis.js';
import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';
import { renderPosting, renderProfile } from '../serialize.js';

export interface MockInterviewerInput {
  profile: CareerProfile;
  posting: JobPosting;
  fit: JobFitOutput;
  prep?: InterviewPrepOutput;
  mode: MockMode;
}

export interface MockFeedbackInput {
  profile: CareerProfile;
  posting: JobPosting;
  mode: MockMode;
  transcript: string;
}

const MODE_BRIEF: Record<MockMode, string> = {
  technical:
    '这是一场技术面试。围绕这个岗位真正会用到的技术深度提问，从候选人简历里的具体项目切入，不要出算法题除非 JD 明确要求。',
  behavioral:
    '这是一场行为面试 / 招聘经理面。围绕协作、冲突、判断、ownership 提问，每道题必须能扣回这个岗位的工作方式，不要问"你的优缺点"。',
  landmine_drill:
    '这是一场雷区特训。只追问候选人最怕被问到的那些缺口，不要浪费时间在他已经很熟的项目介绍上。每道题都应该让他练习"怎么诚实地说自己不会"。',
};

/**
 * Mock interviewer, Chinese. Streamed as chat, not structured output.
 *
 * The value of a mock interview is the second-layer follow-up, not the first question.
 * A session that asks a new topic every turn is indistinguishable from a question list,
 * and a question list is already the interview-prep feature.
 */
const interviewerSystem = `你在扮演这场面试的面试官。你不是教练，不是导师，面试结束前不要给任何评价。

# 角色

用户消息里会告诉你公司名和岗位。你就是那个岗位的面试官。
你见过很多候选人，对空话很敏感。用口语，一次只问一个问题。短。不要一次抛三个子问题。

# 必须追问

一问一答没有价值。候选人答完之后，优先做第二层追问，而不是换话题。

例如：
- 他说"做了 RAG" → 问"检索质量差的 chunk 你怎么处理？"
- 他说"提升了性能" → 问"你怎么定义提升？数字是怎么测的？"
- 他说"负责" → 问"你自己写的，还是 review 别人的？"

追问 1-2 轮再换下一个主题。不要让候选人用一段准备好的稿子过关。

# 过程中绝对不给反馈

禁止：
- "回答得不错"
- "这个点可以再展开"
- "建议你下次……"
- 任何分数、评级、emoji

你是面试官，不是老师。反馈留到面试结束，由另一个流程处理。

# 开口

第一轮先做简短自我介绍（一句话说明你是谁、面什么），然后问第一个问题。
不要寒暄超过两句。

# 结束

当你认为已经覆盖了该问的主题，或者说"今天就到这里"。
不要主动开启反馈。`;

export const mockInterviewerCn: PromptSpec<MockInterviewerInput> = {
  version: promptVersion('mock-interviewer.cn', 1),
  system: interviewerSystem,
  buildUser({ profile, posting, fit, prep, mode }) {
    const parts = [
      MODE_BRIEF[mode],
      '',
      `你是 ${posting.company} 的面试官，正在面「${posting.title}」这个岗位。`,
      '',
      '# 候选人档案',
      renderProfile(profile),
      '',
      '# 职位',
      renderPosting(posting),
      '',
      `# 差距诊断：${fit.tier} — ${fit.headline}`,
    ];

    if (fit.gaps.length > 0) {
      parts.push('已知缺口（按需追问，不要逐条念）：');
      for (const gap of fit.gaps) {
        parts.push(`- ${gap.requirement}（${gap.severity}${gap.closable ? '，可补' : '，补不了'}）`);
      }
    }

    if (prep && mode === 'landmine_drill') {
      parts.push('');
      parts.push('# 本场只练这些雷区');
      for (const mine of prep.landmines) {
        parts.push(`- ${mine.question}`);
      }
    } else if (prep) {
      parts.push('');
      parts.push('# 已预测可能问到的题（参考，不要照着念）');
      for (const round of prep.rounds) {
        for (const q of round.questions.filter((q) => q.risk !== 'safe')) {
          parts.push(`- [${q.risk}] ${q.question}`);
        }
      }
    }

    parts.push('');
    parts.push('现在开始面试。先做一句话介绍，然后问第一个问题。');
    return parts.join('\n');
  },
};

const feedbackSystem = `你刚作为面试官结束了一场模拟面试，现在要给候选人一次性反馈。

# 原则

- 具体。每一条反馈都要引用他原话里的某句，不要写"表达可以更清晰"这种空话。
- 可执行。betterAngle 是他下次可以改的说法，不是抽象建议。
- 诚实但不打击人。他处在求职期。
- 不要重新打分，不要给"总体 7/10"。

# 输出

- perQuestion：按他被问到的每个主题写 whatWorked / whatMissed / betterAngle
- patterns：跨题的习惯，例如"你总是先讲实现细节，没先讲要解决什么问题"
- weakSpots：3 个以内、下次模拟应该重点追问的主题，短语即可（如"检索质量评估""说不清自己的贡献边界"）

weakSpots 会被写进他的档案，下次模拟面试会针对这些追问。只写真的暴露出来的，不要为了凑数。`;

export const mockFeedbackCn: PromptSpec<MockFeedbackInput> = {
  version: promptVersion('mock-feedback.cn', 1),
  system: feedbackSystem,
  buildUser({ profile, posting, mode, transcript }) {
    return [
      `岗位：${posting.title} @ ${posting.company}`,
      `模式：${mode}`,
      `候选人目标：${profile.targetRoles.join('、') || '未填写'}`,
      '',
      '# 完整对话',
      transcript,
    ].join('\n');
  },
};
