import type { ApplicationStatus, FitTier, JobFit } from '@jc/core';
import { Badge, Button, Callout, Card, SectionTitle } from '../ui/primitives.js';

const TIER_LABEL: Record<FitTier, { text: string; tone: 'good' | 'warn' | 'bad' | 'accent' }> = {
  strong: { text: '很匹配', tone: 'good' },
  worth_applying: { text: '值得投', tone: 'good' },
  stretch: { text: '有挑战', tone: 'warn' },
  not_recommended: { text: '不建议', tone: 'bad' },
};

const SEVERITY_LABEL = { high: '关键', medium: '重要', low: '次要' } as const;

const OUTCOME_LABEL: Record<ApplicationStatus, string> = {
  saved: '先记下',
  applied: '已投递',
  interviewed: '面试了',
  rejected: '被拒',
  offer: 'Offer',
  withdrawn: '撤回',
};

export function DiagnosisPanel({
  fit,
  droppedEvidenceCount,
  outcome,
  onOutcome,
}: {
  fit: JobFit;
  droppedEvidenceCount: number;
  outcome?: ApplicationStatus;
  onOutcome?: (status: ApplicationStatus) => void;
}) {
  const tier = TIER_LABEL[fit.tier];

  return (
    <div className="space-y-3">
      <Card>
        <div className="mb-1.5 flex items-center gap-2">
          <Badge tone={tier.tone}>{tier.text}</Badge>
          <span className="text-[11px] text-ink-400">{fit.meta.modelId}</span>
        </div>
        <p className="text-[13px] leading-relaxed text-ink-800 dark:text-ink-100">{fit.headline}</p>
        {onOutcome ? (
          <div className="mt-2 flex flex-wrap gap-1">
            {(Object.keys(OUTCOME_LABEL) as ApplicationStatus[]).map((status) => (
              <Button
                key={status}
                size="sm"
                variant={outcome === status ? 'primary' : 'ghost'}
                onClick={() => onOutcome(status)}
              >
                {OUTCOME_LABEL[status]}
              </Button>
            ))}
          </div>
        ) : null}
      </Card>

      {fit.terminologyGaps.length > 0 ? (
        <div>
          {/* Listed first: this is the part users cannot get by reading the posting. */}
          <SectionTitle hint="改简历时优先处理">同一件事，不同叫法</SectionTitle>
          <Card className="space-y-2">
            {fit.terminologyGaps.map((item, i) => (
              <div key={i} className="text-[12px]">
                <div className="text-ink-500 dark:text-ink-400">
                  你写的是「{item.yourTerm}」
                </div>
                <div className="font-medium text-accent-700 dark:text-accent-300">
                  JD 说的是「{item.theirTerm}」
                </div>
              </div>
            ))}
          </Card>
        </div>
      ) : null}

      {fit.gaps.length > 0 ? (
        <div>
          <SectionTitle>可以补强的方向</SectionTitle>
          <div className="space-y-2">
            {fit.gaps.map((gap, i) => (
              <Card key={i}>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[12px] leading-relaxed">{gap.requirement}</p>
                  <Badge tone={gap.severity === 'high' ? 'bad' : gap.severity === 'medium' ? 'warn' : 'neutral'}>
                    {SEVERITY_LABEL[gap.severity]}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-ink-400">
                  {gap.closable
                    ? '面试前来得及补'
                    : '短期补不上，重点是想好怎么解释'}
                </p>
              </Card>
            ))}
          </div>
        </div>
      ) : null}

      {fit.aligned.length > 0 ? (
        <div>
          <SectionTitle hint="引用自你的简历">对得上的地方</SectionTitle>
          <div className="space-y-2">
            {fit.aligned.map((item, i) => (
              <Card key={i}>
                <p className="text-[12px] font-medium">{item.requirement}</p>
                <blockquote className="mt-1 border-l-2 border-good-500 pl-2 text-[12px] text-ink-500 dark:text-ink-400">
                  {item.evidence}
                </blockquote>
              </Card>
            ))}
          </div>
        </div>
      ) : null}

      {droppedEvidenceCount > 0 ? (
        <Callout tone="warn">
          有 {droppedEvidenceCount} 条「对得上的地方」因为引用不到你简历里的原文而被丢弃了。
          模型倾向于把话说圆，这里只保留能对上原文的。
        </Callout>
      ) : null}

      {fit.unknowns.length > 0 ? (
        <div>
          <SectionTitle>这份 JD 没说清的</SectionTitle>
          <Card>
            <ul className="space-y-1.5">
              {fit.unknowns.map((item, i) => (
                <li key={i} className="text-[12px] text-ink-600 dark:text-ink-300">
                  · {item}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
