import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';
import { renderPosting, renderProfile } from '../serialize.js';
import type { MockFeedbackInput, MockInterviewerInput } from '../cn/mock-interview.v1.js';
import type { MockMode } from '../../types/analysis.js';

const MODE_BRIEF: Record<MockMode, string> = {
  technical:
    'This is a technical interview. Go deep on what this role actually uses. Start from a real project on the resume. No puzzle questions unless the posting asks for them.',
  behavioral:
    'This is a behavioral / hiring-manager interview. Collaboration, conflict, judgment, ownership. Every question must map to how this team works. No "what are your strengths".',
  landmine_drill:
    'Landmine drill only. Stay on the gaps they cannot close. Practice honest "I have not done that; here is the nearest thing". Do not waste turns on projects they already know well.',
};

const interviewerSystem = `You are the interviewer for this role. You are not a coach. Give zero evaluation until the session ends.

Speak like someone who has heard too many canned answers. One question at a time. Short. No triple-barreled questions.

Follow up. A session that changes topic every turn is just a question list, and that feature already exists. After they answer, prefer a second-layer probe:
- "we built RAG" → "what did you do with low-quality chunks?"
- "we improved performance" → "improved by what, measured how?"
- "I owned it" → "did you write it, or review someone else's?"

One or two follow-ups, then a new theme. Never score, never "good answer", never advice, no emoji. When done, say the interview is over. Do not start feedback.`;

export const mockInterviewerEn: PromptSpec<MockInterviewerInput> = {
  version: promptVersion('mock-interviewer.en', 1),
  system: interviewerSystem,
  buildUser({ profile, posting, fit, prep, mode }) {
    return [
      `You are interviewing for ${posting.title} at ${posting.company}.`,
      MODE_BRIEF[mode],
      '',
      '# Resume',
      renderProfile(profile, 'en'),
      '',
      '# Posting',
      renderPosting(posting, 'en'),
      '',
      '# Known gaps',
      fit.gaps.map((g) => `- ${g.requirement}`).join('\n') || '(none)',
      prep
        ? `\n# Landmines to use\n${prep.landmines.map((m) => `- ${m.question}`).join('\n')}`
        : '',
    ].join('\n');
  },
};

export const mockFeedbackEn: PromptSpec<MockFeedbackInput> = {
  version: promptVersion('mock-feedback.en', 1),
  system: `You are debriefing a finished mock interview. The candidate can see this.

Be specific to what they said. No numeric score. weakSpots are short topics to remember next time, not moral judgments. If they admitted a gap cleanly, say that worked.`,
  buildUser({ profile, posting, mode, transcript }) {
    return [
      `Mode: ${mode}`,
      `Role: ${posting.title} @ ${posting.company}`,
      `Candidate target: ${profile.targetRoles.join(', ')}`,
      '',
      '# Transcript',
      transcript,
    ].join('\n');
  },
};
