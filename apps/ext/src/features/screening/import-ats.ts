import { parseAtsBoardUrl, parseAtsJobs, type AtsJobDraft } from '@jc/core';

export interface AtsFetchResult {
  ok: boolean;
  status: number;
  text: string;
}

export type AtsLoadResult =
  | { ok: true; providerLabel: string; drafts: AtsJobDraft[]; truncated: boolean }
  | { ok: false; message: string };

const LABEL = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
} as const;

function aborted(error: unknown, signal?: AbortSignal): boolean {
  return signal?.aborted === true || (error instanceof Error && error.name === 'AbortError');
}

/**
 * Fetches one public board the user named.
 * The request URL is the one `parseAtsBoardUrl` built, never the page they pasted.
 */
export async function loadAtsBoard(
  input: string,
  deps: {
    requestPermission: (url: string) => Promise<boolean>;
    fetchText: (url: string, signal?: AbortSignal) => Promise<AtsFetchResult>;
    signal?: AbortSignal;
  },
): Promise<AtsLoadResult> {
  const board = parseAtsBoardUrl(input);
  if (!board) {
    return {
      ok: false,
      message: '认不出这个地址。请粘贴 Greenhouse、Lever 或 Ashby 的公司招聘页。',
    };
  }
  const granted = await deps.requestPermission(board.apiUrl);
  if (!granted) {
    return { ok: false, message: '没有获得访问该招聘平台的权限。' };
  }
  let response: AtsFetchResult;
  try {
    response = await deps.fetchText(board.apiUrl, deps.signal);
  } catch (error) {
    if (aborted(error, deps.signal)) throw error;
    return { ok: false, message: '拉取失败。请检查网络后再试。' };
  }
  if (!response.ok) {
    return {
      ok: false,
      message: `招聘平台返回了错误（HTTP ${response.status}）。请确认公司地址是否正确。`,
    };
  }
  if (response.text.length > 2_000_000) {
    return { ok: false, message: '返回内容过大，没有导入。' };
  }
  let payload: unknown;
  try {
    payload = JSON.parse(response.text) as unknown;
  } catch {
    return { ok: false, message: '招聘平台返回的内容无法识别。' };
  }
  const parsed = parseAtsJobs(board, payload);
  if (parsed.drafts.length === 0) {
    return { ok: false, message: '这家公司当前没有公开的在招职位。' };
  }
  return {
    ok: true,
    providerLabel: LABEL[board.provider],
    drafts: parsed.drafts,
    truncated: parsed.truncated,
  };
}

export function describeImport(input: {
  label: string;
  added: number;
  merged: number;
  truncated: boolean;
  full: boolean;
}): string {
  let message: string;
  if (input.full && input.added === 0 && input.merged === 0) {
    message = '收件箱已满（200 份）。先删掉不看的岗位。';
  } else if (input.added === 0 && input.merged === 0) message = `${input.label} 没有返回可以加入的职位。`;
  else if (input.added === 0) message = `这 ${input.merged} 份都和收件箱里的重复，没有新增。`;
  else {
    message = `从 ${input.label} 加入 ${input.added} 份${input.merged > 0 ? `，合并了 ${input.merged} 份重复` : ''}。`;
  }
  if (input.truncated) message += '列表还有更多，这次只取了前 50 份。';
  if (input.full && input.added > 0) message += '收件箱已满，剩下的没有加入。';
  return message;
}
