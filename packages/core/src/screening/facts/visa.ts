import type { JdFacts } from '../../types/screening.js';

const SPONSOR_RE =
  /visa sponsorship (?:is )?available|will sponsor|sponsorship available|提供工签|可提供签证|签证担保|可担保工签/i;
const NO_SPONSOR_RE =
  /unable to sponsor|cannot sponsor|can't sponsor|no visa sponsorship|not able to sponsor|must be authorized to work|不提供签证|无法担保|不担保工签|不提供工作签证/i;

function lineOf(text: string, pattern: RegExp): string | undefined {
  for (const line of text.split('\n')) {
    if (pattern.test(line)) return line.trim();
  }
  return pattern.exec(text)?.[0];
}

/** Both signals at once is a contradiction, so it stays unknown. */
export function parseVisa(text: string): JdFacts['visa'] {
  const sponsors = SPONSOR_RE.test(text);
  const refused = NO_SPONSOR_RE.test(text);
  if (sponsors === refused) return { value: 'unknown' };
  if (sponsors) return { value: 'sponsors', evidence: lineOf(text, SPONSOR_RE) };
  return { value: 'no_sponsorship', evidence: lineOf(text, NO_SPONSOR_RE) };
}
