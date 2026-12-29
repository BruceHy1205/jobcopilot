import { useEffect, useState } from 'react';
import type { RewriteResult, RewriteSuggestion } from '@jc/core';
import { Button, Callout, EmptyState, Spinner, Tabs } from '../../src/ui/primitives.js';
import { isConfigured, effectiveMode } from '../../src/storage/settings.js';
import { useStored } from '../../src/features/useStored.js';
import { useAnalysis } from '../../src/features/useAnalysis.js';
import { SetupGate } from '../../src/features/SetupGate.js';
import { JobInput } from '../../src/features/JobInput.js';
import { DiagnosisPanel } from '../../src/features/DiagnosisPanel.js';
import { RewritePanel } from '../../src/features/RewritePanel.js';
import { InterviewPrepPanel } from '../../src/features/InterviewPrepPanel.js';
import { CramSheetPanel } from '../../src/features/CramSheetPanel.js';
import { MockInterviewPanel } from '../../src/features/MockInterviewPanel.js';
import { loadPendingSelectionJd, watchPendingSelectionJd, clearPendingSelectionJd } from '../../src/storage/selection.js';
import { loadPanelMode, savePanelMode } from '../../src/storage/screening.js';
import { useScreening } from '../../src/features/screening/useScreening.js';
import { ScreeningPanel } from '../../src/features/screening/ScreeningPanel.js';

type Tab = 'fit' | 'rewrite' | 'prep' | 'cram' | 'mock';

function RewriteTab({
  rewrite,
  busy,
  onGenerate,
  onAnswer,
  onStatus,
}: {
  rewrite: RewriteResult | null;
  busy: boolean;
  onGenerate: () => void;
  onAnswer: (suggestion: RewriteSuggestion, answer: string) => Promise<void>;
  onStatus: (id: string, status: RewriteSuggestion['status']) => void;
}) {
  if (!rewrite) {
    return (
      <div className="space-y-3">
        <EmptyState title="还没有改写建议">
          只改措辞，不编经历。出现简历里没有的技术名词或数字会被直接丢掉。
        </EmptyState>
        <Button variant="primary" className="w-full" disabled={busy} onClick={onGenerate}>
          {busy ? (
            <>
              <Spinner /> 正在生成
            </>
          ) : (
            '针对这个岗位改简历'
          )}
        </Button>
      </div>
    );
  }
  return (
    <RewritePanel
      result={rewrite}
      busy={busy}
      onAnswer={onAnswer}
      onStatus={onStatus}
      onRegenerate={onGenerate}
    />
  );
}

export function App() {
  const { settings, profile, setProfile, loading } = useStored();
  const analysis = useAnalysis(settings, profile, setProfile);
  const screening = useScreening(settings, profile);
  const [tab, setTab] = useState<Tab>('fit');
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [modeReady, setModeReady] = useState(false);

  useEffect(() => {
    void loadPanelMode().then((value) => {
      setMode(value);
      setModeReady(true);
    });
  }, []);

  const chooseMode = (next: 'single' | 'batch') => {
    setMode(next);
    void savePanelMode(next);
  };

  useEffect(() => {
    if (mode !== 'single') return;
    const onPending = (pending: { description?: string } | null) => {
      if (!pending?.description) return;
      if (analysis.fit) {
        analysis.reset();
        setTab('fit');
      }
    };
    void loadPendingSelectionJd().then(onPending);
    return watchPendingSelectionJd(onPending);
  }, [analysis.fit, analysis.reset, mode]);

  useEffect(() => {
    if (mode !== 'batch') return;
    const onPending = (pending: { title?: string; company?: string; description?: string } | null) => {
      if (!pending?.description) return;
      screening.add(
        { title: pending.title ?? '', company: pending.company ?? '', description: pending.description },
        'selection',
      );
      void clearPendingSelectionJd();
    };
    void loadPendingSelectionJd().then(onPending);
    return watchPendingSelectionJd(onPending);
  }, [mode, screening.add]);

  if (loading || !modeReady || !screening.loaded) {
    return (
      <div className="flex h-40 items-center justify-center text-ink-400">
        <Spinner />
      </div>
    );
  }

  if (!isConfigured(settings)) return <SetupGate reason="no-key" />;
  if (profile.experiences.length === 0) return <SetupGate reason="no-profile" />;

  const showResults = analysis.fit !== null;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 border-b border-ink-200 bg-ink-50/95 backdrop-blur dark:border-ink-800 dark:bg-ink-950/95">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="min-w-0">
            <h1 className="truncate text-[13px] font-semibold">
              {analysis.posting ? analysis.posting.title : 'RoleReady'}
            </h1>
            {analysis.posting ? (
              <p className="truncate text-[11px] text-ink-400">{analysis.posting.company}</p>
            ) : null}
          </div>
          <div className="flex shrink-0 gap-1">
            <Button size="sm" variant={mode === 'batch' ? 'primary' : 'ghost'} onClick={() => chooseMode('batch')}>
              批量
            </Button>
            <Button size="sm" variant={mode === 'single' ? 'primary' : 'ghost'} onClick={() => chooseMode('single')}>
              单个
            </Button>
            {showResults && mode === 'single' ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  void analysis.copyBrief();
                }}
              >
                复制准备稿
              </Button>
            ) : null}
            {showResults && mode === 'single' ? (
              <Button size="sm" variant="ghost" onClick={analysis.reset}>
                换一个岗位
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => chrome.runtime.openOptionsPage()}>
              设置
            </Button>
          </div>
        </div>
        {showResults && mode === 'single' ? (
          <Tabs
            tabs={[
              { id: 'fit', label: '诊断' },
              { id: 'rewrite', label: '改简历' },
              { id: 'prep', label: '面试题' },
              { id: 'cram', label: '突击' },
              { id: 'mock', label: '模拟' },
            ]}
            value={tab}
            onChange={setTab}
          />
        ) : null}
      </header>

      <main className="flex-1 space-y-3 px-3 py-3">
        {settings.demoMode ? (
          <Callout tone="warn" title="演示模式">
            当前结果由规则生成，不会请求任何模型接口。在设置里关掉演示模式并填入 API Key 后才是真实分析。
          </Callout>
        ) : null}

        {mode === 'single' && analysis.restored && showResults ? (
          <Callout tone="neutral" title="已恢复上次分析">
            侧边栏关掉也不会丢。点「换一个岗位」开始新的。
          </Callout>
        ) : null}

        {mode === 'single' && analysis.error ? (
          <Callout tone="bad" title="出错了">
            <p>{analysis.error}</p>
            <div className="mt-2 flex gap-2">
              {analysis.errorKind === 'invalid_credentials' || analysis.errorKind === 'missing_credentials' ? (
                <Button size="sm" variant="secondary" onClick={() => chrome.runtime.openOptionsPage()}>
                  去设置
                </Button>
              ) : null}
              {analysis.errorKind === 'rate_limited' ||
              analysis.errorKind === 'timeout' ||
              analysis.errorKind === 'schema_mismatch' ||
              analysis.errorKind === 'unknown' ? (
                <Button size="sm" variant="secondary" onClick={() => analysis.retryLast()}>
                  重试
                </Button>
              ) : null}
            </div>
          </Callout>
        ) : null}

        {mode === 'batch' ? (
          <ScreeningPanel
            candidates={screening.candidates}
            limit={screening.inbox.limit}
            busy={screening.busy}
            notice={screening.notice}
            resumable={screening.resumable}
            pendingCount={screening.inbox.queue.pendingIds.length}
            inputTokens={screening.inbox.queue.inputTokens}
            outputTokens={screening.inbox.queue.outputTokens}
            demoMode={settings.demoMode}
            locale={settings.locale}
            onAdd={screening.add}
            onImportBoard={(url) => void screening.importBoard(url)}
            onSemantic={() => void screening.rerankSemantic()}
            canEmbed={
              effectiveMode(settings) === 'byok' &&
              settings.embeddingModel.trim().length > 0 &&
              settings.apiKey.trim().length > 0
            }
            onReviewTop={screening.reviewTop}
            onResume={screening.resume}
            onCancel={screening.cancel}
            onLimit={screening.setLimit}
            onDismiss={screening.dismiss}
            onRestore={screening.restore}
            onForce={screening.forceReview}
            onRemove={screening.remove}
            onRefine={analysis.refineExtract}
            onOpen={(candidate) => {
              if (!candidate.fit) return;
              const stored = screening.inbox.items.find((item) => item.id === candidate.id);
              analysis.openExisting(candidate.posting, candidate.fit, stored?.droppedEvidenceCount ?? 0);
              setTab('fit');
              chooseMode('single');
            }}
          />
        ) : null}

        {mode === 'single' && !showResults ? (
          <JobInput
            busy={analysis.busy === 'diagnose'}
            demoMode={settings.demoMode}
            locale={settings.locale}
            onSubmit={(input) => {
              setTab('fit');
              void analysis.diagnose(input);
            }}
            onCancel={analysis.cancel}
            onRefine={analysis.refineExtract}
          />
        ) : null}

        {mode === 'single' && analysis.fit && tab === 'fit' ? (
          <DiagnosisPanel
            fit={analysis.fit}
            droppedEvidenceCount={analysis.droppedEvidenceCount}
            outcome={analysis.outcome}
            onOutcome={analysis.setOutcome}
          />
        ) : null}

        {mode === 'single' && analysis.fit && tab === 'rewrite' ? (
          <RewriteTab
            rewrite={analysis.rewrite}
            busy={analysis.busy === 'rewrite'}
            onGenerate={() => void analysis.requestRewrites()}
            onAnswer={analysis.answerQuestion}
            onStatus={analysis.setSuggestionStatus}
          />
        ) : null}

        {mode === 'single' && analysis.fit && tab === 'prep' ? (
          <InterviewPrepPanel
            prep={analysis.prep}
            synthesizedCount={analysis.synthesizedLandmines}
            busy={analysis.busy === 'prep'}
            onGenerate={() => void analysis.requestPrep()}
          />
        ) : null}

        {mode === 'single' && analysis.fit && tab === 'cram' ? (
          <CramSheetPanel
            sheet={analysis.cram}
            busy={analysis.busy === 'cram'}
            onGenerate={() => void analysis.requestCram()}
          />
        ) : null}

        {mode === 'single' && analysis.fit && tab === 'mock' ? (
          <MockInterviewPanel
            session={analysis.mock}
            draft={analysis.mockDraft}
            busy={analysis.busy === 'mock' || analysis.busy === 'feedback'}
            onStart={(mode) => void analysis.startMock(mode)}
            onAnswer={(text) => void analysis.answerMock(text)}
            onFinish={() => void analysis.finishMock()}
            onDiscard={() => void analysis.discardMock()}
          />
        ) : null}
      </main>
    </div>
  );
}
