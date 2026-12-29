import type { InterviewPrep, QuestionRisk, RoundType } from '@jc/core';
import { Badge, Button, Callout, Card, EmptyState, SectionTitle, Spinner } from '../ui/primitives.js';

const ROUND_LABEL: Record<RoundType, string> = {
  screen: '初筛',
  technical: '技术面',
  system_design: '系统设计',
  behavioral: '行为面',
  hiring_manager: '招聘经理面',
};

const RISK_LABEL: Record<QuestionRisk, { text: string; tone: 'good' | 'warn' | 'bad' }> = {
  safe: { text: '有底', tone: 'good' },
  shaky: { text: '经不起深挖', tone: 'warn' },
  exposed: { text: '容易露怯', tone: 'bad' },
};

export function InterviewPrepPanel({
  prep,
  synthesizedCount,
  busy,
  onGenerate,
}: {
  prep: InterviewPrep | null;
  synthesizedCount: number;
  busy: boolean;
  onGenerate: () => void;
}) {
  if (!prep) {
    return (
      <div className="space-y-3">
        <EmptyState title="还没有面试题">
          根据这份 JD 和你的真实缺口出题，不会给通用题，也不会给可以背的标准答案。
        </EmptyState>
        <Button variant="primary" className="w-full" disabled={busy} onClick={onGenerate}>
          {busy ? (
            <>
              <Spinner /> 正在出题
            </>
          ) : (
            '预测这个岗位会怎么面'
          )}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {prep.landmines.length > 0 ? (
        <div>
          {/* Landmines first: this is the part the user is actually afraid of. */}
          <SectionTitle hint={`${prep.landmines.length} 个`}>最该提前准备的</SectionTitle>
          <div className="space-y-2">
            {prep.landmines.map((mine, i) => (
              <Card key={i}>
                <Badge tone="bad">雷区</Badge>
                <p className="mt-1.5 text-[13px] font-medium leading-relaxed">{mine.question}</p>
                <p className="mt-1.5 text-[12px] leading-relaxed text-ink-500 dark:text-ink-400">
                  {mine.strategy}
                </p>
              </Card>
            ))}
          </div>
        </div>
      ) : null}

      {synthesizedCount > 0 ? (
        <Callout tone="warn">
          有 {synthesizedCount} 道雷区题是程序补上的：模型没覆盖差距诊断里补不了的硬缺口。
          这些恰恰是面试官最可能追问的。
        </Callout>
      ) : null}

      {prep.rounds.map((round, ri) => (
        <div key={ri}>
          <SectionTitle hint={`${round.questions.length} 题`}>{ROUND_LABEL[round.type]}</SectionTitle>
          <div className="space-y-2">
            {round.questions.map((q, qi) => {
              const risk = RISK_LABEL[q.risk];
              return (
                <Card key={qi}>
                  <div className="mb-1 flex items-start justify-between gap-2">
                    <p className="text-[13px] font-medium leading-relaxed">{q.question}</p>
                    <Badge tone={risk.tone}>{risk.text}</Badge>
                  </div>
                  <p className="text-[11px] text-ink-400">为什么会问：{q.why}</p>
                  <blockquote className="mt-1.5 border-l-2 border-ink-300 pl-2 text-[12px] text-ink-500 dark:border-ink-600 dark:text-ink-400">
                    {q.yourAngle}
                  </blockquote>
                </Card>
              );
            })}
          </div>
        </div>
      ))}

      <Button variant="secondary" className="w-full" disabled={busy} onClick={onGenerate}>
        {busy ? '正在重新出题' : '重新出题'}
      </Button>
      <Button
        variant="ghost"
        className="w-full"
        onClick={() => {
          const text = [
            ...prep.landmines.map((mine) => `雷区：${mine.question}\n${mine.strategy}`),
            ...prep.rounds.flatMap((round) =>
              round.questions.map((q) => `${q.question}\n你的角度：${q.yourAngle}`),
            ),
          ].join('\n\n');
          void navigator.clipboard.writeText(text);
        }}
      >
        复制全部面试题
      </Button>
    </div>
  );
}
