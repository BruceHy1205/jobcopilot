import type { CareerProfile } from '../types/profile.js';
import { profileTextCorpus } from '../types/profile.js';
import type { RewriteSuggestionOutput } from '../types/analysis.js';
import { type Entity, entityKey, extractEntities, extractEntitySet } from '../entities/index.js';

/**
 * Everything the validator is allowed to see.
 *
 * The job posting is deliberately absent, and that absence is the whole point: a
 * posting asking for Kubernetes is not evidence the candidate knows Kubernetes, so
 * admitting posting entities to the whitelist would license a model to copy job
 * requirements straight into someone's resume. Keeping it out of the type makes the
 * mistake impossible to make by accident.
 */
export interface ValidationContext {
  profile: CareerProfile;
}

export type DiscardReason =
  /** `original` could not be located in the resume. */
  | 'anchor_not_found'
  /** A number appeared that the resume never claimed. Never retried. */
  | 'fabricated_metric'
  /** Retry budget exhausted with unfounded entities still present. */
  | 'unfounded_entities'
  /** Structurally invalid for its kind (e.g. rewrite without `proposed`). */
  | 'malformed';

export type Verdict =
  | { outcome: 'pass'; targetRef: string }
  | { outcome: 'retry'; violations: Entity[] }
  | { outcome: 'discard'; reason: DiscardReason; violations: Entity[] };

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export interface AnchorMatch {
  experienceId: string;
  /** True when the anchor was found somewhere other than the claimed targetRef. */
  corrected: boolean;
}

/**
 * Locates `original` in the resume.
 *
 * Whitespace is collapsed before comparison — models reflow line breaks constantly,
 * and rejecting on that alone would discard almost everything — but the wording
 * itself must match exactly. Fuzzy matching is not an option here: the anchor is
 * what proves we are editing text the user actually wrote.
 */
export function findAnchor(
  profile: CareerProfile,
  original: string,
  claimedRef?: string,
): AnchorMatch | null {
  const needle = collapseWhitespace(original);
  if (needle.length === 0) return null;

  const claimed = profile.experiences.find((e) => e.id === claimedRef);
  if (claimed && collapseWhitespace(claimed.originalText).includes(needle)) {
    return { experienceId: claimed.id, corrected: false };
  }

  // Models routinely mislabel which experience a quote came from. The quote itself
  // is the load-bearing part, so recover the reference instead of dropping a
  // suggestion that is otherwise grounded.
  for (const experience of profile.experiences) {
    if (collapseWhitespace(experience.originalText).includes(needle)) {
      return { experienceId: experience.id, corrected: true };
    }
  }

  return null;
}

/**
 * Builds the set of entities a rewrite is permitted to mention.
 *
 * Sources: the quoted original, everything else in the profile (so a suggestion may
 * surface a skill the user listed elsewhere), and answers the user gave to
 * `ask_user` questions. Nothing else.
 */
export function buildWhitelist(profile: CareerProfile, original: string): Set<string> {
  return extractEntitySet([original, ...profileTextCorpus(profile)]);
}

export interface ValidateOptions {
  /** Zero on the first pass; 1+ after a retry. Metric violations ignore this. */
  attempt?: number;
  /** How many retries the caller is willing to spend. */
  maxRetries?: number;
}

/**
 * Runs the full check for one suggestion: anchor, whitelist, difference, verdict.
 *
 * This is the second of three defences (prompt constraints, this function, the diff
 * UI). It is pure and cheap, so it is the one that gets near-total test coverage —
 * see rewrite.test.ts.
 */
export function validateRewrite(
  suggestion: RewriteSuggestionOutput,
  ctx: ValidationContext,
  options: ValidateOptions = {},
): Verdict {
  const { attempt = 0, maxRetries = 1 } = options;

  const anchor = findAnchor(ctx.profile, suggestion.original, suggestion.targetRef);
  if (!anchor) {
    return { outcome: 'discard', reason: 'anchor_not_found', violations: [] };
  }

  if (suggestion.kind === 'ask_user') {
    const question = suggestion.question?.trim() ?? '';
    if (question.length === 0) {
      return { outcome: 'discard', reason: 'malformed', violations: [] };
    }
    // Questions never assert facts, so there is nothing to ground.
    return { outcome: 'pass', targetRef: anchor.experienceId };
  }

  if (suggestion.kind === 'reorder') {
    return { outcome: 'pass', targetRef: anchor.experienceId };
  }

  const proposed = suggestion.proposed?.trim() ?? '';
  if (proposed.length === 0) {
    return { outcome: 'discard', reason: 'malformed', violations: [] };
  }

  const allowed = buildWhitelist(ctx.profile, suggestion.original);
  const violations = extractEntities(proposed).filter((e) => !allowed.has(entityKey(e)));

  if (violations.length === 0) {
    return { outcome: 'pass', targetRef: anchor.experienceId };
  }

  // Invented numbers are the most damaging fabrication and the easiest to get
  // caught on in an interview, so they are terminal rather than retryable.
  const metricViolations = violations.filter((e) => e.kind === 'metric');
  if (metricViolations.length > 0) {
    return { outcome: 'discard', reason: 'fabricated_metric', violations: metricViolations };
  }

  if (attempt < maxRetries) {
    return { outcome: 'retry', violations };
  }

  return { outcome: 'discard', reason: 'unfounded_entities', violations };
}

/** Human-readable feedback fed back to the model on a retry. */
export function describeViolations(violations: readonly Entity[]): string {
  return violations.map((v) => `"${v.raw}" (${v.kind})`).join(', ');
}
