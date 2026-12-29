import { useEffect, useState } from 'react';
import type { PromptLocale } from '@jc/core';
import { DEMO_JOB_INPUT } from '@jc/core';
import { Button, Callout, Input, SectionTitle, Spinner, Textarea } from '../ui/primitives.js';
import type { PostingInput } from './useAnalysis.js';
import type { ExtractResponse } from '../extract/protocol.js';
import { runPageExtract } from '../extract/run-extract.js';
import { SOURCE_ISSUES } from '../brand.js';
import { SHORT_SELECTION } from '../extract/selection.js';
import {
  clearPendingSelectionJd,
  loadPendingSelectionJd,
  watchPendingSelectionJd,
  type PendingSelectionJd,
} from '../storage/selection.js';
import { loadActiveExtractTab, watchActiveExtractTab } from '../extract/active-tab.js';

const MIN_USEFUL_LENGTH = 120;

export function JobInput({
  busy,
  demoMode,
  locale = 'zh',
  intent = 'diagnose',
  captureSelection = true,
  onSubmit,
  onExtracted,
  onCancel,
  onRefine,
}: {
  busy: boolean;
  demoMode: boolean;
  locale?: PromptLocale;
  /** Batch appends and clears the form. Diagnose keeps the single-job flow. */
  intent?: 'diagnose' | 'batch';
  /** Batch view consumes the context-menu selection itself, so the form must not. */
  captureSelection?: boolean;
  onSubmit: (input: PostingInput) => void;
  onExtracted?: (input: PostingInput) => void;
  onCancel: () => void;
  onRefine?: (input: { pageText: string; url?: string; titleHint?: string }) => Promise<{
    title: string;
    company: string;
    description: string;
  } | null>;
}) {
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [description, setDescription] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractNote, setExtractNote] = useState<string | null>(null);

  const minLength = intent === 'batch' ? 20 : MIN_USEFUL_LENGTH;
  const tooShort = description.trim().length > 0 && description.trim().length < MIN_USEFUL_LENGTH;
  const canSubmit = description.trim().length >= minLength && !busy && !extracting;

  const applySelection = (pending: PendingSelectionJd) => {
    setTitle(pending.title);
    setCompany(pending.company);
    setDescription(pending.description);
    const short = pending.description.length < SHORT_SELECTION;
    setExtractNote(
      locale === 'en'
        ? short
          ? 'Filled from your selection. It is short — add duties and requirements before diagnosing.'
          : 'Filled from your selection. Check it before diagnosing. Company is left blank on purpose.'
        : short
          ? '已从选中文字填入。内容较短，建议把职责和要求补全后再诊断。'
          : '已从选中文字填入。请核对后再诊断。公司名不会从选区猜测。',
    );
    void clearPendingSelectionJd();
  };

  useEffect(() => {
    let active = true;
    let unwatch = () => {};
    void loadActiveExtractTab()
      .catch(() => undefined)
      .finally(() => {
        if (!active) return;
        unwatch = watchActiveExtractTab();
      });
    return () => {
      active = false;
      unwatch();
    };
  }, []);

  useEffect(() => {
    if (!captureSelection) return;
    let active = true;
    void loadPendingSelectionJd().then((pending) => {
      if (!active || !pending?.description) return;
      applySelection(pending);
    });
    const unwatch = watchPendingSelectionJd((pending) => {
      if (!active || !pending?.description) return;
      applySelection(pending);
    });
    return () => {
      active = false;
      unwatch();
    };
  }, [locale, captureSelection]);

  const applyExtract = (res: ExtractResponse) => {
    if (res.ok) {
      if (intent === 'batch' && onExtracted && res.description.trim().length >= 20) {
        onExtracted({ title: res.title, company: res.company, description: res.description });
        setTitle('');
        setCompany('');
        setDescription('');
        setExtractNote('已从当前页加入这一批。');
        return;
      }
      setTitle(res.title);
      setCompany(res.company);
      setDescription(res.description);
      setExtractNote(
        res.method === 'adapter'
          ? `已从页面读取（${res.adapterId ?? 'adapter'}）。请核对后再诊断。`
          : '选择器没读全，用了页面正文兜底。请核对后再诊断。',
      );
      return;
    }
    if (res.title) setTitle(res.title);
    if (res.company) setCompany(res.company);
    if (res.pageText) setDescription(res.pageText);
    setExtractNote(res.message);
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button
          variant="secondary"
          className="flex-1"
          disabled={busy || extracting}
          onClick={() => {
            setExtracting(true);
            setExtractNote(null);
            // Call synchronously so permissions.request stays inside the click gesture.
            void runPageExtract()
              .then((res) => {
                applyExtract(res);
              })
              .catch(() => {
                setExtractNote('无法联系后台脚本。请手动粘贴 JD。');
              })
              .finally(() => setExtracting(false));
          }}
        >
          {extracting ? (
            <>
              <Spinner /> 正在读当前页
            </>
          ) : (
            '从当前页提取'
          )}
        </Button>
        {demoMode ? (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setTitle(DEMO_JOB_INPUT.title);
              setCompany(DEMO_JOB_INPUT.company);
              setDescription(DEMO_JOB_INPUT.description);
              setExtractNote('已填入演示 JD。诊断结果由规则生成，不是模型。');
            }}
          >
            填入演示 JD
          </Button>
        ) : null}
      </div>

      {extractNote ? <Callout tone="neutral">{extractNote}</Callout> : null}
      {extractNote && onRefine && description.trim().length >= MIN_USEFUL_LENGTH ? (
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => {
            void onRefine({ pageText: description, titleHint: title }).then((draft) => {
              if (!draft) return;
              if (draft.title) setTitle(draft.title);
              if (draft.company) setCompany(draft.company);
              setExtractNote('已用模型整理标题和公司，JD 正文仍是页面原文，请再核对。');
            });
          }}
        >
          用模型整理标题和公司
        </Button>
      ) : null}
      <p className="text-[11px] text-ink-400">
        任意网页选中文字后可右键「添加为职位描述」（含 LinkedIn：那是你自己提交的文本，不是读 DOM）。
        点「从当前页提取」仍不会读取 LinkedIn。其他站点提取不好？
        <a className="underline" href={SOURCE_ISSUES} target="_blank" rel="noreferrer">
          反馈适配器失效
        </a>
        （不要提交简历或 Cookie）
      </p>

      <div>
        <SectionTitle hint="选填">职位与公司</SectionTitle>
        <div className="flex gap-2">
          <Input
            placeholder="职位名"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={busy}
          />
          <Input
            placeholder="公司"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            disabled={busy}
          />
        </div>
      </div>

      <div>
        <SectionTitle hint={description.length > 0 ? `${description.length} 字` : undefined}>
          JD 原文
        </SectionTitle>
        <Textarea
          rows={10}
          placeholder="把整段职位描述粘贴进来，包括岗位职责和任职要求。也可以点「从当前页提取」，或在页面上选中后右键添加。"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={busy}
        />
        {tooShort ? (
          <p className="mt-1 text-[11px] text-warn-700">
            {intent === 'batch'
              ? '内容较短，会标成信息不够，也不会占用细看额度。'
              : '内容太少，诊断会很空泛。建议把职责和要求都粘进来。'}
          </p>
        ) : null}
      </div>

      <div className="flex gap-2">
        <Button
          variant="primary"
          className="flex-1"
          disabled={!canSubmit}
          onClick={() => {
            onSubmit({ title, company, description });
            if (intent === 'batch') {
              setTitle('');
              setCompany('');
              setDescription('');
              setExtractNote('已加入。可以继续贴下一份。');
            }
          }}
        >
          {busy ? (
            <>
              <Spinner /> 正在诊断
            </>
          ) : intent === 'batch' ? (
            '加入这一批'
          ) : (
            '开始诊断'
          )}
        </Button>
        {busy ? (
          <Button variant="ghost" onClick={onCancel}>
            取消
          </Button>
        ) : null}
      </div>
    </div>
  );
}
