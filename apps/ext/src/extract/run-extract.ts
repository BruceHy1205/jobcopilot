import { peekActiveExtractTab, rememberActiveExtractTab } from './active-tab.js';
import {
  EXTRACT_COPY,
  EXTRACT_MESSAGE,
  classifyExtractUrl,
  clipPageText,
  injectFailed,
  type ExtractFailure,
  type ExtractResponse,
} from './protocol.js';
import { readTabText } from './page-text.js';

const PERMISSION_TIMEOUT_MS = 25_000;
const MESSAGE_TIMEOUT_MS = 15_000;
const QUERY_TIMEOUT_MS = 8_000;

export interface RunExtractDeps {
  requestPermissions?: (permissions: chrome.permissions.Permissions) => Promise<boolean>;
  queryTabs?: (queryInfo: chrome.tabs.QueryInfo) => Promise<Array<{ id?: number; url?: string }>>;
  sendExtract?: (message: { type: typeof EXTRACT_MESSAGE }) => Promise<ExtractResponse | undefined>;
  readPageText?: (tabId: number) => Promise<string | undefined>;
  /** Tab URL already known in this page, so the host prompt can be part of the click. */
  activeTab?: { id?: number; url?: string } | null;
  permissionMs?: number;
  messageMs?: number;
}

/** Origin we still need a gesture-bound prompt for. Cleared once the host grant lands. */
let primedOrigin: string | undefined;

export function resetExtractGestureForTests(): void {
  primedOrigin = undefined;
  rememberActiveExtractTab(null);
}

function hostPermissionDenied(again: boolean): ExtractFailure {
  return {
    ok: false,
    reason: 'permission_denied',
    message: again ? EXTRACT_COPY.hostAgain : EXTRACT_COPY.hostDenied,
  };
}

function originHint(activeUrl: string | undefined): string | undefined {
  if (activeUrl) {
    const classified = classifyExtractUrl(activeUrl);
    return classified.kind === 'ready' ? classified.origin : undefined;
  }
  return primedOrigin;
}

function noteUngranted(tab: { id?: number; url?: string } | undefined, origin: string): void {
  primedOrigin = origin;
  if (tab?.id != null && tab.url) rememberActiveExtractTab({ id: tab.id, url: tab.url });
}

type Settled<T> = { ok: true; value: T } | { ok: false; reason: 'timeout' | 'rejected' };

function settle<T>(promise: Promise<T>, ms: number): Promise<Settled<T>> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, reason: 'timeout' }), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve({ ok: true, value });
      },
      () => {
        clearTimeout(timer);
        resolve({ ok: false, reason: 'rejected' });
      },
    );
  });
}

function isExtractResponse(value: unknown): value is ExtractResponse {
  if (!value || typeof value !== 'object') return false;
  const record = value as { ok?: unknown; message?: unknown; description?: unknown };
  if (record.ok === true) return typeof record.description === 'string';
  if (record.ok === false) return typeof record.message === 'string';
  return false;
}

/**
 * "从当前页提取" from the side panel click.
 *
 * `permissions.request` loses the user gesture inside the service worker
 * (the promise then hangs, or the message port closes). The request has to
 * start synchronously here, on the click, before the first await.
 */
export async function runPageExtract(deps: RunExtractDeps = {}): Promise<ExtractResponse> {
  const request = deps.requestPermissions ?? ((permissions) => chrome.permissions.request(permissions));
  const query = deps.queryTabs ?? ((queryInfo) => chrome.tabs.query(queryInfo));
  const send =
    deps.sendExtract ??
    ((message) => chrome.runtime.sendMessage(message) as Promise<ExtractResponse | undefined>);
  const read = deps.readPageText ?? readTabText;
  const permissionMs = deps.permissionMs ?? PERMISSION_TIMEOUT_MS;
  const messageMs = deps.messageMs ?? MESSAGE_TIMEOUT_MS;
  const hint = originHint(deps.activeTab?.url ?? peekActiveExtractTab()?.url);

  let tabsGrant: Promise<boolean>;
  try {
    tabsGrant = Promise.resolve(
      request(hint ? { permissions: ['tabs'], origins: [hint] } : { permissions: ['tabs'] }),
    );
  } catch {
    return { ok: false, reason: 'permission_denied', message: EXTRACT_COPY.tabsDenied };
  }

  let tabId: number | undefined;
  let mayRead = false;
  try {
    const grantedTabs = await settle(tabsGrant, permissionMs);
    if (!grantedTabs.ok || grantedTabs.value !== true) {
      if (hint) return hostPermissionDenied(!grantedTabs.ok);
      return { ok: false, reason: 'permission_denied', message: EXTRACT_COPY.tabsDenied };
    }

    const queried = await settle(
      Promise.resolve().then(() => query({ active: true, currentWindow: true })),
      QUERY_TIMEOUT_MS,
    );
    const tab = queried.ok ? queried.value[0] : undefined;
    tabId = tab?.id;
    const classified = classifyExtractUrl(tab?.url);
    if (classified.kind === 'failure') {
      if (classified.response.reason === 'blocked_host') primedOrigin = undefined;
      return classified.response;
    }

    if (hint !== classified.origin) {
      let hostGrant: Promise<boolean>;
      try {
        hostGrant = Promise.resolve(request({ origins: [classified.origin] }));
      } catch {
        noteUngranted(tab, classified.origin);
        return hostPermissionDenied(true);
      }
      const grantedHost = await settle(hostGrant, permissionMs);
      if (!grantedHost.ok || grantedHost.value !== true) {
        noteUngranted(tab, classified.origin);
        return hostPermissionDenied(!grantedHost.ok);
      }
    }
    primedOrigin = undefined;
    mayRead = true;

    const sent = await settle(Promise.resolve().then(() => send({ type: EXTRACT_MESSAGE })), messageMs);
    if (sent.ok && isExtractResponse(sent.value) && sent.value.ok) return sent.value;

    const response = sent.ok && isExtractResponse(sent.value) && !sent.value.ok ? sent.value : undefined;
    if (response && response.pageText) return response;
    if (response && response.reason !== 'inject_failed' && response.reason !== 'too_short') return response;

    const pageText = tabId == null ? undefined : await leftover(read, tabId, messageMs);
    if (response?.reason === 'too_short') {
      return pageText ? { ...response, pageText } : response;
    }
    if (response?.reason === 'inject_failed') {
      return pageText
        ? injectFailed(
            response.message.includes('注入') ? EXTRACT_COPY.injectBlockedKept : EXTRACT_COPY.injectMissingKept,
            pageText,
          )
        : response;
    }
    return injectFailed(
      pageText
        ? sent.ok
          ? EXTRACT_COPY.noResponseKept
          : EXTRACT_COPY.workerUnreachableKept
        : sent.ok
          ? EXTRACT_COPY.noResponse
          : EXTRACT_COPY.workerUnreachable,
      pageText,
    );
  } catch {
    const pageText = mayRead && tabId != null ? await leftover(read, tabId, messageMs) : undefined;
    return injectFailed(
      pageText ? EXTRACT_COPY.workerUnreachableKept : EXTRACT_COPY.workerUnreachable,
      pageText,
    );
  }
}

async function leftover(
  read: (tabId: number) => Promise<string | undefined>,
  tabId: number,
  ms: number,
): Promise<string | undefined> {
  const result = await settle(read(tabId), ms);
  if (!result.ok) return undefined;
  return clipPageText(result.value);
}
