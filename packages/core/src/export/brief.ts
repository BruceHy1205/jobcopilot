import type { CramSheetOutput, InterviewPrepOutput, JobFitOutput } from '../types/analysis.js';
import type { JobPosting } from '../types/job.js';
import type { ApplicationStatus } from '../types/outcome.js';

const TIER_LABEL: Record<JobFitOutput['tier'], string> = {
  strong: '很匹配',
  worth_applying: '值得投',
  stretch: '有挑战',
  not_recommended: '不建议',
};

const OUTCOME_LABEL: Record<ApplicationStatus, string> = {
  saved: '先记下',
  applied: '已投递',
  interviewed: '面试了',
  rejected: '被拒',
  offer: 'Offer',
  withdrawn: '撤回',
};

/**
 * A copy-paste brief of the current job prep. Intentionally omits the resume
 * corpus and any credentials — those must not leave the machine via this path.
 */
export function formatAnalysisMarkdown(input: {
  posting: JobPosting;
  fit: JobFitOutput;
  rewrite?: {
    suggestions: Array<{
      kind: string;
      original: string;
      proposed?: string;
      question?: string;
      status?: string;
    }>;
  } | null;
  prep?: InterviewPrepOutput | null;
  cram?: CramSheetOutput | null;
  outcome?: ApplicationStatus;
}): string {
  const { posting, fit, rewrite, prep, cram, outcome } = input;
  const lines: string[] = [
    `# ${posting.title} · ${posting.company}`,
    '',
    `匹配判断：${TIER_LABEL[fit.tier]}`,
  ];
  if (outcome) lines.push(`投递状态：${OUTCOME_LABEL[outcome]}`);
  lines.push('', fit.headline);

  if (fit.terminologyGaps.length > 0) {
    lines.push('', '## 术语对齐');
    for (const gap of fit.terminologyGaps) {
      lines.push(`- 你写「${gap.yourTerm}」，JD 说「${gap.theirTerm}」`);
    }
  }

  if (fit.gaps.length > 0) {
    lines.push('', '## 可以补强的方向');
    for (const gap of fit.gaps) {
      const closable = gap.closable ? '面试前来得及补' : '短期补不上';
      lines.push(`- (${gap.severity}) ${gap.requirement} — ${closable}`);
    }
  }

  if (fit.aligned.length > 0) {
    lines.push('', '## 对得上的地方');
    for (const item of fit.aligned) {
      lines.push(`- ${item.requirement}`);
      lines.push(`  > ${item.evidence}`);
    }
  }

  if (fit.unknowns.length > 0) {
    lines.push('', '## JD 没说清的');
    for (const item of fit.unknowns) lines.push(`- ${item}`);
  }

  if (rewrite && rewrite.suggestions.length > 0) {
    lines.push('', '## 简历改写（需你自己贴回）');
    for (const s of rewrite.suggestions) {
      if (s.kind === 'ask_user') {
        lines.push(`- 待补充：${s.question ?? s.original}`);
        continue;
      }
      if (s.status === 'rejected') continue;
      if (s.proposed) {
        lines.push(`- 原文：${s.original}`);
        lines.push(`  改成：${s.proposed}`);
      }
    }
  }

  if (prep) {
    if (prep.landmines.length > 0) {
      lines.push('', '## 最该提前准备的');
      for (const mine of prep.landmines) {
        lines.push(`- ${mine.question}`);
        lines.push(`  ${mine.strategy}`);
      }
    }
    for (const round of prep.rounds) {
      lines.push('', `## 面试轮次：${round.type}`);
      for (const q of round.questions) {
        lines.push(`- ${q.question}`);
        lines.push(`  你的角度：${q.yourAngle}`);
      }
    }
  }

  if (cram && cram.items.length > 0) {
    lines.push('', '## 突击清单');
    for (const item of cram.items) {
      lines.push(`- ${item.topic}：${item.mustKnow.join('；')}`);
      lines.push(`  不会时可以说：${item.honestFallback}`);
    }
  }

  lines.push(
    '',
    '---',
    '由 RoleReady 生成。改写必须锚定你自己的经历；缺事实时补问，不编造。',
  );

  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}
