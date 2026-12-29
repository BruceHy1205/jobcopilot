import {
  CJK_TECH_TERMS,
  MAX_TECH_TERM_WORDS,
  TECH_LEXICON,
  normalizeEntity,
} from './lexicon.js';

export type EntityKind = 'metric' | 'tech' | 'proper_noun' | 'version';

export interface Entity {
  kind: EntityKind;
  /** Surface form, kept for showing the user what tripped the check. */
  raw: string;
  /** Comparison key produced by normalizeEntity(). */
  normalized: string;
}

/** Identity used for set operations: same kind and same normalised form. */
export function entityKey(entity: Entity): string {
  return `${entity.kind}:${entity.normalized}`;
}

const VERSION_RE = /\bv?\d+\.\d+(?:\.\d+)?\b/g;

/**
 * Number followed by an optional unit. The unit is part of the comparison key on
 * purpose: "30" and "30%" are different claims, and treating them as equal would
 * let a model turn a count into a percentage improvement unchallenged.
 */
const METRIC_RE =
  /(\d+(?:[.,]\d+)?)\s*(%|percent|百分点|x|倍|ms|毫秒|milliseconds?|s\b|秒|min\b|分钟|hours?\b|小时|days?\b|天|qps|tps|[kmgt]b|万|亿|个|人|次|people|persons?)?/gi;

const CAMEL_CASE_RE = /\b[A-Z][a-z]+(?:[A-Z][a-z0-9]*)+\b/g;
const ALL_CAPS_RE = /\b[A-Z][A-Z0-9]{1,}\b/g;
const TITLE_PHRASE_RE = /\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g;

const WORD_TOKEN_RE = /[A-Za-z0-9+#.]+/g;

interface Span {
  start: number;
  end: number;
}

function overlaps(spans: readonly Span[], start: number, end: number): boolean {
  return spans.some((s) => start < s.end && end > s.start);
}

function collectVersions(text: string, consumed: Span[]): Entity[] {
  const out: Entity[] = [];
  for (const match of text.matchAll(VERSION_RE)) {
    const start = match.index;
    const end = start + match[0].length;
    consumed.push({ start, end });
    out.push({ kind: 'version', raw: match[0], normalized: normalizeEntity(match[0]) });
  }
  return out;
}

function collectMetrics(text: string, consumed: readonly Span[]): Entity[] {
  const out: Entity[] = [];
  for (const match of text.matchAll(METRIC_RE)) {
    const start = match.index;
    const end = start + match[0].length;
    // Version numbers were already claimed; re-reading "3.11" as the quantity 3
    // would produce phantom metrics that never match across texts.
    if (overlaps(consumed, start, end)) continue;

    const numberPart = (match[1] ?? '').replace(/,/g, '');
    if (numberPart.length === 0) continue;
    const unitPart = match[2] ?? '';
    const normalizedUnit = unitPart.length > 0 ? normalizeEntity(unitPart) : '';

    out.push({
      kind: 'metric',
      raw: match[0].trim(),
      normalized: `${numberPart}${normalizedUnit}`,
    });
  }
  return out;
}

function collectLexiconTerms(text: string): Entity[] {
  const out: Entity[] = [];

  // Latin-script terms: scan word n-grams so multi-word entries like "Apache Spark"
  // are matched as a unit rather than as two unrelated words.
  const tokens = [...text.matchAll(WORD_TOKEN_RE)]
    .map((m) => m[0])
    .filter((t) => /[A-Za-z0-9]/.test(t));

  for (let i = 0; i < tokens.length; i += 1) {
    for (let width = Math.min(MAX_TECH_TERM_WORDS, tokens.length - i); width >= 1; width -= 1) {
      const phrase = tokens.slice(i, i + width).join(' ');
      const normalized = normalizeEntity(phrase);
      if (TECH_LEXICON.has(normalized)) {
        out.push({ kind: 'tech', raw: phrase, normalized });
        break; // longest match wins at this position
      }
    }
  }

  // Chinese terms carry no word boundaries, so substring scanning is the only option.
  for (const term of CJK_TECH_TERMS) {
    if (text.includes(term)) {
      out.push({ kind: 'tech', raw: term, normalized: normalizeEntity(term) });
    }
  }

  return out;
}

/**
 * Capitalisation-based heuristics. These exist to catch names the lexicon does not
 * know yet, and they only work on Latin script — Chinese text has no equivalent
 * signal, which is the documented gap in ARCHITECTURE.md 3.4.
 */
function collectProperNouns(text: string): Entity[] {
  const out: Entity[] = [];
  const push = (raw: string) => {
    out.push({ kind: 'proper_noun', raw, normalized: normalizeEntity(raw) });
  };

  for (const match of text.matchAll(CAMEL_CASE_RE)) push(match[0]);
  for (const match of text.matchAll(ALL_CAPS_RE)) push(match[0]);
  for (const match of text.matchAll(TITLE_PHRASE_RE)) push(match[0]);

  return out;
}

/**
 * Extracts every entity the validator knows how to compare.
 *
 * Rules only — no model call. Deciding whether a rewrite introduced a new claim is
 * a set-difference problem, and asking an LLM to check another LLM's output adds
 * latency, cost, and correlated failure modes for no gain in precision.
 */
export function extractEntities(text: string): Entity[] {
  if (text.length === 0) return [];

  const consumed: Span[] = [];
  const entities = [
    ...collectVersions(text, consumed),
    ...collectMetrics(text, consumed),
    ...collectLexiconTerms(text),
    ...collectProperNouns(text),
  ];

  const seen = new Set<string>();
  return entities.filter((entity) => {
    const key = entityKey(entity);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Convenience wrapper for building whitelists out of many source texts. */
export function extractEntitySet(texts: readonly string[]): Set<string> {
  const keys = new Set<string>();
  for (const text of texts) {
    for (const entity of extractEntities(text)) keys.add(entityKey(entity));
  }
  return keys;
}
