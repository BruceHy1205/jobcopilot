import { useState } from 'react';
import type { RewriteResult, RewriteSuggestion } from '@jc/core';
import { Badge, Button, Callout, Card, EmptyState, SectionTitle, Textarea } from '../ui/primitives.js';

function useCopy(): [string | null, (id: string, text: string) => void] {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1500);
    });
  };
  return [copiedId, copy];
}

function AskUserCard({
  suggestion,
  onAnswer,
}: {
  suggestion: RewriteSuggestion;
  onAnswer: (answer: string) => Promise<void>;
}) {
  const [answer, setAnswer] = useState('');
  const [saving, setSaving] = useState(false);
  const answered = suggestion.status === 'accepted';

  return (
    <Card>
      <div className="mb-1.5 flex items-center gap-2">
        <Badge tone="accent">需要你补充</Badge>
        {answered ? <Badge tone="good">已记录</Badge> : null}
      </div>

      <blockquote className="mb-2 border-l-2 border-ink-300 pl-2 text-[12px] text-ink-500 dark:border-ink-600 dark:text-ink-400">
        {suggestion.original}
      </blockquote>

      <p className="mb-2 text-[12px] leading-relaxed">{suggestion.question}</p>

      {answered ? (
        <p className="text-[11px] text-ink-400">
          已存进你的档案，下次分析别的岗位时会直接用上，不会再问一遍。
        </p>
      ) : (
        <>
          <Textarea
            rows={2}
            placeholder="用一句话回答就行"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
          />
          <div className="mt-2 flex items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={answer.trim().length === 0 || saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await onAnswer(answer);
                } finally {
                  setSaving(false);
                }
              }}
            >
              记下来
            </Button>
            <span className="text-[11px] text-ink-400">
              回答后重新生成建议，就能用上这个信息
            </span>
          </div>
        </>
      )}
    </Card>
  );
}

function RewriteCard({
  suggestion,
  onStatus,
}: {
  suggestion: RewriteSuggestion;
  onStatus: (status: RewriteSuggestion['status']) => void;
}) {
  const [copiedId, copy] = useCopy();
  const rejected = suggestion.status === 'rejected';
  const accepted = suggestion.status === 'accepted';

  return (
    <Card className={rejected ? 'opacity-50' : undefined}>
      <div className="mb-1.5 flex items-center gap-2">
        {suggestion.kind === 'reorder' ? (
          <Badge tone="neutral">调整顺序</Badge>
        ) : (
          <Badge tone="neutral">改措辞</Badge>
        )}
        {accepted ? <Badge tone="good">已采用</Badge> : null}
      </div>

      <div className="space-y-1.5">
        <div>
          <div className="mb-0.5 text-[11px] text-ink-400">你的原文</div>
          <p className="text-[12px] text-ink-500 line-through decoration-ink-300 dark:text-ink-400">
            {suggestion.original}
          </p>
        </div>
        {suggestion.proposed ? (
          <div>
            <div className="mb-0.5 text-[11px] text-ink-400">改成</div>
            <p className="text-[12px] leading-relaxed text-ink-800 dark:text-ink-100">
              {suggestion.proposed}
            </p>
          </div>
        ) : (
          <p className="text-[12px] text-ink-600 dark:text-ink-300">
            这条内容本身没问题，建议在简历里往前放，让招聘方先看到。
          </p>
        )}
      </div>

      <p className="mt-2 text-[11px] text-ink-400">{suggestion.rationale}</p>

      <div className="mt-2 flex gap-1.5">
        {suggestion.proposed ? (
          <Button
            size="sm"
            variant={accepted ? 'secondary' : 'primary'}
            onClick={() => {
              onStatus('accepted');
              copy(suggestion.id, suggestion.proposed ?? '');
            }}
          >
            {copiedId === suggestion.id ? '已复制' : '采用并复制'}
          </Button>
        ) : (
          <Button size="sm" variant={accepted ? 'secondary' : 'primary'} onClick={() => onStatus('accepted')}>
            记下了
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => onStatus(rejected ? 'pending' : 'rejected')}>
          {rejected ? '恢复' : '不用这条'}
        </Button>
      </div>
    </Card>
  );
}

export function RewritePanel({
  result,
  onAnswer,
  onStatus,
  onRegenerate,
  busy,
}: {
  result: RewriteResult;
  onAnswer: (suggestion: RewriteSuggestion, answer: string) => Promise<void>;
  onStatus: (id: string, status: RewriteSuggestion['status']) => void;
  onRegenerate: () => void;
  busy: boolean;
}) {
  const questions = result.suggestions.filter((s) => s.kind === 'ask_user');
  const edits = result.suggestions.filter((s) => s.kind !== 'ask_user');
  const acceptedEdits = edits.filter((s) => s.status === 'accepted' && s.proposed);

  return (
    <div className="space-y-3">
      {/*
        Discarded suggestions are reported rather than hidden. A tool that quietly drops
        a third of its output looks broken; a tool that says why it dropped it is doing
        the one thing the user actually needs it to do.
      */}
      {result.discarded.length > 0 ? (
        <Callout tone="warn" title={`拦截了 ${result.discarded.length} 条建议`}>
          这些建议里出现了你简历中没有的技术名词或数字。让你带着编出来的经历去面试，
          比不给建议糟糕得多，所以直接丢掉了。
          {result.discarded.some((d) => d.reason === 'fabricated_metric')
            ? '其中有凭空造出来的数字。'
            : null}
        </Callout>
      ) : null}

      {questions.length > 0 ? (
        <div>
          <SectionTitle hint={`${questions.length} 个问题`}>先补几个信息</SectionTitle>
          <div className="space-y-2">
            {questions.map((s) => (
              <AskUserCard key={s.id} suggestion={s} onAnswer={(answer) => onAnswer(s, answer)} />
            ))}
          </div>
        </div>
      ) : null}

      {edits.length > 0 ? (
        <div>
          <SectionTitle hint="逐条确认">改写建议</SectionTitle>
          <div className="space-y-2">
            {edits.map((s) => (
              <RewriteCard key={s.id} suggestion={s} onStatus={(status) => onStatus(s.id, status)} />
            ))}
          </div>
        </div>
      ) : null}

      {result.suggestions.length === 0 ? (
        <EmptyState title="这一轮没有可靠的建议">
          所有生成的建议都因为引用不到你简历里的原文、或者引入了你没写过的内容而被拦下了。
          可以补充简历细节后重试。
        </EmptyState>
      ) : null}

      <div className="flex gap-2 border-t border-ink-200 pt-3 dark:border-ink-800">
        <Button variant="secondary" className="flex-1" disabled={busy} onClick={onRegenerate}>
          重新生成
        </Button>
        {acceptedEdits.length > 0 ? (
          <Button
            variant="primary"
            className="flex-1"
            onClick={() => {
              void navigator.clipboard.writeText(
                acceptedEdits.map((s) => s.proposed).filter(Boolean).join('\n'),
              );
            }}
          >
            复制已采用的 {acceptedEdits.length} 条
          </Button>
        ) : null}
      </div>

      <p className="text-[11px] leading-relaxed text-ink-400">
        改写结果需要你自己贴回简历。这是故意的：简历是你的东西，不该由工具在你没看清的时候改掉。
      </p>
    </div>
  );
}
