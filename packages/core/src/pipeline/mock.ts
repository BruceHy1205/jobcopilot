import { nanoid } from 'nanoid';
import type { CareerProfile } from '../types/profile.js';
import type { JobPosting } from '../types/job.js';
import type {
  ChatTurn,
  InterviewPrepOutput,
  JobFitOutput,
  MockFeedbackOutput,
  MockInterview,
  MockMode,
} from '../types/analysis.js';
import { MockFeedbackOutputSchema } from '../types/analysis.js';
import type { ChatMessage, ModelProvider } from '../ports/provider.js';
import { promptCatalog, type PromptLocale } from '../prompts/catalog.js';
import { generateStructuredRetry } from './retry.js';

/**
 * Caps interviewer turns so a session cannot run away with the user's token budget.
 * Follow-ups are the value; past this point they repeat. PRD 7.4 flags mock interviews
 * as the most expensive feature in the product, which is why the cap lives here rather
 * than in the UI.
 */
export const MAX_INTERVIEWER_TURNS = 8;

export function interviewerTurnCount(turns: readonly ChatTurn[]): number {
  return turns.filter((t) => t.role === 'interviewer').length;
}

export function shouldEndInterview(turns: readonly ChatTurn[]): boolean {
  return interviewerTurnCount(turns) >= MAX_INTERVIEWER_TURNS;
}

export function canRequestFeedback(turns: readonly ChatTurn[]): boolean {
  return turns.some((t) => t.role === 'candidate' && t.content.trim().length > 0);
}

export function appendTurn(
  turns: readonly ChatTurn[],
  role: ChatTurn['role'],
  content: string,
  at: string,
): ChatTurn[] {
  return [...turns, { role, content, at }];
}

export function turnsToTranscript(turns: readonly ChatTurn[], locale: PromptLocale = 'zh'): string {
  const interviewer = locale === 'en' ? 'Interviewer' : '面试官';
  const candidate = locale === 'en' ? 'Candidate' : '候选人';
  return turns
    .map((t) => `${t.role === 'interviewer' ? interviewer : candidate}：${t.content}`)
    .join('\n\n');
}

export function turnsToMessages(
  system: string,
  userPreamble: string,
  turns: readonly ChatTurn[],
): ChatMessage[] {
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    { role: 'user', content: userPreamble },
  ];
  for (const turn of turns) {
    messages.push({
      role: turn.role === 'interviewer' ? 'assistant' : 'user',
      content: turn.content,
    });
  }
  return messages;
}

export function startMockInterview(
  mode: MockMode,
  jobPostingId: string,
  now: () => Date = () => new Date(),
): MockInterview {
  return {
    id: nanoid(10),
    mode,
    jobPostingId,
    turns: [],
    startedAt: now().toISOString(),
  };
}

export function interviewerMessages(
  session: Pick<MockInterview, 'mode' | 'turns'>,
  profile: CareerProfile,
  posting: JobPosting,
  fit: JobFitOutput,
  prep?: InterviewPrepOutput,
  locale: PromptLocale = 'zh',
): ChatMessage[] {
  const prompt = promptCatalog(locale).mockInterviewer;
  return turnsToMessages(
    prompt.system,
    prompt.buildUser({ profile, posting, fit, prep, mode: session.mode }),
    session.turns,
  );
}

export async function generateMockFeedback(
  deps: { provider: ModelProvider; locale?: PromptLocale; now?: () => Date },
  session: MockInterview,
  profile: CareerProfile,
  posting: JobPosting,
  signal?: AbortSignal,
): Promise<MockFeedbackOutput> {
  const locale = deps.locale ?? 'zh';
  const prompt = promptCatalog(locale).mockFeedback;
  const { data } = await generateStructuredRetry(deps.provider, {
    schema: MockFeedbackOutputSchema,
    system: prompt.system,
    user: prompt.buildUser({
      profile,
      posting,
      mode: session.mode,
      transcript: turnsToTranscript(session.turns, locale),
    }),
    tier: 'deep',
    signal,
  });
  return data;
}

/**
 * Writes newly observed weak spots back onto the profile.
 *
 * Topics already present are left untouched: the original observation date is the
 * useful one (it tells us this has been a recurring gap), and rewriting the note
 * every session would erase the earlier wording.
 */
export function mergeWeakSpots(
  profile: CareerProfile,
  topics: readonly string[],
  now: () => Date = () => new Date(),
): CareerProfile {
  const existing = new Set(profile.weakSpots.map((w) => w.topic));
  const added = topics
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !existing.has(t))
    .map((topic) => ({
      topic,
      observedAt: now().toISOString(),
      note: '模拟面试中暴露',
    }));
  if (added.length === 0) return profile;
  return {
    ...profile,
    version: profile.version + 1,
    weakSpots: [...profile.weakSpots, ...added],
  };
}

export function finishMockInterview(
  session: MockInterview,
  feedback: MockFeedbackOutput,
  now: () => Date = () => new Date(),
): MockInterview {
  return {
    ...session,
    feedback,
    endedAt: now().toISOString(),
  };
}
