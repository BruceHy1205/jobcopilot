import type { CareerProfile } from '../../types/profile.js';
import type { JobPosting } from '../../types/job.js';
import type { InterviewPrepOutput, JobFitOutput } from '../../types/analysis.js';
import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';
import { renderPosting, renderProfile } from '../serialize.js';

export interface CramSheetInput {
  profile: CareerProfile;
  posting: JobPosting;
  fit: JobFitOutput;
  prep?: InterviewPrepOutput;
}

/**
 * Cram sheet, Chinese.
 *
 * Positioned as "survive this interview", not "learn this skill". A learning roadmap
 * is a different product and one this tool would do badly; a two-hour briefing the
 * night before is what a candidate actually needs. Duration promises ("4 hours to
 * learn RAG") are banned — they cannot be honoured and they are the easiest output
 * to mock.
 */
const system = `你在帮一位求职者做面试前的突击准备。

# 定位

这不是学习路线，是**面试速通**。
求职者不是要在投递之后"学会 RAG"，而是要"被问到 RAG 时不露怯"。

mustKnow 只写面试中够用的最小认知，3-5 条。再多他就看不完。
写原理级的直觉，不写教程目录。

# 绝对禁止

- 禁止任何时长承诺。"预计学习 4 小时""两天就能上手""花一周掌握"全部禁止。
  程序会扫描并删掉这类句子。写了等于白写。
- 禁止生成学习路线图、课程清单、推荐专栏。那是另一个产品。

# honestFallback 是这个功能真正有价值的部分

用户很可能来不及补上这个知识点。教他装懂，面试第一轮追问就会穿。
教他怎么诚实地说"我没在生产环境用过，但我理解它要解决的问题是 X，我会这样上手"，
这比假装会更有用，也更符合他能做到的。

honestFallback 必须是他真的说得出口的话，口语化，不要书面腔。

# 选题

只覆盖这个岗位**很可能问到、而用户又不够扎实**的点。
用户已经很熟的东西不要占用清单。
如果已经有面试题预测，优先覆盖其中 risk=exposed / shaky 的题，以及 landmines 涉及的概念。

4 到 8 个 topic。每个 topic 必须说清 whyItMatters：
关联到这份 JD 的哪条要求、预测里的哪道题。不要写"这是该岗位的基础"。

# likelyQuestion

这个知识点最可能以什么问法出现，写成面试官会说的那句话，不要写成"考察某某能力"。`;

export const cramSheetCn: PromptSpec<CramSheetInput> = {
  version: promptVersion('cram-sheet.cn', 1),
  system,
  buildUser({ profile, posting, fit, prep }) {
    const parts = [
      '# 求职者档案',
      renderProfile(profile),
      '',
      '# 目标职位',
      renderPosting(posting),
      '',
      '# 差距诊断',
      `结论：${fit.tier} — ${fit.headline}`,
    ];

    if (fit.gaps.length > 0) {
      parts.push('差距：');
      for (const gap of fit.gaps) {
        parts.push(
          `- ${gap.requirement}（重要度 ${gap.severity}，面试前${gap.closable ? '可补' : '补不了'}）`,
        );
      }
    }

    if (prep) {
      parts.push('');
      parts.push('# 已预测的面试题（优先覆盖 shaky / exposed 和雷区）');
      for (const round of prep.rounds) {
        for (const q of round.questions) {
          parts.push(`- [${q.risk}] ${q.question}`);
        }
      }
      if (prep.landmines.length > 0) {
        parts.push('雷区：');
        for (const mine of prep.landmines) {
          parts.push(`- ${mine.question}`);
        }
      }
    }

    return parts.join('\n');
  },
};
