import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type CareerProfile,
  type InboxItem,
  type JobPosting,
  type ScreeningCandidate,
  type ScreeningInbox,
  type ScreeningSource,
  ModelProviderError,
  addInboxItem,
  annotateSemanticHits,
  atsInboxItem,
  diagnoseJobFit,
  emptyInbox,
  fitCacheKey,
  manualInboxItem,
  promptCatalog,
  queueForReview,
  reviewErrorAction,
  screenCandidates,
  semanticCorpus,
  textHash,
  profileLines,
  clampReviewLimit,
} from '@jc/core';
import type { ProviderSettings } from '../../storage/settings.js';
import { effectiveMode } from '../../storage/settings.js';
import { createProvider } from '../../provider/create.js';
import { requestEndpointPermission } from '../../provider/permissions.js';
import { loadScreeningInbox, saveScreeningInbox } from '../../storage/screening.js';
import { describeImport, loadAtsBoard } from './import-ats.js';
import type { PostingInput } from '../useAnalysis.js';

function modelTag(settings: ProviderSettings): string {
  return effectiveMode(settings) === 'demo' ? 'demo' : settings.models.fast;
}

function cacheKey(settings: ProviderSettings, profile: CareerProfile, posting: JobPosting): string {
  const locale = settings.locale ?? 'zh';
  return fitCacheKey(profile.version, posting, promptCatalog(locale).gapDiagnosis.version, modelTag(settings));
}

function messageOf(error: unknown): string {
  if (error instanceof ModelProviderError) return error.message;
  if (error instanceof Error) return error.message;
  return '出现未知错误。';
}

const vectorCache = new Map<string, number[]>();

function rememberVectors(texts: readonly string[], vectors: readonly (readonly number[])[]): void {
  texts.forEach((text, index) => {
    const vector = vectors[index];
    if (!vector) return;
    if (vectorCache.size > 400) vectorCache.clear();
    vectorCache.set(textHash(text), [...vector]);
  });
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    };
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function diagnoseOnce(
  settings: ProviderSettings,
  profile: CareerProfile,
  posting: JobPosting,
  signal: AbortSignal,
) {
  const locale = settings.locale ?? 'zh';
  const provider = createProvider(settings, { profile, posting });
  try {
    return await diagnoseJobFit({ provider, locale }, profile, posting, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof ModelProviderError && reviewErrorAction(error.kind) === 'retry') {
      await delay(1000, signal);
      return diagnoseJobFit({ provider, locale }, profile, posting, signal);
    }
    throw error;
  }
}

export function useScreening(settings: ProviderSettings, profile: CareerProfile) {
  const [inbox, setInbox] = useState<ScreeningInbox>(emptyInbox());
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const inboxRef = useRef(inbox);
  const abortRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const settingsRef = useRef(settings);
  const profileRef = useRef(profile);
  settingsRef.current = settings;
  profileRef.current = profile;

  const commit = useCallback((next: ScreeningInbox) => {
    inboxRef.current = next;
    setInbox(next);
    void saveScreeningInbox(next);
  }, []);

  useEffect(() => {
    let active = true;
    void loadScreeningInbox().then((value) => {
      if (!active) return;
      inboxRef.current = value;
      setInbox(value);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const locale = settings.locale ?? 'zh';
  const tag = modelTag(settings);
  const promptVersion = promptCatalog(locale).gapDiagnosis.version;

  const candidates = useMemo(() => {
    const items = inbox.items.map((item) => {
      const key = fitCacheKey(profile.version, item.posting, promptVersion, tag);
      const fresh = item.fit !== undefined && item.fitCacheKey === key;
      return {
        ...item,
        fit: fresh ? item.fit : undefined,
        fitError: fresh ? undefined : item.fitError,
      };
    });
    return screenCandidates(profile, items, { locale: locale === 'en' ? 'en' : 'zh' });
  }, [inbox.items, profile, promptVersion, tag, locale]);

  const fresh = useCallback((item: InboxItem) => {
    return item.fit !== undefined && item.fitCacheKey === cacheKey(settingsRef.current, profileRef.current, item.posting);
  }, []);

  const run = useCallback(
    async (ids: string[]) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      busyRef.current = true;
      setBusy(true);
      setNotice(null);
      const pending = ids.filter((id) => {
        const item = inboxRef.current.items.find((candidate) => candidate.id === id);
        return item !== undefined && !fresh(item);
      });
      const claimed = [...pending];
      commit({
        ...inboxRef.current,
        queue: {
          ...inboxRef.current.queue,
          running: true,
          pendingIds: pending,
          stoppedReason: undefined,
        },
      });

      let stopped: string | undefined;
      const workerCount = Math.min(2, Math.max(claimed.length, 1));
      const workers = Array.from({ length: workerCount }, async () => {
        while (!stopped && !controller.signal.aborted) {
          const id = claimed.shift();
          if (!id) return;
          const current = inboxRef.current.items.find((item) => item.id === id);
          if (!current || fresh(current)) {
            commit({
              ...inboxRef.current,
              queue: {
                ...inboxRef.current.queue,
                pendingIds: inboxRef.current.queue.pendingIds.filter((itemId) => itemId !== id),
              },
            });
            continue;
          }
          try {
            const result = await diagnoseOnce(
              settingsRef.current,
              profileRef.current,
              current.posting,
              controller.signal,
            );
            const key = cacheKey(settingsRef.current, profileRef.current, current.posting);
            const latest = inboxRef.current;
            commit({
              ...latest,
              items: latest.items.map((item) =>
                item.id === id
                  ? {
                      ...item,
                      fit: result.fit,
                      fitCacheKey: key,
                      droppedEvidenceCount: result.droppedEvidenceCount,
                      fitError: undefined,
                    }
                  : item,
              ),
              queue: {
                ...latest.queue,
                pendingIds: latest.queue.pendingIds.filter((itemId) => itemId !== id),
                inputTokens: latest.queue.inputTokens + (result.usage?.inputTokens ?? 0),
                outputTokens: latest.queue.outputTokens + (result.usage?.outputTokens ?? 0),
              },
            });
          } catch (error) {
            if (controller.signal.aborted) return;
            if (error instanceof ModelProviderError && reviewErrorAction(error.kind) === 'stop') {
              stopped = messageOf(error);
              return;
            }
            const latest = inboxRef.current;
            commit({
              ...latest,
              items: latest.items.map((item) => (item.id === id ? { ...item, fitError: messageOf(error) } : item)),
              queue: {
                ...latest.queue,
                pendingIds: latest.queue.pendingIds.filter((itemId) => itemId !== id),
              },
            });
          }
        }
      });

      await Promise.all(workers);
      const latest = inboxRef.current;
      commit({
        ...latest,
        queue: {
          ...latest.queue,
          running: false,
          pendingIds: stopped ? latest.queue.pendingIds : controller.signal.aborted ? latest.queue.pendingIds : [],
          stoppedReason: stopped,
        },
      });
      setBusy(false);
      busyRef.current = false;
      if (stopped) setNotice(stopped);
      if (abortRef.current === controller) abortRef.current = null;
    },
    [commit, fresh],
  );

  const add = useCallback(
    (input: PostingInput, source: ScreeningSource) => {
      if (input.description.trim().length < 20) {
        setNotice('内容太少，至少贴上一段职位描述。');
        return;
      }
      const result = addInboxItem(inboxRef.current.items, manualInboxItem(input, source));
      if (result.rejected === 'full') {
        setNotice('收件箱已满（200 份）。先删掉不看的岗位。');
        return;
      }
      commit({ ...inboxRef.current, items: result.items });
      setNotice(result.merged ? '和已有的一份重复，已合并。' : '已加入这一批。');
    },
    [commit],
  );

  const patch = useCallback(
    (id: string, next: Partial<InboxItem>) => {
      commit({
        ...inboxRef.current,
        items: inboxRef.current.items.map((item) => (item.id === id ? { ...item, ...next } : item)),
      });
    },
    [commit],
  );

  const reviewTop = useCallback(() => {
    const view = screenCandidates(
      profileRef.current,
      inboxRef.current.items.map((item) => ({
        ...item,
        fit: fresh(item) ? item.fit : undefined,
      })),
      { locale: (settingsRef.current.locale ?? 'zh') === 'en' ? 'en' : 'zh' },
    );
    const ids = queueForReview(view, inboxRef.current.limit).filter((id) => {
      const item = inboxRef.current.items.find((candidate) => candidate.id === id);
      return item !== undefined && !fresh(item);
    });
    if (ids.length === 0) {
      setNotice('排在前面的已经细看过了。可以调高每批数量，或手动送一份进去。');
      return;
    }
    void run(ids);
  }, [fresh, run]);

  const reviewOne = useCallback(
    (id: string) => {
      const item = inboxRef.current.items.find((candidate) => candidate.id === id);
      if (!item) return;
      if (fresh(item)) {
        setNotice('这份已经细看过了。');
        return;
      }
      void run([id]);
    },
    [fresh, run],
  );

  const resume = useCallback(() => {
    const ids = inboxRef.current.queue.pendingIds;
    if (ids.length === 0) return;
    void run(ids);
  }, [run]);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    busyRef.current = false;
    setBusy(false);
    commit({
      ...inboxRef.current,
      queue: { ...inboxRef.current.queue, running: false },
    });
  }, [commit]);

  const setLimit = useCallback(
    (value: number) => {
      commit({ ...inboxRef.current, limit: clampReviewLimit(value) });
    },
    [commit],
  );

  const remove = useCallback(
    (id: string) => {
      commit({
        ...inboxRef.current,
        items: inboxRef.current.items.filter((item) => item.id !== id),
        queue: {
          ...inboxRef.current.queue,
          pendingIds: inboxRef.current.queue.pendingIds.filter((itemId) => itemId !== id),
        },
      });
    },
    [commit],
  );

  const begin = useCallback((): AbortController | null => {
    if (busyRef.current) {
      setNotice('正在处理上一批，请稍等。');
      return null;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    return controller;
  }, []);

  const finish = useCallback((controller: AbortController) => {
    busyRef.current = false;
    setBusy(false);
    if (abortRef.current === controller) abortRef.current = null;
  }, []);

  const importBoard = useCallback(
    async (rawUrl: string) => {
      const controller = begin();
      if (!controller) return;
      try {
        const loaded = await loadAtsBoard(rawUrl, {
          signal: controller.signal,
          requestPermission: requestEndpointPermission,
          fetchText: async (url, signal) => {
            const response = await fetch(url, { signal, headers: { accept: 'application/json' } });
            return { ok: response.ok, status: response.status, text: await response.text() };
          },
        });
        if (!loaded.ok) {
          setNotice(loaded.message);
          return;
        }
        let items = inboxRef.current.items;
        let added = 0;
        let merged = 0;
        let full = false;
        const now = new Date();
        for (const draft of loaded.drafts) {
          const result = addInboxItem(items, atsInboxItem(draft, now));
          items = result.items;
          if (result.rejected) {
            full = true;
            break;
          }
          if (result.merged) merged += 1;
          else added += 1;
        }
        commit({ ...inboxRef.current, items });
        setNotice(
          describeImport({
            label: loaded.providerLabel,
            added,
            merged,
            truncated: loaded.truncated,
            full,
          }),
        );
      } catch (error) {
        if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
          setNotice('已取消。');
        } else {
          setNotice('拉取失败。请检查网络后再试。');
        }
      } finally {
        finish(controller);
      }
    },
    [begin, commit, finish],
  );

  const rerankSemantic = useCallback(async () => {
    const settingsNow = settingsRef.current;
    const profileNow = profileRef.current;
    if (effectiveMode(settingsNow) !== 'byok' || settingsNow.embeddingModel.trim().length === 0) {
      setNotice('还没有可用的 embedding 模型。在设置里填写模型名后再排；不填也不影响规则排序。');
      return;
    }
    const currentItems = inboxRef.current.items;
    if (currentItems.length === 0) {
      setNotice('收件箱是空的。');
      return;
    }
    const corpus = semanticCorpus(
      profileNow,
      currentItems.map((item) => item.posting.description),
    );
    if (profileLines(profileNow).length === 0) {
      setNotice('档案里还没有经历，没法按语义比较。规则排序不变。');
      return;
    }
    if (!corpus.hasRequirements) {
      setNotice('这些 JD 没有切出任职要求，没法按语义比较。规则排序不变。');
      return;
    }
    const controller = begin();
    if (!controller) return;
    try {
      const granted = await requestEndpointPermission(settingsNow.baseUrl);
      if (!granted) {
        setNotice('没有获得访问模型接口的权限。');
        return;
      }
      const provider = createProvider(settingsNow, { profile: profileNow });
      if (!provider.embed) {
        setNotice('当前的模型接口没有 embedding 方法。规则排序不变。');
        return;
      }
      const missing = corpus.texts.filter((text) => !vectorCache.has(textHash(text)));
      if (missing.length > 0) {
        rememberVectors(missing, await provider.embed(missing, controller.signal));
      }
      const vectors = new Map<string, number[]>();
      for (const text of corpus.texts) {
        const vector = vectorCache.get(textHash(text));
        if (vector) vectors.set(text, vector);
      }
      const nextItems = annotateSemanticHits(profileNow, inboxRef.current.items, vectors);
      commit({ ...inboxRef.current, items: nextItems });
      const close = nextItems.filter((item) => (item.semanticHits ?? 0) > 0).length;
      const tail = corpus.truncated ? '要求太多，这次只比较了前 80 条。' : '';
      setNotice(
        close > 0
          ? `已按语义调整了排序。有 ${close} 份岗位的任职要求在说法上和你的经历接近。这一步不会把岗位标成条件冲突。${tail}`
          : `没有哪条任职要求在说法上接近你的经历，排序保持原样。${tail}`,
      );
    } catch (error) {
      if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
        setNotice('已取消。');
      } else {
        setNotice(messageOf(error));
      }
    } finally {
      finish(controller);
    }
  }, [begin, commit, finish]);

  return {
    loaded,
    inbox,
    candidates,
    busy,
    notice,
    resumable: loaded && !busy && inbox.queue.pendingIds.length > 0,
    add,
    reviewTop,
    reviewOne,
    resume,
    cancel,
    setLimit,
    remove,
    importBoard,
    rerankSemantic,
    dismiss: (id: string) => patch(id, { userOverride: 'dismissed' }),
    restore: (id: string) => patch(id, { userOverride: undefined }),
    forceReview: (id: string) => {
      patch(id, { userOverride: 'force_review' });
      reviewOne(id);
    },
  };
}

export type { ScreeningCandidate };
