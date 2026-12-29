import { useState } from 'react';
import type { MockInterview, MockMode } from '@jc/core';
import { canRequestFeedback } from '@jc/core';
import { Badge, Button, Card, EmptyState, Spinner, Textarea, cx } from '../ui/primitives.js';

const MODE_COPY: Record<MockMode, { label: string; hint: string }> = {
  technical: { label: '技术面', hint: '从你的项目切入，会追问实现细节' },
  behavioral: { label: '行为面', hint: '问协作、判断和 ownership，不问优缺点' },
  landmine_drill: { label: '雷区特训', hint: '专练你最怕被问到的缺口' },
};

export function MockInterviewPanel({
  session,
  draft,
  busy,
  onStart,
  onAnswer,
  onFinish,
  onDiscard,
}: {
  session: MockInterview | null;
  draft: string;
  busy: boolean;
  onStart: (mode: MockMode) => void;
  onAnswer: (text: string) => void;
  onFinish: () => void;
  onDiscard: () => void;
}) {
  const [mode, setMode] = useState<MockMode>('technical');
  const [answer, setAnswer] = useState('');

  if (!session) {
    return (
      <div className="space-y-3">
        <EmptyState title="模拟一场面试">
          过程中不会给评价，全部留到结束。价值在追问，不在第一题。
        </EmptyState>
        <div className="space-y-1.5">
          {(Object.keys(MODE_COPY) as MockMode[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={cx(
                'w-full rounded-md border px-3 py-2 text-left transition-colors',
                mode === id
                  ? 'border-accent-500 bg-accent-50 dark:bg-accent-700/15'
                  : 'border-ink-200 hover:border-ink-300 dark:border-ink-700',
              )}
            >
              <div className="text-[13px] font-medium">{MODE_COPY[id].label}</div>
              <div className="text-[11px] text-ink-400">{MODE_COPY[id].hint}</div>
            </button>
          ))}
        </div>
        <Button variant="primary" className="w-full" disabled={busy} onClick={() => onStart(mode)}>
          {busy ? (
            <>
              <Spinner /> 面试官正在开口
            </>
          ) : (
            '开始'
          )}
        </Button>
      </div>
    );
  }

  const ended = Boolean(session.endedAt && session.feedback);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Badge tone="accent">{MODE_COPY[session.mode].label}</Badge>
        <Button size="sm" variant="ghost" onClick={onDiscard}>
          丢掉这场
        </Button>
      </div>

      <div className="space-y-2">
        {session.turns.map((turn, i) => (
          <div
            key={`${turn.at}-${i}`}
            className={cx(
              'rounded-md px-2.5 py-2 text-[12px] leading-relaxed',
              turn.role === 'interviewer'
                ? 'bg-ink-100 dark:bg-ink-800'
                : 'bg-accent-50 dark:bg-accent-700/15',
            )}
          >
            <div className="mb-0.5 text-[11px] font-medium text-ink-400">
              {turn.role === 'interviewer' ? '面试官' : '你'}
            </div>
            {turn.content}
          </div>
        ))}
        {draft ? (
          <div className="rounded-md bg-ink-100 px-2.5 py-2 text-[12px] leading-relaxed dark:bg-ink-800">
            <div className="mb-0.5 flex items-center gap-1.5 text-[11px] font-medium text-ink-400">
              面试官 <Spinner />
            </div>
            {draft}
          </div>
        ) : null}
      </div>

      {ended && session.feedback ? (
        <div className="space-y-2 border-t border-ink-200 pt-3 dark:border-ink-800">
          <p className="text-[12px] font-semibold">这场的反馈</p>
          {session.feedback.perQuestion.map((item, i) => (
            <Card key={i} className="space-y-1">
              <p className="text-[12px] font-medium">{item.question}</p>
              <p className="text-[12px] text-good-700 dark:text-good-500">做到了：{item.whatWorked}</p>
              <p className="text-[12px] text-ink-500">漏了：{item.whatMissed}</p>
              <p className="text-[12px]">下次可以：{item.betterAngle}</p>
            </Card>
          ))}
          {session.feedback.patterns.length > 0 ? (
            <Card>
              <p className="mb-1 text-[11px] font-medium text-ink-400">跨题的习惯</p>
              <ul className="space-y-1">
                {session.feedback.patterns.map((p, i) => (
                  <li key={i} className="text-[12px]">
                    · {p}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {session.feedback.weakSpots.length > 0 ? (
            <p className="text-[11px] text-ink-400">
              已记进档案、下次会追问：{session.feedback.weakSpots.join('、')}
            </p>
          ) : null}
        </div>
      ) : (
        <>
          <Textarea
            rows={3}
            placeholder={busy ? '面试官还在说…' : '像真实面试一样回答'}
            value={answer}
            disabled={busy}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && answer.trim() && !busy) {
                onAnswer(answer);
                setAnswer('');
              }
            }}
          />
          <div className="flex gap-2">
            <Button
              variant="primary"
              className="flex-1"
              disabled={busy || answer.trim().length === 0}
              onClick={() => {
                onAnswer(answer);
                setAnswer('');
              }}
            >
              {busy ? (
                <>
                  <Spinner /> 等待追问
                </>
              ) : (
                '发送'
              )}
            </Button>
            <Button
              variant="secondary"
              disabled={busy || !canRequestFeedback(session.turns)}
              onClick={onFinish}
            >
              结束并给反馈
            </Button>
          </div>
          <p className="text-[11px] text-ink-400">Ctrl/⌘ + Enter 发送。过程中不会打分。</p>
        </>
      )}
    </div>
  );
}
