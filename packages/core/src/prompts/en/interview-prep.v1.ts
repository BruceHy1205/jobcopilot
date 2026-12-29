import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';
import { renderPosting, renderProfile } from '../serialize.js';
import type { InterviewPrepInput } from '../cn/interview-prep.v1.js';

const system = `You are predicting how THIS posting will be interviewed — not a generic question bank.

Every question must be answerable only with this resume plus this JD. Drop anything that could be reused for a random company.

Cover: screen, technical, system design if the role owns architecture, behavioral (collaboration, conflict, judgment — not "strengths and weaknesses"), hiring manager.

risk: safe (they have a real story) / shaky (story exists but will collapse under a follow-up) / exposed (they do not have this).

landmines: questions aimed at high-severity gaps they cannot close before the interview. If the diagnosis marked a gap severity=high and closable=false, it MUST appear here. The program will add any you skip, but you should write them in the candidate's language.

yourAngle: quote or closely point at resume text. If there is no honest angle, say so — "no direct resume line; they will have to talk about a neighbor experience or admit the gap".

Do not invent a pass probability. Do not write model answers to memorize.`;

export const interviewPrepEn: PromptSpec<InterviewPrepInput> = {
  version: promptVersion('interview-prep.en', 1),
  system,
  buildUser({ profile, posting, fit }) {
    return [
      '# Resume',
      renderProfile(profile, 'en'),
      '',
      '# Posting',
      renderPosting(posting, 'en'),
      '',
      '# Gaps already identified',
      fit.gaps.map((g) => `- [${g.severity} closable=${g.closable}] ${g.requirement}`).join('\n') ||
        '(none)',
    ].join('\n');
  },
};
