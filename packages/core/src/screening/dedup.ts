import type { JobPosting } from '../types/job.js';

export function normalizeOrgName(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/股份有限公司|有限责任公司|有限公司|公司/g, '')
    .replace(/\b(incorporated|inc|llc|ltd|corp|co)\b\.?/g, '')
    .replace(/[.,]/g, '');
}

export function normalizeTitle(title: string): string {
  return title.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

export function dedupKey(posting: Pick<JobPosting, 'company' | 'title'>): string {
  return `${normalizeOrgName(posting.company)}|${normalizeTitle(posting.title)}`;
}

function shingles(text: string): Set<string> {
  const folded = text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const set = new Set<string>();
  if (folded.length < 3) {
    if (folded.length > 0) set.add(folded);
    return set;
  }
  for (let i = 0; i <= folded.length - 3; i += 1) set.add(folded.slice(i, i + 3));
  return set;
}

/** Character shingles, so Chinese postings compare without a word segmenter. */
export function jaccard(a: string, b: string): number {
  const left = shingles(a);
  const right = shingles(b);
  if (left.size === 0 && right.size === 0) return 1;
  let intersection = 0;
  for (const piece of left) if (right.has(piece)) intersection += 1;
  const union = left.size + right.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Same company and title, and nearly the same body. Same title with a different
 * body (two reqs under one name) stays as two jobs.
 */
export function isSamePosting(
  a: Pick<JobPosting, 'company' | 'title' | 'description'>,
  b: Pick<JobPosting, 'company' | 'title' | 'description'>,
): boolean {
  if (dedupKey(a) !== dedupKey(b)) return false;
  return jaccard(a.description, b.description) >= 0.9;
}
