import { extractEntities } from '../entities/extract.js';
import type { TechMention } from '../types/screening.js';

export function techMentions(text: string): TechMention[] {
  const seen = new Set<string>();
  const out: TechMention[] = [];
  for (const entity of extractEntities(text)) {
    if (entity.kind !== 'tech' || seen.has(entity.normalized)) continue;
    seen.add(entity.normalized);
    out.push({ raw: entity.raw, normalized: entity.normalized });
  }
  return out;
}

export function splitCoverage(
  required: readonly TechMention[],
  allowed: ReadonlySet<string>,
): { covered: TechMention[]; missing: TechMention[] } {
  const covered: TechMention[] = [];
  const missing: TechMention[] = [];
  for (const mention of required) {
    if (allowed.has(mention.normalized)) covered.push(mention);
    else missing.push(mention);
  }
  return { covered, missing };
}
