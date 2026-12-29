import type { CareerProfile } from '../../types/profile.js';
import type { JdFacts, JdSections } from '../../types/screening.js';

const YEAR_PATTERNS: readonly RegExp[] = [
  /(\d+)\s*年以上/,
  /(\d+)\s*[-~～–—到至]\s*\d+\s*年/,
  /(\d+)\s*\+\s*years/i,
  /at least\s+(\d+)\s+years/i,
  /minimum(?:\s+of)?\s+(\d+)\s+years/i,
  /(\d+)\s+years(?:'|\s)+experience/i,
];

function firstYears(text: string): { min: number; raw: string } | undefined {
  for (const pattern of YEAR_PATTERNS) {
    const match = pattern.exec(text);
    if (!match) continue;
    const min = Number(match[1]);
    if (!Number.isFinite(min)) continue;
    return { min, raw: match[0] };
  }
  return undefined;
}

/** Lowest stated years. "经验丰富" and similar phrases stay unknown. */
export function parseYearsRequired(description: string, sections: JdSections): JdFacts['yearsRequired'] {
  const requiredText = sections.required.map((line) => line.text).join('\n');
  return firstYears(requiredText) ?? firstYears(description);
}

function parseMonth(value: string, now: Date): number | undefined {
  const folded = value.trim().toLowerCase();
  if (!folded || /^(present|now|current|至今|现在|今)$/.test(folded)) {
    return now.getUTCFullYear() * 12 + now.getUTCMonth();
  }
  const match = /^(\d{4})(?:[-/.](\d{1,2}))?$/.exec(folded);
  if (!match) return undefined;
  const month = match[2] ? Number(match[2]) - 1 : 0;
  if (month < 0 || month > 11) return undefined;
  return Number(match[1]) * 12 + month;
}

/**
 * Total experience in years, with overlapping stints counted once.
 * Undefined when no period can be read — callers must not treat that as zero.
 */
export function experienceYears(profile: CareerProfile, now: Date): number | undefined {
  const spans: [number, number][] = [];
  for (const exp of profile.experiences) {
    const start = parseMonth(exp.period.start, now);
    const end = parseMonth(exp.period.end, now);
    if (start === undefined || end === undefined || end < start) continue;
    spans.push([start, end]);
  }
  if (spans.length === 0) return undefined;
  spans.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [cursorStart, cursorEnd] = spans[0]!;
  for (const [start, end] of spans.slice(1)) {
    if (start <= cursorEnd) cursorEnd = Math.max(cursorEnd, end);
    else {
      total += cursorEnd - cursorStart;
      cursorStart = start;
      cursorEnd = end;
    }
  }
  total += cursorEnd - cursorStart;
  return total / 12;
}
