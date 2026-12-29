import type { JobPosting } from '../types/job.js';
import {
  MAX_INBOX,
  MAX_REVIEW_LIMIT,
  type InboxItem,
  type ScreeningSource,
} from '../types/screening.js';
import type { AtsJobDraft } from './ats.js';
import { dedupKey, isSamePosting } from './dedup.js';

export function textHash(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Changes when the profile, the model, the prompt, or the posting text changes. */
export function fitCacheKey(
  profileVersion: number,
  posting: Pick<JobPosting, 'title' | 'company' | 'description'>,
  promptVersion: string,
  modelTag: string,
): string {
  const body = textHash([posting.title, posting.company, posting.description].join('\n'));
  return `${profileVersion}:${modelTag}:${promptVersion}:${body}`;
}

export function clampReviewLimit(value: number): number {
  if (!Number.isFinite(value)) return 5;
  return Math.min(MAX_REVIEW_LIMIT, Math.max(1, Math.round(value)));
}

export function manualInboxItem(
  input: { title: string; company: string; description: string },
  source: ScreeningSource,
  now = new Date(),
): InboxItem {
  const posting: JobPosting = {
    id: `job-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    title: input.title.trim() || (source === 'selection' ? '选中的职位描述' : '未填写职位名'),
    company: input.company.trim() || '未填写公司',
    description: input.description.trim(),
    requirements: [],
    extractedAt: now.toISOString(),
    extractionMethod: source === 'extract' ? 'adapter' : 'manual',
  };
  return {
    id: posting.id,
    posting,
    sources: [source],
    addedAt: now.toISOString(),
  };
}

export function atsInboxItem(draft: AtsJobDraft, now = new Date()): InboxItem {
  const posting: JobPosting = {
    id: draft.id,
    title: draft.title,
    company: draft.company,
    location: draft.location,
    employmentType: draft.employmentType,
    salaryRange: draft.salaryRange,
    description: draft.description,
    requirements: [],
    sourceUrl: draft.sourceUrl,
    extractedAt: now.toISOString(),
    extractionMethod: 'adapter',
    adapterId: draft.adapterId,
  };
  return {
    id: posting.id,
    posting,
    sources: ['ats_board'],
    addedAt: now.toISOString(),
  };
}

export interface AddResult {
  items: InboxItem[];
  merged: boolean;
  rejected: 'full' | null;
}

function unionSources(a: readonly ScreeningSource[], b: readonly ScreeningSource[]): ScreeningSource[] {
  return [...new Set([...a, ...b])];
}

/**
 * Appends a posting, or folds it into an existing near-duplicate.
 * At the cap, a new posting is refused; a duplicate still merges.
 */
export function addInboxItem(items: readonly InboxItem[], incoming: InboxItem): AddResult {
  const index = items.findIndex((item) => isSamePosting(item.posting, incoming.posting));
  if (index === -1) {
    if (items.length >= MAX_INBOX) return { items: [...items], merged: false, rejected: 'full' };
    return { items: [...items, incoming], merged: false, rejected: null };
  }
  const current = items[index]!;
  const richer = incoming.posting.description.trim().length > current.posting.description.trim().length;
  const posting = richer ? { ...incoming.posting, id: current.posting.id } : current.posting;
  const changed =
    posting.description !== current.posting.description ||
    posting.title !== current.posting.title ||
    posting.company !== current.posting.company;
  const next: InboxItem = {
    ...current,
    posting,
    sources: unionSources(current.sources, incoming.sources),
    ...(changed ? { fit: undefined, fitCacheKey: undefined, fitError: undefined, droppedEvidenceCount: undefined } : {}),
  };
  const copy = items.slice();
  copy[index] = next;
  return { items: copy, merged: true, rejected: null };
}

export { dedupKey };
