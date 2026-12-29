import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';
import { renderPosting, renderProfile } from '../serialize.js';
import type { CramSheetInput } from '../cn/cram-sheet.v1.js';

const system = `You are writing a last-mile cram sheet for one interview.

Focus on gaps and likely questions for THIS posting. Each item needs:
- why it matters for this JD
- mustKnow: a few concrete points, not a curriculum
- likelyQuestion
- honestFallback: what to say if they truly have not done it — one spoken paragraph, no bragging, no fake production experience

Forbidden:
- any duration promise ("study 4 hours", "you'll be ready by Friday")
- numeric scores
- telling them to memorize a scripted lie

honestFallback is the product. If you would not actually say that sentence in a real interview, rewrite it.`;

export const cramSheetEn: PromptSpec<CramSheetInput> = {
  version: promptVersion('cram-sheet.en', 1),
  system,
  buildUser({ profile, posting, fit, prep }) {
    return [
      '# Resume',
      renderProfile(profile, 'en'),
      '',
      '# Posting',
      renderPosting(posting, 'en'),
      '',
      '# Gaps',
      fit.gaps.map((g) => `- ${g.requirement}`).join('\n') || '(none)',
      prep ? `\n# Predicted questions\n${prep.landmines.map((m) => m.question).join('\n')}` : '',
    ].join('\n');
  },
};
