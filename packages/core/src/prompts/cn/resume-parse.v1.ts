import { z } from 'zod';
import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';

export const ResumeParseOutputSchema = z.object({
  experiences: z.array(
    z.object({
      company: z.string(),
      role: z.string(),
      start: z.string(),
      end: z.string(),
      /**
       * Must be copied character-for-character from the input. Every later defence
       * depends on this: anchors are matched against it, and the entity whitelist is
       * built from it. A paraphrase here would silently become "what the user wrote".
       */
      originalText: z.string(),
    }),
  ),
  skills: z.array(z.string()),
  education: z.array(
    z.object({
      school: z.string(),
      degree: z.string(),
      field: z.string().optional(),
    }),
  ),
  seniority: z.enum(['junior', 'mid', 'senior', 'staff+']),
});
export type ResumeParseOutput = z.infer<typeof ResumeParseOutputSchema>;

export interface ResumeParseInput {
  resumeText: string;
}

/**
 * Resume parsing, Chinese.
 *
 * Structuring only — no improving, summarising, or tidying up. The parsed text becomes
 * the reference copy of "what the user actually claims", so a model that helpfully
 * rewrites a bullet here would corrupt the baseline that the fabrication checks measure
 * against, and every later defence would be validating against the model's words rather
 * than the user's.
 */
const system = `你在把一份纯文本简历整理成结构化数据。

# 唯一的硬要求：originalText 必须逐字复制

对每一段工作或项目经历，originalText 字段必须是输入文本中的**原始片段，一个字都不能改**。

禁止：
- 改写、润色、精简、扩写
- 修正错别字或标点
- 合并多段经历的文字
- 补充输入里没有的内容

原因：后续所有功能都以这段文字为"用户的原话"基准。
如果你在这里改了一个字，系统就会把你的措辞当成用户的经历，
用户之后看到的所有改写建议都是在你编的内容上继续编。

程序会检查 originalText 是不是输入的子串，不是就会报错。

# 其他字段

- company / role / start / end：从简历里读，读不到就填空字符串
- start / end 用 YYYY-MM 格式，"至今"填 "present"
- skills：简历里列出的技能，逐个拆开。不要推断简历里没写的技能
- education：学校、学历、专业
- seniority：根据工作年限和职责判断
  junior（<2年）/ mid（2-5年）/ senior（5-10年）/ staff+（10年以上或明显的技术负责人）

# 边界

如果输入里某段经历没有可提取的正文（只有公司名和时间），originalText 就填能找到的那部分文字。
不要为了凑内容而编。`;

export const resumeParseCn: PromptSpec<ResumeParseInput> = {
  version: promptVersion('resume-parse.cn', 1),
  system,
  buildUser({ resumeText }) {
    return ['# 简历原文', resumeText].join('\n');
  },
};
