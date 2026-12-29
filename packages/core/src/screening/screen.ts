import { profileTextCorpus, type CareerProfile } from '../types/profile.js';
import type { InboxItem, ScreeningCandidate } from '../types/screening.js';
import { hardChecks } from './constraints.js';
import { splitCoverage, techMentions } from './coverage.js';
import { dedupKey } from './dedup.js';
import { parseFacts } from './facts/parse.js';
import { experienceYears } from './facts/years.js';
import {
  bucketFor,
  compareCandidates,
  coverageBand,
  explainCandidate,
  postingQuality,
  reviewQueue,
  yearsSignal,
  type ReasonLocale,
} from './rank.js';
import { roleSignal } from './roles.js';
import { splitSections } from './sections.js';

export interface ScreenInput {
  id: string;
  posting: InboxItem['posting'];
  sources: InboxItem['sources'];
  addedAt: string;
  userOverride?: InboxItem['userOverride'];
  fit?: InboxItem['fit'];
  fitError?: string;
  semanticHits?: number;
  semanticForVersion?: number;
}

/**
 * Rule screening for one batch. No model calls.
 *
 * Job-posting entities are used only to rank. They are not written onto the
 * profile and never become rewrite-whitelist entries.
 */
export function screenCandidates(
  profile: CareerProfile,
  items: readonly ScreenInput[],
  options: { now?: Date; locale?: ReasonLocale } = {},
): ScreeningCandidate[] {
  const now = options.now ?? new Date();
  const locale = options.locale ?? 'zh';
  const allowed = new Set(techMentions(profileTextCorpus(profile).join('\n')).map((mention) => mention.normalized));
  const actualYears = experienceYears(profile, now);

  const screened = items.map((item) => {
    const sections = splitSections(item.posting.description);
    const facts = parseFacts(item.posting, sections);
    const hard = hardChecks(profile, facts);
    const requiredMentions = techMentions(sections.required.map((line) => line.text).join('\n'));
    const required = splitCoverage(requiredMentions, allowed);
    const preferredMentions = techMentions(sections.preferred.map((line) => line.text).join('\n'));
    const preferred = splitCoverage(preferredMentions, allowed);
    const signals = {
      role: roleSignal(item.posting.title, profile.targetRoles),
      required: {
        ...required,
        band: coverageBand(requiredMentions.length, required.covered.length, sections.structure),
      },
      preferred,
      years: yearsSignal(facts.yearsRequired?.min, actualYears),
      quality: postingQuality(item.posting.description, sections),
      semantic: item.semanticForVersion === profile.version ? (item.semanticHits ?? 0) : 0,
    };
    const bucket = bucketFor(hard, signals);
    return {
      id: item.id,
      posting: item.posting,
      sources: item.sources,
      dedupKey: dedupKey(item.posting),
      addedAt: item.addedAt,
      sections,
      facts,
      hard,
      signals,
      bucket,
      reasons: explainCandidate({
        title: item.posting.title,
        targetRoles: profile.targetRoles,
        hard,
        signals,
        yearsRequired: facts.yearsRequired?.min,
        yearsActual: actualYears,
        locale,
      }),
      userOverride: item.userOverride,
      fit: item.fit,
      fitError: item.fitError,
    } satisfies ScreeningCandidate;
  });

  return screened.slice().sort(compareCandidates);
}

export function queueForReview(candidates: readonly ScreeningCandidate[], limit: number): string[] {
  return reviewQueue(candidates, limit);
}

export { compareCandidates };
