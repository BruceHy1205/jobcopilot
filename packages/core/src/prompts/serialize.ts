import type { CareerProfile } from '../types/profile.js';
import type { JobPosting } from '../types/job.js';

export type RenderLocale = 'zh' | 'en';

const L = {
  zh: {
    target: '目标职位',
    unset: '（未填写）',
    seniority: '级别自评',
    exp: '## 工作与项目经历',
    none: '（无）',
    time: '时间',
    original: '原文',
    skills: '## 技能（均已关联到上述经历）',
    education: '## 教育',
    facts: '## 用户补充确认的事实（可以使用，视同简历原文）',
    q: '问',
    a: '答',
    weak: '## 过往模拟面试暴露的薄弱点',
    role: '职位',
    company: '公司',
    location: '地点',
    salary: '薪资',
    jd: '## JD 原文',
  },
  en: {
    target: 'Target roles',
    unset: '(not set)',
    seniority: 'Seniority',
    exp: '## Experience',
    none: '(none)',
    time: 'Dates',
    original: 'Verbatim text',
    skills: '## Skills (tied to the experiences above)',
    education: '## Education',
    facts: '## Facts the candidate confirmed (treat as resume text)',
    q: 'Q',
    a: 'A',
    weak: '## Weak spots from prior mock interviews',
    role: 'Title',
    company: 'Company',
    location: 'Location',
    salary: 'Salary',
    jd: '## Posting text',
  },
} as const;

export function renderProfile(profile: CareerProfile, locale: RenderLocale = 'zh'): string {
  const t = L[locale];
  const lines: string[] = [];

  lines.push(`${t.target}：${profile.targetRoles.join('、') || t.unset}`);
  lines.push(`${t.seniority}：${profile.seniority}`);
  lines.push('');

  lines.push(t.exp);
  if (profile.experiences.length === 0) {
    lines.push(t.none);
  }
  for (const exp of profile.experiences) {
    lines.push('');
    lines.push(`### [id: ${exp.id}] ${exp.role} @ ${exp.company}`);
    lines.push(`${t.time}：${exp.period.start} — ${exp.period.end}`);
    lines.push(`${t.original}：`);
    lines.push(exp.originalText);
  }

  if (profile.skills.length > 0) {
    lines.push('');
    lines.push(t.skills);
    lines.push(profile.skills.map((s) => s.name).join('、'));
  }

  if (profile.education.length > 0) {
    lines.push('');
    lines.push(t.education);
    for (const edu of profile.education) {
      lines.push(`- ${edu.school} ${edu.degree}${edu.field ? ` ${edu.field}` : ''}`);
    }
  }

  if (profile.confirmedFacts.length > 0) {
    lines.push('');
    lines.push(t.facts);
    for (const fact of profile.confirmedFacts) {
      lines.push(`- ${t.q}：${fact.question}`);
      lines.push(`  ${t.a}：${fact.answer}`);
    }
  }

  if (profile.weakSpots.length > 0) {
    lines.push('');
    lines.push(t.weak);
    for (const spot of profile.weakSpots) {
      lines.push(`- ${spot.topic}：${spot.note}`);
    }
  }

  return lines.join('\n');
}

export function renderPosting(posting: JobPosting, locale: RenderLocale = 'zh'): string {
  const t = L[locale];
  const lines: string[] = [`${t.role}：${posting.title}`, `${t.company}：${posting.company}`];
  if (posting.location) lines.push(`${t.location}：${posting.location}`);
  if (posting.salaryRange) lines.push(`${t.salary}：${posting.salaryRange}`);
  lines.push('');
  lines.push(t.jd);
  lines.push(posting.description);
  return lines.join('\n');
}
