import { useState } from 'react';
import type { PromptLocale, ScreeningBucket, ScreeningCandidate } from '@jc/core';
import { Badge, Button, Callout, Card, Input, SectionTitle } from '../../ui/primitives.js';
import { JobInput } from '../JobInput.js';
import type { PostingInput } from '../useAnalysis.js';

const BUCKET_LABEL: Record<ScreeningBucket, { text: string; tone: 'good' | 'warn' | 'bad' | 'accent' | 'neutral' }> = {
  prioritize: { text: '优先细看', tone: 'good' },
  maybe: { text: '可以看看', tone: 'accent' },
  unlikely: { text: '不太对口', tone: 'neutral' },
  unclear: { text: '信息不够', tone: 'warn' },
  conflict: { text: '条件冲突', tone: 'bad' },
};

const TIER_LABEL = {
  strong: '很匹配',
  worth_applying: '值得投',
  stretch: '有挑战',
  not_recommended: '不建议',
} as const;

const GROUP_ORDER: ScreeningBucket[] = ['prioritize', 'maybe', 'unlikely', 'unclear', 'conflict'];

export function ScreeningPanel({
  candidates,
  limit,
  busy,
  notice,
  resumable,
  pendingCount,
  inputTokens,
  outputTokens,
  demoMode,
  locale,
  onAdd,
  onImportBoard,
  onSemantic,
  canEmbed,
  onReviewTop,
  onResume,
  onCancel,
  onLimit,
  onDismiss,
  onRestore,
  onForce,
  onRemove,
  onOpen,
  onRefine,
}: {
  candidates: ScreeningCandidate[];
  limit: number;
  busy: boolean;
  notice: string | null;
  resumable: boolean;
  pendingCount: number;
  inputTokens: number;
  outputTokens: number;
  demoMode: boolean;
  locale: PromptLocale;
  onAdd: (input: PostingInput, source: 'paste' | 'extract') => void;
  onImportBoard: (url: string) => void;
  onSemantic: () => void;
  canEmbed: boolean;
  onReviewTop: () => void;
  onResume: () => void;
  onCancel: () => void;
  onLimit: (value: number) => void;
  onDismiss: (id: string) => void;
  onRestore: (id: string) => void;
  onForce: (id: string) => void;
  onRemove: (id: string) => void;
  onOpen: (candidate: ScreeningCandidate) => void;
  onRefine?: (input: { pageText: string; url?: string; titleHint?: string }) => Promise<{
    title: string;
    company: string;
    description: string;
  } | null>;
}) {
  const active = candidates.filter((candidate) => candidate.userOverride !== 'dismissed');
  const dismissed = candidates.filter((candidate) => candidate.userOverride === 'dismissed');
  const tokens = inputTokens + outputTokens;
  const [boardUrl, setBoardUrl] = useState('');

  return (
    <div className="space-y-3">
      <JobInput
        busy={false}
        demoMode={demoMode}
        locale={locale}
        intent="batch"
        captureSelection={false}
        onSubmit={(input) => onAdd(input, 'paste')}
        onExtracted={(input) => onAdd(input, 'extract')}
        onCancel={onCancel}
        onRefine={onRefine}
      />

      <Card className="space-y-2">
        <SectionTitle>从公司招聘页加入</SectionTitle>
        <p className="text-[12px] leading-relaxed text-ink-500 dark:text-ink-400">
          粘贴 Greenhouse、Lever 或 Ashby 的公司招聘页。点拉取后才会请求该平台的公开职位列表，一次最多 50 份，不会在后台刷新。
        </p>
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const value = boardUrl.trim();
            if (!value) return;
            onImportBoard(value);
          }}
        >
          <Input
            value={boardUrl}
            placeholder="https://boards.greenhouse.io/公司"
            disabled={busy}
            onChange={(event) => setBoardUrl(event.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={busy || boardUrl.trim().length === 0}>
            拉取在招职位
          </Button>
        </form>
      </Card>

      <Card className="space-y-2">
        <SectionTitle hint={`${active.length} 份在看`}>这一批</SectionTitle>
        <p className="text-[12px] leading-relaxed text-ink-500 dark:text-ink-400">
          规则只排序。只有你填过的条件、并且 JD 写明冲突时才会被分到「条件冲突」。细看每批最多调用 {limit}{' '}
          次诊断，外加你手动送进去的。
        </p>
        <label className="flex items-center gap-2 text-[12px]">
          每批细看
          <Input
            className="w-16"
            type="number"
            min={1}
            max={20}
            value={limit}
            disabled={busy}
            onChange={(event) => onLimit(Number(event.target.value))}
          />
          个
        </label>
        <div className="flex gap-2">
          <Button variant="primary" className="flex-1" disabled={busy || active.length === 0} onClick={onReviewTop}>
            {busy ? '正在处理' : `细看前 ${limit} 个`}
          </Button>
          {busy ? (
            <Button variant="ghost" onClick={onCancel}>
              取消
            </Button>
          ) : null}
        </div>
        <Button variant="secondary" className="w-full" disabled={busy || active.length === 0} onClick={onSemantic}>
          按语义再排
        </Button>
        <p className="text-[11px] leading-relaxed text-ink-400">
          {canEmbed
            ? '会把任职要求和经历原文发给你填写的 embedding 模型，只用来调整顺序，不会把岗位标成条件冲突。'
            : '当前没有可用的 embedding 模型。在设置里填写模型名后再排；不填也不影响规则排序。'}
        </p>
        {tokens > 0 ? (
          <p className="text-[11px] text-ink-400">
            这一批已用输入 {inputTokens}、输出 {outputTokens} token。
            {demoMode ? ' 演示模式不会请求模型。' : ''}
          </p>
        ) : demoMode ? (
          <p className="text-[11px] text-ink-400">演示模式的细看由规则生成，不会请求模型。</p>
        ) : null}
      </Card>

      {notice ? <Callout tone="neutral">{notice}</Callout> : null}
      {resumable ? (
        <Callout tone="warn" title="上次有细看没完成">
          <p>还剩 {pendingCount} 份。侧边栏关掉之后不会在后台继续。</p>
          <Button size="sm" variant="secondary" className="mt-2" disabled={busy} onClick={onResume}>
            继续
          </Button>
        </Callout>
      ) : null}

      {active.length === 0 ? (
        <p className="text-[12px] text-ink-400">还没有岗位。粘贴、从当前页提取、选中后右键添加，或拉取一家公司的公开职位列表。</p>
      ) : null}

      {GROUP_ORDER.map((bucket) => {
        const group = active.filter((candidate) => candidate.bucket === bucket);
        if (group.length === 0) return null;
        const label = BUCKET_LABEL[bucket];
        return (
          <section key={bucket} className="space-y-2">
            <SectionTitle hint={`${group.length}`}>{label.text}</SectionTitle>
            {group.map((candidate) => (
              <Card key={candidate.id} className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{candidate.posting.title}</p>
                    <p className="truncate text-[11px] text-ink-400">{candidate.posting.company}</p>
                  </div>
                  <Badge tone={label.tone}>{label.text}</Badge>
                </div>
                {candidate.fit ? (
                  <p className="text-[12px]">
                    <span className="font-medium">{TIER_LABEL[candidate.fit.tier]}。</span> {candidate.fit.headline}
                  </p>
                ) : null}
                {candidate.fitError ? <Callout tone="bad">{candidate.fitError}</Callout> : null}
                <ul className="space-y-1 text-[12px] leading-relaxed text-ink-600 dark:text-ink-300">
                  {candidate.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
                <details className="text-[12px] text-ink-500 dark:text-ink-400">
                  <summary className="cursor-pointer">JD 原文</summary>
                  <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap font-sans text-[12px] leading-relaxed">
                    {candidate.posting.description}
                  </pre>
                </details>
                <div className="flex flex-wrap gap-1">
                  {candidate.fit ? (
                    <Button size="sm" variant="primary" onClick={() => onOpen(candidate)}>
                      准备这个
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => onForce(candidate.id)}>
                      {candidate.bucket === 'conflict' || candidate.bucket === 'unclear' ? '仍然细看' : '细看这份'}
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => onDismiss(candidate.id)}>
                    不看了
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => onRemove(candidate.id)}>
                    删除
                  </Button>
                </div>
              </Card>
            ))}
          </section>
        );
      })}

      {dismissed.length > 0 ? (
        <section className="space-y-2">
          <SectionTitle hint={`${dismissed.length}`}>已跳过</SectionTitle>
          {dismissed.map((candidate) => (
            <Card key={candidate.id} className="flex items-center justify-between gap-2">
              <p className="truncate text-[12px]">
                {candidate.posting.title}
                <span className="text-ink-400"> · {candidate.posting.company}</span>
              </p>
              <Button size="sm" variant="ghost" onClick={() => onRestore(candidate.id)}>
                恢复
              </Button>
            </Card>
          ))}
        </section>
      ) : null}
    </div>
  );
}
