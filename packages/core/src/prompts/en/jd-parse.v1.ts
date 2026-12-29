import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';
import type { JdParseInput } from '../cn/jd-parse.v1.js';

const system = `You are structuring visible text from a job posting page.

Rules:
- Use only the provided text. Do not invent a company bio, salary, or requirements.
- If title or company is unclear, pick a short conservative value. Do not fabricate a legal entity name.
- Keep responsibilities and requirements in description; strip navigation, cookies, and share chrome.
- requirements is a list copied from the text. Empty array if the posting is a blob.
- Never output a numeric match score.`;

export const jdParseEn: PromptSpec<JdParseInput> = {
  version: promptVersion('jd-parse.en', 1),
  system,
  buildUser({ pageText, url, titleHint }) {
    return [
      url ? `URL: ${url}` : '',
      titleHint ? `Document title: ${titleHint}` : '',
      '',
      '# Visible text',
      pageText.slice(0, 12_000),
    ].join('\n');
  },
};
