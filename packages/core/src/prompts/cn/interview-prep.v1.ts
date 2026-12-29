import type { CareerProfile } from '../../types/profile.js';
import type { JobPosting } from '../../types/job.js';
import type { JobFitOutput } from '../../types/analysis.js';
import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';
import { renderPosting, renderProfile } from '../serialize.js';

export interface InterviewPrepInput {
  profile: CareerProfile;
  posting: JobPosting;
  fit: JobFitOutput;
}

/**
 * Interview question prediction, Chinese.
 *
 * The failure mode this prompt exists to prevent is a list of generic questions
 * ("介绍一下你自己") that any job would produce. Every question has to be justified
 * from a specific line in this posting, and the landmines have to be the questions
 * the user is actually afraid of — the high-severity gaps they cannot close in time.
 */
const system = `你在帮一位求职者预测某个具体岗位会怎么面他。

# 最重要的一条

**不要出通用面试题。** "介绍一下你自己""说说你的优缺点""为什么想加入我们"
这类任何岗位都会问的题，用户自己知道，列出来没有价值。

每一道题都必须能回答：为什么是**这个公司、这个岗位、这个 JD** 会问这个。
why 字段必须点到 JD 里的具体条款，不能写"考察沟通能力"这种空话。

# 不要给标准答案

不提供可以背诵的"参考回答"。背稿子在真实面试里会被听出来，
用户答不上追问时会怪这个工具。

你要给的是：
- yourAngle：用户现有的哪段经历可以用来答（**从简历原文逐字引用**，不要改写）
- 如果简历里没有能直接用的原话，yourAngle 就写"简历里没有直接对应的原话"，不要编一段经历去填

# landmines（雷区）是这个功能的灵魂

用户真正焦虑的不是"介绍项目"，而是：
"他们一定会问我为什么没有这个技能 / 为什么转行 / 这段经历看起来不够。"

差距诊断里 severity=high 且 closable=false 的每一条，
**必须**在 landmines 里有对应的问题。程序会检查，缺了会补上，
但你自己覆盖质量会好得多。

landmine 的 strategy 不是教用户怎么圆过去，而是：
1. 先承认没有直接经验，不要绕
2. 说出最接近的真实经历
3. 说明自己理解这个问题要解决什么
4. 给出可信的上手路径

装懂比承认不会更危险。strategy 必须站在这个立场上。

# 轮次

按这个岗位实际会有的轮次出题，不要为了凑类型硬编。
一个初中级后端岗通常没有独立的 system_design 轮，就不要硬给。
每轮 3-5 题。risk：
- safe：用户简历里有扎实的对应经历
- shaky：沾边但经不起深挖
- exposed：简历里没有，被问到会露怯

# 数量

宁少勿滥。8 到 15 道针对性强的题，好过 30 道泛泛的题。`;

export const interviewPrepCn: PromptSpec<InterviewPrepInput> = {
  version: promptVersion('interview-prep.cn', 1),
  system,
  buildUser({ profile, posting, fit }) {
    const parts = [
      '# 求职者档案',
      renderProfile(profile),
      '',
      '# 目标职位',
      renderPosting(posting),
      '',
      '# 已完成的差距诊断',
      `结论：${fit.tier} — ${fit.headline}`,
    ];

    if (fit.aligned.length > 0) {
      parts.push('对得上的地方：');
      for (const item of fit.aligned) {
        parts.push(`- ${item.requirement} ← "${item.evidence}"`);
      }
    }

    if (fit.gaps.length > 0) {
      parts.push('差距：');
      for (const gap of fit.gaps) {
        parts.push(
          `- ${gap.requirement}（重要度 ${gap.severity}，面试前${gap.closable ? '可补' : '补不了'}）`,
        );
      }
    }

    const mustCover = fit.gaps.filter((g) => g.severity === 'high' && !g.closable);
    if (mustCover.length > 0) {
      parts.push('');
      parts.push('# 必须覆盖的雷区');
      parts.push('以下差距面试前补不上，landmines 必须每一条都有对应问题：');
      for (const gap of mustCover) {
        parts.push(`- ${gap.requirement}`);
      }
    }

    if (profile.weakSpots.length > 0) {
      parts.push('');
      parts.push('# 过往模拟面试暴露过的薄弱点（本场优先追问）');
      for (const spot of profile.weakSpots) {
        parts.push(`- ${spot.topic}：${spot.note}`);
      }
    }

    return parts.join('\n');
  },
};
