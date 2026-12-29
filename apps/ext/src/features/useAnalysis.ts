import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type ApplicationStatus,
  type CareerProfile,
  type CramSheet,
  type InterviewPrep,
  type JobFit,
  type JobPosting,
  type MockInterview,
  type MockMode,
  ModelProviderError,
  type RewriteResult,
  type RewriteSuggestion,
  appendTurn,
  diagnoseJobFit,
  finishMockInterview,
  formatAnalysisMarkdown,
  generateCramSheet,
  generateMockFeedback,
  generateRewrites,
  interviewerMessages,
  mergeWeakSpots,
  parseJobPosting,
  prepareInterview,
  recordAnswer,
  shouldEndInterview,
  startMockInterview,
} from '@jc/core';
import type { ProviderSettings } from '../storage/settings.js';
import { createProvider } from '../provider/create.js';
import { saveProfile } from '../storage/profile.js';
import { loadActiveMock, saveActiveMock } from '../storage/mock.js';
import { loadActiveAnalysis, saveActiveAnalysis, type PersistedAnalysis } from '../storage/session.js';
import { reportClientError } from '../telemetry/report.js';

export type Busy =
  | null
  | 'diagnose'
  | 'rewrite'
  | 'prep'
  | 'cram'
  | 'mock'
  | 'feedback';

export interface PostingInput {
  title: string;
  company: string;
  description: string;
}

function toPosting(input: PostingInput): JobPosting {
  return {
    id: `manual-${Date.now()}`,
    title: input.title.trim() || '未填写职位名',
    company: input.company.trim() || '未填写公司',
    description: input.description.trim(),
    requirements: [],
    extractedAt: new Date().toISOString(),
    extractionMethod: 'manual',
  };
}

function messageOf(error: unknown): string {
  if (error instanceof ModelProviderError) return error.message;
  if (error instanceof Error) return error.message;
  return '出现未知错误。';
}

function kindOf(error: unknown): string {
  if (error instanceof ModelProviderError) return error.kind;
  return 'unknown';
}

export interface AnalysisApi {
  busy: Busy;
  error: string | null;
  posting: JobPosting | null;
  fit: JobFit | null;
  rewrite: RewriteResult | null;
  prep: InterviewPrep | null;
  cram: CramSheet | null;
  mock: MockInterview | null;
  mockDraft: string;
  droppedEvidenceCount: number;
  synthesizedLandmines: number;
  diagnose: (input: PostingInput) => Promise<void>;
  openExisting: (posting: JobPosting, fit: JobFit, droppedEvidenceCount?: number) => void;
  requestRewrites: () => Promise<void>;
  requestPrep: () => Promise<void>;
  requestCram: () => Promise<void>;
  startMock: (mode: MockMode) => Promise<void>;
  answerMock: (text: string) => Promise<void>;
  finishMock: () => Promise<void>;
  discardMock: () => Promise<void>;
  answerQuestion: (suggestion: RewriteSuggestion, answer: string) => Promise<void>;
  setSuggestionStatus: (id: string, status: RewriteSuggestion['status']) => void;
  refineExtract: (input: { pageText: string; url?: string; titleHint?: string }) => Promise<{
    title: string;
    company: string;
    description: string;
  } | null>;
  setOutcome: (status: ApplicationStatus) => void;
  retryLast: () => void;
  copyBrief: () => Promise<boolean>;
  cancel: () => void;
  reset: () => void;
  errorKind: string | null;
  outcome: ApplicationStatus;
  restored: boolean;
  briefMarkdown: string;
}

export function useAnalysis(
  settings: ProviderSettings,
  profile: CareerProfile,
  onProfileChange: (profile: CareerProfile) => void,
): AnalysisApi {
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [posting, setPosting] = useState<JobPosting | null>(null);
  const [fit, setFit] = useState<JobFit | null>(null);
  const [rewrite, setRewrite] = useState<RewriteResult | null>(null);
  const [prep, setPrep] = useState<InterviewPrep | null>(null);
  const [cram, setCram] = useState<CramSheet | null>(null);
  const [mock, setMock] = useState<MockInterview | null>(null);
  const [mockDraft, setMockDraft] = useState('');
  const [droppedEvidenceCount, setDropped] = useState(0);
  const [synthesizedLandmines, setSynthesized] = useState(0);
  const [errorKind, setErrorKind] = useState<string | null>(null);
  const [outcome, setOutcomeState] = useState<ApplicationStatus>('saved');
  const [restored, setRestored] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const mockRef = useRef<MockInterview | null>(null);
  const lastInputRef = useRef<PostingInput | null>(null);
  const lastOpRef = useRef<'diagnose' | 'rewrite' | 'prep' | 'cram' | 'refine'>('diagnose');
  const lastRefineRef = useRef<{ pageText: string; url?: string; titleHint?: string } | null>(null);
  const locale = settings.locale ?? 'zh';
  const snapshotRef = useRef({
    posting,
    fit,
    rewrite,
    prep,
    cram,
    droppedEvidenceCount,
    synthesizedLandmines,
    outcome,
  });
  snapshotRef.current = {
    posting,
    fit,
    rewrite,
    prep,
    cram,
    droppedEvidenceCount,
    synthesizedLandmines,
    outcome,
  };

  const fail = (err: unknown) => {
    setError(messageOf(err));
    setErrorKind(kindOf(err));
    reportClientError(err, { locale }, settings.sentryDsn);
  };

  const persistAnalysis = (patch: Partial<PersistedAnalysis>) => {
    const s = snapshotRef.current;
    const nextPosting = patch.posting ?? s.posting;
    const nextFit = patch.fit ?? s.fit;
    if (!nextPosting || !nextFit) {
      void saveActiveAnalysis(null);
      return;
    }
    void saveActiveAnalysis({
      posting: nextPosting,
      fit: nextFit,
      rewrite: patch.rewrite !== undefined ? patch.rewrite : s.rewrite,
      prep: patch.prep !== undefined ? patch.prep : s.prep,
      cram: patch.cram !== undefined ? patch.cram : s.cram,
      droppedEvidenceCount: patch.droppedEvidenceCount ?? s.droppedEvidenceCount,
      synthesizedLandmines: patch.synthesizedLandmines ?? s.synthesizedLandmines,
      outcome: patch.outcome ?? s.outcome,
    });
  };

  const provider = useMemo(
    () => createProvider(settings, { profile, posting, fit }),
    [settings, profile, posting, fit],
  );

  useEffect(() => {
    void loadActiveAnalysis().then((saved) => {
      if (!saved) return;
      setPosting(saved.posting);
      setFit(saved.fit);
      setRewrite(saved.rewrite);
      setPrep(saved.prep);
      setCram(saved.cram);
      setDropped(saved.droppedEvidenceCount);
      setSynthesized(saved.synthesizedLandmines);
      if (saved.outcome) setOutcomeState(saved.outcome);
      setRestored(true);
    });
    void loadActiveMock().then((session) => {
      if (!session) return;
      mockRef.current = session;
      setMock(session);
    });
  }, []);

  const begin = (kind: Busy) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setErrorKind(null);
    setBusy(kind);
    return controller;
  };

  const settle = () => {
    abortRef.current = null;
    setBusy(null);
  };

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(null);
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setBusy(null);
    setError(null);
    setPosting(null);
    setFit(null);
    setRewrite(null);
    setPrep(null);
    setCram(null);
    setMock(null);
    mockRef.current = null;
    setMockDraft('');
    setDropped(0);
    setSynthesized(0);
    setOutcomeState('saved');
    setErrorKind(null);
    setRestored(false);
    void saveActiveMock(null);
    void saveActiveAnalysis(null);
  }, []);

  const openExisting = useCallback((next: JobPosting, nextFit: JobFit, dropped = 0) => {
    abortRef.current?.abort();
    setBusy(null);
    setError(null);
    setErrorKind(null);
    setPosting(next);
    setFit(nextFit);
    setRewrite(null);
    setPrep(null);
    setCram(null);
    setMock(null);
    mockRef.current = null;
    setMockDraft('');
    setDropped(dropped);
    setSynthesized(0);
    setOutcomeState('saved');
    setRestored(false);
    void saveActiveMock(null);
    void saveActiveAnalysis({
      posting: next,
      fit: nextFit,
      rewrite: null,
      prep: null,
      cram: null,
      droppedEvidenceCount: dropped,
      synthesizedLandmines: 0,
      outcome: 'saved',
    });
  }, []);

  const diagnose = useCallback(
    async (input: PostingInput) => {
      lastInputRef.current = input;
      lastOpRef.current = 'diagnose';
      setRestored(false);
      const next = toPosting(input);
      const controller = begin('diagnose');
      setPosting(next);
      setFit(null);
      setRewrite(null);
      setPrep(null);
      setCram(null);
      setMock(null);
      mockRef.current = null;
      setMockDraft('');
      void saveActiveMock(null);
      void saveActiveAnalysis(null);
      try {
        const live = createProvider(settings, { profile, posting: next, fit: null });
        const result = await diagnoseJobFit({ provider: live, locale }, profile, next, controller.signal);
        setFit(result.fit);
        setDropped(result.droppedEvidenceCount);
        setOutcomeState('saved');
        persistAnalysis({
          posting: next,
          fit: result.fit,
          rewrite: null,
          prep: null,
          cram: null,
          droppedEvidenceCount: result.droppedEvidenceCount,
          synthesizedLandmines: 0,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        fail(err);
        setPosting(null);
      } finally {
        settle();
      }
    },
    [profile, settings, locale],
  );

  const requestRewrites = useCallback(async () => {
    if (!posting || !fit) return;
    lastOpRef.current = 'rewrite';
    const controller = begin('rewrite');
    try {
      const result = await generateRewrites({ provider, locale }, profile, posting, fit, controller.signal);
      setRewrite(result);
      persistAnalysis({ rewrite: result });
    } catch (err) {
      if (controller.signal.aborted) return;
      fail(err);
    } finally {
      settle();
    }
  }, [fit, posting, profile, provider, locale]);

  const requestPrep = useCallback(async () => {
    if (!posting || !fit) return;
    lastOpRef.current = 'prep';
    const controller = begin('prep');
    try {
      const result = await prepareInterview({ provider, locale }, profile, posting, fit, controller.signal);
      setPrep(result.prep);
      setSynthesized(result.synthesizedCount);
      persistAnalysis({
        prep: result.prep,
        synthesizedLandmines: result.synthesizedCount,
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      fail(err);
    } finally {
      settle();
    }
  }, [fit, posting, profile, provider, locale]);

  const requestCram = useCallback(async () => {
    if (!posting || !fit) return;
    lastOpRef.current = 'cram';
    const controller = begin('cram');
    try {
      const sheet = await generateCramSheet(
        { provider, locale },
        profile,
        posting,
        fit,
        prep ?? undefined,
        controller.signal,
      );
      setCram(sheet);
      persistAnalysis({ cram: sheet });
    } catch (err) {
      if (controller.signal.aborted) return;
      fail(err);
    } finally {
      settle();
    }
  }, [fit, posting, prep, profile, provider, locale]);

  const persistMock = async (session: MockInterview | null) => {
    mockRef.current = session;
    setMock(session);
    await saveActiveMock(session);
  };

  const streamInterviewer = async (
    session: MockInterview,
    signal: AbortSignal,
    prepForSession: InterviewPrep | null,
  ) => {
    if (!posting || !fit) return session;
    setMockDraft('');
    let text = '';
    const messages = interviewerMessages(
      session,
      profile,
      posting,
      fit,
      prepForSession ?? undefined,
      locale,
    );
    for await (const chunk of provider.streamChat({ messages, tier: 'deep', signal })) {
      text += chunk;
      setMockDraft(text);
    }
    setMockDraft('');
    const next: MockInterview = {
      ...session,
      turns: appendTurn(session.turns, 'interviewer', text.trim(), new Date().toISOString()),
    };
    await persistMock(next);
    return next;
  };

  const finishMock = useCallback(async () => {
    const current = mockRef.current ?? mock;
    if (!current || !posting) return;
    const controller = begin('feedback');
    try {
      const feedback = await generateMockFeedback(
        { provider, locale },
        current,
        profile,
        posting,
        controller.signal,
      );
      const finished = finishMockInterview(current, feedback);
      await persistMock(finished);
      const updated = mergeWeakSpots(profile, feedback.weakSpots);
      if (updated !== profile) {
        await saveProfile(updated);
        onProfileChange(updated);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      fail(err);
    } finally {
      settle();
    }
  }, [mock, onProfileChange, posting, profile, provider, locale]);

  const startMock = useCallback(
    async (mode: MockMode) => {
      if (!posting || !fit) return;
      const controller = begin('mock');
      try {
        let nextPrep = prep;
        if (mode === 'landmine_drill' && !nextPrep) {
          const result = await prepareInterview(
            { provider, locale },
            profile,
            posting,
            fit,
            controller.signal,
          );
          nextPrep = result.prep;
          setPrep(result.prep);
          setSynthesized(result.synthesizedCount);
          persistAnalysis({
            prep: result.prep,
            synthesizedLandmines: result.synthesizedCount,
          });
        }
        const session = startMockInterview(mode, posting.id);
        await persistMock(session);
        await streamInterviewer(session, controller.signal, nextPrep);
      } catch (err) {
        if (controller.signal.aborted) return;
        fail(err);
      } finally {
        settle();
      }
    },
    [fit, posting, prep, profile, provider, locale],
  );

  const answerMock = useCallback(
    async (text: string) => {
      const current = mockRef.current ?? mock;
      if (!current || current.endedAt) return;
      const trimmed = text.trim();
      if (trimmed.length === 0) return;

      const withAnswer: MockInterview = {
        ...current,
        turns: appendTurn(current.turns, 'candidate', trimmed, new Date().toISOString()),
      };
      await persistMock(withAnswer);

      if (shouldEndInterview(withAnswer.turns)) {
        await finishMock();
        return;
      }

      const controller = begin('mock');
      try {
        await streamInterviewer(withAnswer, controller.signal, prep);
      } catch (err) {
        if (controller.signal.aborted) return;
        fail(err);
      } finally {
        settle();
      }
    },
    [finishMock, mock, prep, profile, provider, posting, fit],
  );

  const discardMock = useCallback(async () => {
    abortRef.current?.abort();
    setBusy(null);
    setMockDraft('');
    await persistMock(null);
  }, []);

  const answerQuestion = useCallback(
    async (suggestion: RewriteSuggestion, answer: string) => {
      const updated = recordAnswer(profile, suggestion, answer);
      if (updated === profile) return;
      await saveProfile(updated);
      onProfileChange(updated);
      setRewrite((current) => {
        if (!current) return current;
        const next = {
          ...current,
          suggestions: current.suggestions.map((s) =>
            s.id === suggestion.id ? { ...s, status: 'accepted' as const } : s,
          ),
        };
        persistAnalysis({ rewrite: next });
        return next;
      });
    },
    [onProfileChange, profile],
  );

  const setSuggestionStatus = useCallback((id: string, status: RewriteSuggestion['status']) => {
    setRewrite((current) => {
      if (!current) return current;
      const next = {
        ...current,
        suggestions: current.suggestions.map((s) => (s.id === id ? { ...s, status } : s)),
      };
      persistAnalysis({ rewrite: next });
      return next;
    });
  }, []);

  const setOutcome = useCallback((status: ApplicationStatus) => {
    setOutcomeState(status);
    persistAnalysis({ outcome: status });
  }, []);

  const refineExtract = useCallback(
    async (input: { pageText: string; url?: string; titleHint?: string }) => {
      lastOpRef.current = 'refine';
      lastRefineRef.current = input;
      const controller = begin('diagnose');
      try {
        const live = createProvider(settings, { profile, posting, fit });
        const draft = await parseJobPosting({ provider: live, locale }, input, controller.signal);
        return {
          title: draft.title,
          company: draft.company,
          description: input.pageText,
        };
      } catch (err) {
        if (controller.signal.aborted) return null;
        fail(err);
        return null;
      } finally {
        settle();
      }
    },
    [fit, locale, posting, profile, settings],
  );

  const retryLast = useCallback(() => {
    switch (lastOpRef.current) {
      case 'rewrite':
        void requestRewrites();
        return;
      case 'prep':
        void requestPrep();
        return;
      case 'cram':
        void requestCram();
        return;
      case 'refine':
        if (lastRefineRef.current) void refineExtract(lastRefineRef.current);
        return;
      default: {
        const input = lastInputRef.current;
        if (input) void diagnose(input);
      }
    }
  }, [diagnose, refineExtract, requestCram, requestPrep, requestRewrites]);

  const briefMarkdown = useMemo(() => {
    if (!posting || !fit) return '';
    return formatAnalysisMarkdown({
      posting,
      fit,
      rewrite,
      prep,
      cram,
      outcome,
    });
  }, [posting, fit, rewrite, prep, cram, outcome]);

  const copyBrief = useCallback(async () => {
    if (!briefMarkdown) return false;
    await navigator.clipboard.writeText(briefMarkdown);
    return true;
  }, [briefMarkdown]);

  return {
    busy,
    error,
    posting,
    fit,
    rewrite,
    prep,
    cram,
    mock,
    mockDraft,
    droppedEvidenceCount,
    synthesizedLandmines,
    diagnose,
    openExisting,
    requestRewrites,
    requestPrep,
    requestCram,
    startMock,
    answerMock,
    finishMock,
    discardMock,
    answerQuestion,
    setSuggestionStatus,
    refineExtract,
    setOutcome,
    retryLast,
    copyBrief,
    cancel,
    reset,
    errorKind,
    outcome,
    restored,
    briefMarkdown,
  };
}
