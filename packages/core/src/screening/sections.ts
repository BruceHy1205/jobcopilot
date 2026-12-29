import { DISCARD_LINE_RE, HEADING_RULES, PREFERRED_INLINE_RE, type SectionName } from './headings.js';
import type { JdLine, JdSections } from '../types/screening.js';

interface RawLine {
  text: string;
  start: number;
  end: number;
}

function rawLines(text: string): RawLine[] {
  const out: RawLine[] = [];
  let cursor = 0;
  for (const part of text.split('\n')) {
    out.push({ text: part, start: cursor, end: cursor + part.length });
    cursor += part.length + 1;
  }
  return out;
}

function classifyHeading(line: string): { section: SectionName; rest: string } | null {
  const trimmed = line.trim().replace(/^#{1,6}\s+/, '');
  for (const rule of HEADING_RULES) {
    const match = rule.pattern.exec(trimmed);
    if (!match) continue;
    const rest = trimmed.slice(match[0].length).replace(/^[:：\s\-–—]+/, '').trim();
    const looksLikeHeading = rest.length === 0 || /[:：]/.test(line) || trimmed.length <= 40;
    if (!looksLikeHeading) continue;
    return { section: rule.section, rest };
  }
  return null;
}

function toLine(raw: RawLine): JdLine | null {
  const leading = raw.text.length - raw.text.trimStart().length;
  const text = raw.text.trim();
  if (!text || /^[-*_]{3,}$/.test(text)) return null;
  const start = raw.start + leading;
  return { text, charRange: [start, start + text.length] };
}

/**
 * Splits a posting into requirement / preferred / responsibility / other lines.
 *
 * Headings are a closed list, not a model. A posting with no heading is
 * `unheaded`: callers must not pretend the whole body is a requirement list.
 */
export function splitSections(description: string): JdSections {
  const lines = rawLines(description);
  const headed = lines.some((line) => classifyHeading(line.text) !== null);
  const sections: Record<SectionName, JdLine[]> = {
    required: [],
    preferred: [],
    responsibilities: [],
    other: [],
  };

  if (!headed) {
    for (const raw of lines) {
      const line = toLine(raw);
      if (!line || DISCARD_LINE_RE.test(line.text)) continue;
      sections.other.push(line);
    }
    return { ...sections, structure: 'unheaded' };
  }

  let current: SectionName = 'other';
  for (const raw of lines) {
    const heading = classifyHeading(raw.text);
    if (heading) {
      current = heading.section;
      if (!heading.rest || DISCARD_LINE_RE.test(heading.rest)) continue;
      const line = toLine(raw);
      if (!line) continue;
      const target = PREFERRED_INLINE_RE.test(heading.rest) ? 'preferred' : current;
      sections[target].push({ ...line, text: heading.rest });
      continue;
    }
    const line = toLine(raw);
    if (!line || DISCARD_LINE_RE.test(line.text)) continue;
    const target = PREFERRED_INLINE_RE.test(line.text) ? 'preferred' : current;
    sections[target].push(line);
  }

  return { ...sections, structure: 'headed' };
}
