import type { RankSignals } from '../types/screening.js';

export interface JobFamily {
  id: string;
  zh: string;
  en: string;
  aliases: readonly string[];
}

/**
 * Title families. Aliases are specific on purpose: "工程师" or "开发" alone
 * match every technical posting and would mark them all as the same role.
 */
export const JOB_FAMILIES: readonly JobFamily[] = [
  { id: 'frontend', zh: '前端', en: 'frontend', aliases: ['前端', 'frontend', 'front-end', 'front end'] },
  { id: 'backend', zh: '后端', en: 'backend', aliases: ['后端', 'backend', 'back-end', 'back end', '服务端'] },
  { id: 'fullstack', zh: '全栈', en: 'full stack', aliases: ['全栈', 'fullstack', 'full-stack', 'full stack'] },
  { id: 'data_eng', zh: '数据工程', en: 'data engineering', aliases: ['数据工程', '数据开发', '大数据', 'data engineer'] },
  { id: 'ml', zh: '算法', en: 'machine learning', aliases: ['算法工程师', '机器学习', 'machine learning', 'ml engineer'] },
  { id: 'ai_app', zh: 'AI 应用', en: 'AI application', aliases: ['ai 应用', 'ai应用', 'llm 应用', '大模型应用', 'ai application', 'llm engineer', 'llm 工程'] },
  { id: 'mobile', zh: '移动端', en: 'mobile', aliases: ['移动端', 'ios', 'android', '客户端开发'] },
  { id: 'qa', zh: '测试', en: 'QA', aliases: ['测试开发', '测试工程师', '质量工程师', 'sdet', 'qa engineer'] },
  { id: 'product', zh: '产品', en: 'product', aliases: ['产品经理', 'product manager', '产品负责人'] },
  { id: 'design', zh: '设计', en: 'design', aliases: ['设计师', '产品设计', 'ui designer', 'ux designer', 'ux 设计'] },
  { id: 'ops', zh: '运营', en: 'operations', aliases: ['运营', '市场营销', 'marketing', 'growth'] },
  { id: 'devops', zh: '运维', en: 'devops', aliases: ['sre', 'devops', '运维', '平台工程'] },
];

/** Families that are close enough that a mismatch would be a false drop. */
const ADJACENT: Readonly<Record<string, readonly string[]>> = {
  fullstack: ['frontend', 'backend'],
  frontend: ['fullstack'],
  backend: ['fullstack', 'ai_app', 'data_eng', 'devops'],
  ai_app: ['backend', 'ml', 'data_eng'],
  data_eng: ['backend', 'ai_app', 'ml'],
  ml: ['ai_app', 'data_eng'],
  devops: ['backend'],
};

export function familiesIn(text: string): JobFamily[] {
  const folded = text.normalize('NFKC').toLowerCase();
  return JOB_FAMILIES.filter((family) => family.aliases.some((alias) => folded.includes(alias)));
}

export function roleSignal(title: string, targetRoles: readonly string[]): RankSignals['role'] {
  if (targetRoles.length === 0 || title.trim().length === 0) return 'unknown';
  const posting = new Set(familiesIn(title).map((family) => family.id));
  const targets = new Set(targetRoles.flatMap((role) => familiesIn(role).map((family) => family.id)));
  if (posting.size === 0 || targets.size === 0) return 'unknown';
  for (const id of posting) if (targets.has(id)) return 'match';
  for (const id of posting) {
    const neighbors = new Set([...(ADJACENT[id] ?? []), id]);
    for (const target of targets) {
      if (neighbors.has(target) || (ADJACENT[target] ?? []).includes(id)) return 'adjacent';
    }
  }
  return 'mismatch';
}

export function familyLabel(id: string, locale: 'zh' | 'en'): string {
  const family = JOB_FAMILIES.find((item) => item.id === id);
  if (!family) return id;
  return locale === 'en' ? family.en : family.zh;
}
