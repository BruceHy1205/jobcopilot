import type { ExtractionOutcome } from '@jc/core';
import { isBlockedExtractionHost } from '@jc/core/adapters';
import { originPatternOf } from '../provider/permissions.js';

/**
 * Side Panel → background: inject a read-only script into the current tab.
 * Blocked on LinkedIn (`isBlockedExtractionHost`) because that path reads DOM.
 */
export const EXTRACT_MESSAGE = 'jc/extract-current-tab' as const;

/** Cap for leftover page text written into the paste box. */
export const PAGE_TEXT_LIMIT = 20_000;

export const EXTRACT_COPY = {
  noTab: '找不到当前标签页。点一下工具栏图标再试，或直接粘贴 JD。',
  unsupportedPage: '当前页不是招聘网站。打开一个职位详情页，或直接粘贴 JD。',
  unsupportedOrigin: '这个地址无法申请读取权限。请手动粘贴 JD。',
  tabsDenied: '没有当前标签页的权限，没法知道你在看哪个岗位。也可以直接把 JD 粘贴进来。',
  hostDenied: '你拒绝了读取这个网站。这是可选的，粘贴 JD 也能完成全部功能。',
  hostAgain: '请再点一次「从当前页提取」，以便授权读取这个网站。也可以直接粘贴 JD。',
  injectMissing: '读取页面失败。请手动粘贴 JD。',
  injectMissingKept: '读取页面失败。已把读到的文字放进输入框，不够就请手动补全。',
  injectBlocked: '无法在这个页面注入读取脚本（可能被站点限制）。请手动粘贴 JD。',
  injectBlockedKept:
    '无法在这个页面注入读取脚本（可能被站点限制）。已把读到的文字放进输入框，不够就请手动补全。',
  noResponse: '后台没有返回提取结果。请手动粘贴 JD。',
  noResponseKept: '后台没有返回提取结果。已把读到的文字放进输入框，不够就请手动补全。',
  workerUnreachable: '无法联系后台脚本。请手动粘贴 JD。',
  workerUnreachableKept: '无法联系后台脚本。已把读到的文字放进输入框，不够就请手动补全。',
  tooShort:
    '这个页面上读不到足够的职位描述。可能是还没打开详情、需要登录，或这个站点还没适配。下面是读到的文字，不够就请手动粘贴。',
} as const;

export type ExtractSuccess = {
  ok: true;
  url: string;
  title: string;
  company: string;
  description: string;
  location?: string;
  salaryRange?: string;
  method: 'adapter' | 'fallback';
  adapterId?: string;
};

export type ExtractFailure = {
  ok: false;
  reason:
    | 'no_tab'
    | 'permission_denied'
    | 'too_short'
    | 'unsupported'
    | 'inject_failed'
    | 'blocked_host';
  message: string;
  pageText?: string;
  title?: string;
  company?: string;
};

export function blockedHostResponse(_url: string): ExtractFailure {
  return {
    ok: false,
    reason: 'blocked_host',
    message:
      '这个站点不允许读取页面（LinkedIn 用户协议禁止扩展读 DOM）。请把职位描述粘贴进来，功能不受影响。',
  };
}

export type ExtractResponse = ExtractSuccess | ExtractFailure;

export function outcomeToResponse(url: string, outcome: ExtractionOutcome): ExtractResponse {
  if (outcome.ok) {
    return {
      ok: true,
      url,
      title: outcome.fields.title,
      company: outcome.fields.company,
      description: outcome.fields.description,
      location: outcome.fields.location,
      salaryRange: outcome.fields.salaryRange,
      method: outcome.method,
      adapterId: outcome.adapterId,
    };
  }
  return {
    ok: false,
    reason: 'too_short',
    message: EXTRACT_COPY.tooShort,
    pageText: clipPageText(outcome.pageText),
    title: outcome.fields.title,
    company: outcome.fields.company,
  };
}

const BROWSER_PAGE_PREFIXES = [
  'chrome:',
  'chrome-extension:',
  'chrome-untrusted:',
  'edge:',
  'about:',
  'devtools:',
  'view-source:',
];

function isBrowserPage(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return BROWSER_PAGE_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

export function clipPageText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\u00a0/g, ' ').trim();
  if (!text) return undefined;
  return text.slice(0, PAGE_TEXT_LIMIT);
}

export function injectFailed(message: string, pageText?: unknown): ExtractFailure {
  const clipped = clipPageText(pageText);
  return {
    ok: false,
    reason: 'inject_failed',
    message,
    ...(clipped ? { pageText: clipped } : {}),
  };
}

export type ExtractClassification =
  | { kind: 'failure'; response: ExtractFailure }
  | { kind: 'ready'; origin: string; url: string };

/**
 * Decides whether the current URL may be read, before any host permission
 * prompt or script injection. LinkedIn is refused here so we never ask for
 * that origin.
 */
export function classifyExtractUrl(url: string | undefined): ExtractClassification {
  if (!url) {
    return {
      kind: 'failure',
      response: { ok: false, reason: 'no_tab', message: EXTRACT_COPY.noTab },
    };
  }
  if (isBrowserPage(url)) {
    return {
      kind: 'failure',
      response: { ok: false, reason: 'unsupported', message: EXTRACT_COPY.unsupportedPage },
    };
  }
  if (isBlockedExtractionHost(url)) {
    return { kind: 'failure', response: blockedHostResponse(url) };
  }
  const origin = originPatternOf(url);
  if (!origin) {
    return {
      kind: 'failure',
      response: { ok: false, reason: 'unsupported', message: EXTRACT_COPY.unsupportedOrigin },
    };
  }
  return { kind: 'ready', origin, url };
}

/**
 * Adapter script missed. Whatever visible text we can still read goes into
 * `pageText` so the paste box is not left empty.
 */
export async function responseAfterInject(input: {
  url: string;
  outcome: ExtractionOutcome | null | undefined;
  scriptInjected: boolean;
  readPageText: () => Promise<string | undefined>;
}): Promise<ExtractResponse> {
  if (input.outcome) return outcomeToResponse(input.url, input.outcome);
  let pageText: string | undefined;
  try {
    pageText = clipPageText(await input.readPageText());
  } catch {
    pageText = undefined;
  }
  return injectFailed(
    pageText
      ? input.scriptInjected
        ? EXTRACT_COPY.injectMissingKept
        : EXTRACT_COPY.injectBlockedKept
      : input.scriptInjected
        ? EXTRACT_COPY.injectMissing
        : EXTRACT_COPY.injectBlocked,
    pageText,
  );
}
