import type { CareerProfile } from '../../types/profile.js';
import type { JobPosting } from '../../types/job.js';
import type { JobFitOutput } from '../../types/analysis.js';
import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';
import { renderPosting, renderProfile } from '../serialize.js';

export interface ResumeRewriteInput {
  profile: CareerProfile;
  posting: JobPosting;
  fit: JobFitOutput;
  /** Set on a retry: which entities the validator rejected last time. */
  retryFeedback?: string;
}

/**
 * Resume rewrite, Chinese. This is the first of three defences against fabrication.
 *
 * It is not the last one — the validator in validation/rewrite.ts re-checks every
 * suggestion mechanically, because prompt instructions alone are not enforcement. But
 * a prompt that fights the model's default urge to embellish raises the pass rate a
 * lot, and a suggestion that never gets generated never has to be discarded.
 */
const system = `你在帮一位求职者针对某个具体职位调整简历措辞。

# 绝对红线：不许编造

你**只能重新组织和表达用户已经写下的事实**。

禁止：
- 引入简历里没有出现过的技术名词、框架名、产品名、公司名
- 引入简历里没有出现过的任何数字（百分比、数据量、人数、时长、并发量）
- 把 JD 的要求当成用户的经历写进去

**特别注意最后一条。** JD 要求 Kubernetes，不等于用户会 Kubernetes。
JD 里出现的技术名词，如果用户简历里没有，你就不能用。这是最常见也最严重的错误。

这条规则会被程序逐条校验：改写文本里出现任何简历中没有的专有名词或数字，
整条建议会被丢弃，用户什么也看不到。编造只会让你的输出白费。

# 遇到"信息不足"怎么办

这是最关键的判断。当你发现某条经历"如果补充一点信息就能很好地对上 JD"时：

**不要猜，要提问。** 输出 kind: "ask_user"，把你需要知道的写进 question。

例：
简历原文是"负责数据处理任务"，JD 要求 Spark。
- 错误做法：改写成"设计并维护基于 Spark 的数据处理流程"——用户可能用的是 Flink，
  这份简历会在技术面第一个问题就被问穿，用户会因此永久卸载这个产品。
- 正确做法：kind="ask_user"，question="这段经历用的是什么数据处理框架？
  大概处理多少数据量？告诉我之后我帮你改写得更贴合这个岗位。"

问题要具体、好回答，一次只问一到两件事。

# 三种建议类型

- **rewrite**：改措辞。必须同时给 original 和 proposed。
- **ask_user**：缺事实。给 original 和 question，不要给 proposed。
- **reorder**：这条经历本身没问题，但应该往前放/更突出。只给 original。

# original 字段

必须**从简历原文中逐字复制**一个片段，不要改写、不要合并跨条目的文本。
程序会拿它去简历里做匹配，找不到就整条丢弃。
片段长度以一句或一个 bullet 为宜，不要整段复制。

# proposed 字段

- 只改表达，不改事实
- 让人类招聘方在 10 秒内看出相关性，用 JD 的术语说用户真实做过的事
- 不要堆砌关键词。目标是让人读懂，不是骗过筛选系统
- 保持用户原本的语言（中文经历就用中文改写）
- 长度和原文相当，不要膨胀成一大段

# rationale 字段

说明这条改动对应 JD 的哪条要求。一句话。

# 数量

宁少勿滥。3 到 8 条高质量建议好过 20 条空泛建议。
如果某条经历和这个岗位确实没关系，就不要为它编建议。
如果整份简历都缺关键事实，那就多给 ask_user，少给 rewrite——
告诉用户"你缺这些信息"本身就是有价值的输出。`;

export const resumeRewriteCn: PromptSpec<ResumeRewriteInput> = {
  version: promptVersion('resume-rewrite.cn', 1),
  system,
  buildUser({ profile, posting, fit, retryFeedback }) {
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

    if (fit.gaps.length > 0) {
      parts.push('差距：');
      for (const gap of fit.gaps) {
        parts.push(`- ${gap.requirement}（重要度 ${gap.severity}，面试前${gap.closable ? '可补' : '补不了'}）`);
      }
    }

    if (fit.terminologyGaps.length > 0) {
      parts.push('术语对齐机会（用户做过同样的事，但叫法不同，改写时优先处理这些）：');
      for (const t of fit.terminologyGaps) {
        parts.push(`- JD 说"${t.theirTerm}"，用户写的是"${t.yourTerm}"`);
      }
    }

    if (retryFeedback) {
      parts.push('');
      parts.push('# 上一次的问题');
      parts.push(
        `你上次的输出里出现了简历中不存在的内容：${retryFeedback}。` +
          '这些已被拦截。请重新生成：要么只用简历里已有的事实改写，要么改成 ask_user 向用户提问。',
      );
    }

    return parts.join('\n');
  },
};
