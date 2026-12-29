import type { CareerProfile } from '../types/profile.js';
import type { InterviewPrepOutput, JobFitOutput } from '../types/analysis.js';

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Checks that every "you match this" claim quotes the resume.
 *
 * PRD 5.1 requires evidence to be verbatim, and the check is mechanical rather than
 * advisory: an alignment the model invented is worse than no alignment at all, since
 * the user may walk into an interview believing a strength they never claimed.
 */
export function ungroundedEvidence(fit: JobFitOutput, profile: CareerProfile): number[] {
  const corpus = collapse(profile.experiences.map((e) => e.originalText).join('\n'));
  const skills = profile.skills.map((s) => collapse(s.name));
  const facts = collapse(profile.confirmedFacts.map((f) => f.answer).join('\n'));

  return fit.aligned
    .map((item, index) => {
      const evidence = collapse(item.evidence);
      if (evidence.length === 0) return index;
      const grounded =
        corpus.includes(evidence) ||
        facts.includes(evidence) ||
        skills.some((skill) => skill.length > 0 && evidence.includes(skill));
      return grounded ? -1 : index;
    })
    .filter((index) => index >= 0);
}

/** Drops alignments that cannot be traced back to the user's own words. */
export function pruneUngroundedEvidence(fit: JobFitOutput, profile: CareerProfile): {
  fit: JobFitOutput;
  droppedCount: number;
} {
  const bad = new Set(ungroundedEvidence(fit, profile));
  if (bad.size === 0) return { fit, droppedCount: 0 };
  return {
    fit: { ...fit, aligned: fit.aligned.filter((_, i) => !bad.has(i)) },
    droppedCount: bad.size,
  };
}

/**
 * The gaps a candidate cannot close before interviewing are exactly the ones they will
 * be asked about, so PRD 5.3 makes landmine coverage mandatory. Enforced here instead
 * of trusted to the model, because this is the part users are most afraid of and the
 * part a model is most likely to soften.
 */
export function uncoveredLandmineGaps(
  prep: Pick<InterviewPrepOutput, 'landmines'>,
  fit: JobFitOutput,
): string[] {
  const mustCover = fit.gaps.filter((g) => g.severity === 'high' && !g.closable);
  if (mustCover.length === 0) return [];

  const haystack = collapse(
    prep.landmines.map((l) => `${l.question} ${l.strategy}`).join('\n'),
  );

  return mustCover
    .map((gap) => gap.requirement)
    .filter((requirement) => {
      const keywords = collapse(requirement)
        .split(' ')
        .filter((w) => w.length >= 2);
      if (keywords.length === 0) return false;
      const hits = keywords.filter((w) => haystack.includes(w)).length;
      // Requirements are phrases, not exact strings, so demand partial overlap
      // rather than a full match.
      return hits / keywords.length < 0.4;
    });
}

/** Synthesises a landmine for a gap the model failed to cover. */
export function synthesizeLandmine(requirement: string): {
  question: string;
  strategy: string;
} {
  return {
    question: `这个岗位要求「${requirement}」，而你目前没有对应的经历，面试官问起来你怎么说？`,
    strategy:
      '先承认没有直接经验，不要绕。然后说明你做过的最接近的事、你理解它要解决什么问题、' +
      '以及你上手的具体路径。诚实加上可信的迁移路径，比含糊带过更有说服力。',
  };
}

export function fillMissingLandmines<T extends { landmines: Array<{ question: string; strategy: string }> }>(
  prep: T,
  fit: JobFitOutput,
): { prep: T; synthesizedCount: number } {
  const missing = uncoveredLandmineGaps(prep, fit);
  if (missing.length === 0) return { prep, synthesizedCount: 0 };
  return {
    prep: {
      ...prep,
      landmines: [...prep.landmines, ...missing.map(synthesizeLandmine)],
    },
    synthesizedCount: missing.length,
  };
}

/**
 * Duration promises cannot be honoured and are the easiest output to mock, so PRD 5.4
 * bans them. Stripped rather than rejected: a cram item is still useful once the
 * "4 hours to learn it" clause is gone.
 */
export const DURATION_PROMISE_RE =
  /(?:预计|大约|大概|只需|只要)?(?:学习|掌握|上手|准备|突击)?\s*\d+(?:\.\d+)?\s*(?:个)?(?:小时|钟头|天|周|分钟)|(?:\d+(?:\.\d+)?\s*(?:hours?|days?|weeks?|minutes?)\s+(?:to\s+)?(?:learn|master|cram))/gi;

export function stripDurationPromises(text: string): string {
  return text
    .replace(DURATION_PROMISE_RE, '')
    .replace(/[，,]{2,}/g, '，')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function sanitizeCramSheet<T extends { items: Array<{
  topic: string;
  whyItMatters: string;
  mustKnow: string[];
  likelyQuestion: string;
  honestFallback: string;
}> }>(sheet: T): T {
  return {
    ...sheet,
    items: sheet.items.map((item) => ({
      ...item,
      whyItMatters: stripDurationPromises(item.whyItMatters),
      mustKnow: item.mustKnow.map(stripDurationPromises).filter((s) => s.length > 0),
      likelyQuestion: stripDurationPromises(item.likelyQuestion),
      honestFallback: stripDurationPromises(item.honestFallback),
    })),
  };
}

/** PRD 5.1: a numeric score that moves on refresh destroys trust. */
export const NUMERIC_SCORE_RE =
  /\b\d{1,3}\s*[/／]\s*100\b|匹配度\s*[:：]?\s*\d+|综合评分\s*[:：]?\s*\d+/;
