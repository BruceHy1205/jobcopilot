/** One import. A board can be much larger; the rest waits for the user to come back. */
export const ATS_IMPORT_CAP = 50;

export type AtsProvider = 'greenhouse' | 'lever' | 'ashby';

export interface AtsBoard {
  provider: AtsProvider;
  token: string;
  /** The only URL the extension is allowed to fetch for this import. */
  apiUrl: string;
}

export interface AtsJobDraft {
  id: string;
  title: string;
  company: string;
  location?: string;
  employmentType?: string;
  salaryRange?: string;
  description: string;
  sourceUrl?: string;
  adapterId: 'greenhouse-board' | 'lever-board' | 'ashby-board';
}

const TOKEN_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;

function tokenOf(value: string | null | undefined): string | null {
  if (!value) return null;
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  const token = decoded.trim();
  return TOKEN_RE.test(token) ? token : null;
}

function hostOf(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, '');
}

/**
 * Turns a company careers URL into one documented public board endpoint.
 * Anything that is not Greenhouse, Lever, or Ashby is refused, including LinkedIn.
 */
export function parseAtsBoardUrl(input: string): AtsBoard | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 500) return null;
  let url: URL;
  try {
    url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = hostOf(url);
  const parts = url.pathname
    .split('/')
    .filter(Boolean)
    .map((part) => tokenOf(part))
    .filter((part): part is string => part !== null);

  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io' || host === 'boards-api.greenhouse.io') {
    const fromQuery = tokenOf(url.searchParams.get('for'));
    let token = fromQuery;
    if (!token && host === 'boards-api.greenhouse.io') {
      const raw = url.pathname.split('/').filter(Boolean);
      const index = raw.findIndex((part) => part === 'boards');
      token = index >= 0 ? tokenOf(raw[index + 1]) : null;
    }
    if (!token) {
      const skip = new Set(['embed', 'job_board', 'jobs']);
      token = parts.find((part) => !skip.has(part)) ?? null;
    }
    if (!token) return null;
    return {
      provider: 'greenhouse',
      token,
      apiUrl: `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`,
    };
  }

  if (
    host === 'jobs.lever.co' ||
    host === 'jobs.eu.lever.co' ||
    host === 'api.lever.co' ||
    host === 'api.eu.lever.co'
  ) {
    const skip = new Set(['v0', 'postings']);
    const token = parts.find((part) => !skip.has(part));
    if (!token) return null;
    const apiHost = host.endsWith('eu.lever.co') ? 'api.eu.lever.co' : 'api.lever.co';
    return {
      provider: 'lever',
      token,
      apiUrl: `https://${apiHost}/v0/postings/${encodeURIComponent(token)}?mode=json`,
    };
  }

  if (host === 'jobs.ashbyhq.com' || host === 'api.ashbyhq.com') {
    const raw = url.pathname.split('/').filter(Boolean);
    const boardIndex = raw.findIndex((part) => part === 'job-board');
    const token = boardIndex >= 0 ? tokenOf(raw[boardIndex + 1]) : (parts[0] ?? null);
    if (!token) return null;
    return {
      provider: 'ashby',
      token,
      apiUrl: `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}?includeCompensation=true`,
    };
  }

  return null;
}

export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|ul|ol)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function text(value: unknown, max = 200): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

function httpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function jobId(provider: AtsProvider, token: string, raw: unknown, index: number): string {
  const body =
    typeof raw === 'number' || typeof raw === 'string'
      ? String(raw).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80)
      : '';
  return `${provider}:${token}:${body || index}`;
}

function clipDescription(value: string, fallback: string): string {
  const textValue = value.trim();
  const chosen = textValue || fallback;
  return chosen.length > 20_000 ? chosen.slice(0, 20_000) : chosen;
}

function compensationLine(value: unknown): string | undefined {
  const record = asRecord(value);
  if (!record) return text(value, 200);
  return (
    text(record.scrapeableCompensationSalarySummary, 200) ??
    text(record.compensationTierSummary, 200) ??
    text(record.salarySummary, 200)
  );
}

function take(drafts: AtsJobDraft[]): { drafts: AtsJobDraft[]; truncated: boolean } {
  return {
    drafts: drafts.slice(0, ATS_IMPORT_CAP),
    truncated: drafts.length > ATS_IMPORT_CAP,
  };
}

function greenhouseJobs(token: string, payload: unknown): AtsJobDraft[] {
  const jobs = asRecord(payload)?.jobs;
  if (!Array.isArray(jobs)) return [];
  const drafts: AtsJobDraft[] = [];
  jobs.forEach((job, index) => {
    const record = asRecord(job);
    if (!record) return;
    const title = text(record.title, 200);
    if (!title) return;
    const location = asRecord(record.location);
    drafts.push({
      id: jobId('greenhouse', token, record.id, index),
      title,
      company: token,
      location: text(location?.name, 120),
      description: clipDescription(htmlToText(typeof record.content === 'string' ? record.content : ''), title),
      sourceUrl: httpUrl(record.absolute_url),
      adapterId: 'greenhouse-board',
    });
  });
  return drafts;
}

function leverJobs(token: string, payload: unknown): AtsJobDraft[] {
  if (!Array.isArray(payload)) return [];
  const drafts: AtsJobDraft[] = [];
  payload.forEach((job, index) => {
    const record = asRecord(job);
    if (!record) return;
    const title = text(record.text, 200);
    if (!title) return;
    const categories = asRecord(record.categories);
    const parts: string[] = [];
    if (typeof record.descriptionPlain === 'string') parts.push(record.descriptionPlain);
    else if (typeof record.description === 'string') parts.push(htmlToText(record.description));
    const lists = Array.isArray(record.lists) ? record.lists : [];
    for (const list of lists) {
      const item = asRecord(list);
      if (!item) continue;
      const heading = text(item.text, 80);
      if (heading) parts.push(heading);
      if (typeof item.content === 'string') parts.push(htmlToText(item.content));
    }
    if (record.workplaceType === 'remote') parts.push('Remote');
    drafts.push({
      id: jobId('lever', token, record.id, index),
      title,
      company: token,
      location: text(categories?.location, 120),
      employmentType: text(categories?.commitment, 80),
      description: clipDescription(parts.join('\n'), title),
      sourceUrl: httpUrl(record.hostedUrl),
      adapterId: 'lever-board',
    });
  });
  return drafts;
}

function ashbyJobs(token: string, payload: unknown): AtsJobDraft[] {
  const jobs = asRecord(payload)?.jobs;
  if (!Array.isArray(jobs)) return [];
  const drafts: AtsJobDraft[] = [];
  jobs.forEach((job, index) => {
    const record = asRecord(job);
    if (!record) return;
    const title = text(record.title, 200);
    if (!title) return;
    const plain = typeof record.descriptionPlain === 'string' ? record.descriptionPlain : '';
    const html = typeof record.descriptionHtml === 'string' ? htmlToText(record.descriptionHtml) : '';
    const pay = compensationLine(record.compensation);
    drafts.push({
      id: jobId('ashby', token, record.id, index),
      title,
      company: token,
      location: text(record.location, 120) ?? text(record.locationName, 120),
      employmentType: text(record.employmentType, 80),
      salaryRange: pay,
      description: clipDescription(plain || html, title),
      sourceUrl: httpUrl(record.jobUrl),
      adapterId: 'ashby-board',
    });
  });
  return drafts;
}

export function parseAtsJobs(board: AtsBoard, payload: unknown): { drafts: AtsJobDraft[]; truncated: boolean } {
  if (board.provider === 'greenhouse') return take(greenhouseJobs(board.token, payload));
  if (board.provider === 'lever') return take(leverJobs(board.token, payload));
  return take(ashbyJobs(board.token, payload));
}
