import type { CareerProfile } from '../types/profile.js';
import type { InboxItem } from '../types/screening.js';
import { splitSections } from './sections.js';

/** Lines closer than this count as the same idea. The number never reaches the UI. */
export const SEMANTIC_HIT = 0.82;

/** How many requirement lines one click will embed. The rest keep a hit count of zero. */
export const SEMANTIC_LINE_BUDGET = 80;

const MAX_LINE = 400;

function clip(text: string): string {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  return trimmed.length > MAX_LINE ? trimmed.slice(0, MAX_LINE) : trimmed;
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let left = 0;
  let right = 0;
  for (let index = 0; index < length; index += 1) {
    const av = a[index] ?? 0;
    const bv = b[index] ?? 0;
    dot += av * bv;
    left += av * av;
    right += bv * bv;
  }
  if (left === 0 || right === 0) return 0;
  return dot / Math.sqrt(left * right);
}

/** Headed requirement lines only. Unheaded postings have no reliable requirements to compare. */
export function requirementLines(description: string): string[] {
  const sections = splitSections(description);
  if (sections.structure !== 'headed') return [];
  const lines: string[] = [];
  for (const line of sections.required) {
    const text = clip(line.text);
    if (text.length < 2) continue;
    lines.push(text);
    if (lines.length >= 12) break;
  }
  return lines;
}

export function profileLines(profile: CareerProfile): string[] {
  const lines: string[] = [];
  for (const experience of profile.experiences) {
    const original = clip(experience.originalText);
    if (original.length >= 2) lines.push(original);
    for (const bullet of experience.bullets) {
      const text = clip(bullet.text);
      if (text.length >= 2) lines.push(text);
    }
  }
  for (const fact of profile.confirmedFacts) {
    const text = clip(fact.answer);
    if (text.length >= 2) lines.push(text);
  }
  const skills = profile.skills
    .map((skill) => skill.name.trim())
    .filter((name) => name.length > 0)
    .join('、');
  if (skills.length >= 2) lines.push(clip(skills));
  return [...new Set(lines)].slice(0, 40);
}

/**
 * Texts to embed for one click: profile lines first, then requirement lines up to the budget.
 * Callers skip the request when there are no requirement lines.
 */
export function semanticCorpus(
  profile: CareerProfile,
  descriptions: readonly string[],
): { texts: string[]; truncated: boolean; hasRequirements: boolean } {
  const background = profileLines(profile);
  const seen = new Set(background);
  const required: string[] = [];
  for (const description of descriptions) {
    for (const line of requirementLines(description)) {
      if (seen.has(line)) continue;
      seen.add(line);
      required.push(line);
    }
  }
  const kept = required.slice(0, SEMANTIC_LINE_BUDGET);
  return {
    texts: [...background, ...kept],
    truncated: required.length > kept.length,
    hasRequirements: required.length > 0,
  };
}

/** How many requirement lines sit close to some line of the profile. Missing vectors are not hits. */
export function semanticHitCount(
  required: readonly string[],
  background: readonly string[],
  vectors: ReadonlyMap<string, readonly number[]>,
): number {
  let hits = 0;
  for (const line of required) {
    const left = vectors.get(line);
    if (!left) continue;
    let best = 0;
    for (const profileLine of background) {
      const right = vectors.get(profileLine);
      if (!right) continue;
      best = Math.max(best, cosine(left, right));
    }
    if (best >= SEMANTIC_HIT) hits += 1;
  }
  return hits;
}

/**
 * Writes a sort-only hit count onto each inbox item.
 * The count is ignored once `profile.version` changes.
 */
export function annotateSemanticHits(
  profile: CareerProfile,
  items: readonly InboxItem[],
  vectors: ReadonlyMap<string, readonly number[]>,
): InboxItem[] {
  const background = profileLines(profile);
  return items.map((item) => ({
    ...item,
    semanticHits: semanticHitCount(requirementLines(item.posting.description), background, vectors),
    semanticForVersion: profile.version,
  }));
}
