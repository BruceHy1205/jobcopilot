import type { z } from 'zod';
import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';
import { JobPostingDraftSchema } from '../../types/job.js';

export const JdParseOutputSchema = JobPostingDraftSchema;
export type JdParseOutput = z.infer<typeof JdParseOutputSchema>;

export interface JdParseInput {
  pageText: string;
  url?: string;
  titleHint?: string;
}

const system = `你在把招聘页上的可见文字整理成结构化职位信息。

# 规则
- 只使用用户给出的原文。不要补公司介绍、不要编造薪资、不要把页脚/登录提示写进 description。
- title / company 不确定就留短、保守的值，不要写成「未知科技有限公司」。
- description 尽量保留职责和要求原文，删掉导航、cookie、分享按钮。
- requirements 从原文抽条目；原文没有分条就返回空数组，不要自己编。
- 不要输出匹配分数。`;

export const jdParseCn: PromptSpec<JdParseInput> = {
  version: promptVersion('jd-parse.cn', 1),
  system,
  buildUser({ pageText, url, titleHint }) {
    return [
      url ? `URL：${url}` : '',
      titleHint ? `页面标题：${titleHint}` : '',
      '',
      '# 页面可见文字',
      pageText.slice(0, 12_000),
    ]
      .filter((line) => line !== undefined)
      .join('\n');
  },
};
