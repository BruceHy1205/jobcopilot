import { nanoid } from 'nanoid';
import type { CareerProfile } from '../types/profile.js';
import type { JobPosting } from '../types/job.js';
import {
  type JobFitOutput,
  type RewriteSuggestion,
  type RewriteSuggestionOutput,
  RewriteBatchOutputSchema,
} from '../types/analysis.js';
import type { ModelProvider } from '../ports/provider.js';
import { promptCatalog, type PromptLocale } from '../prompts/catalog.js';
import { type DiscardReason, describeViolations, validateRewrite } from '../validation/rewrite.js';
import type { Entity } from '../entities/index.js';
import { generateStructuredRetry } from './retry.js';

export interface DiscardRecord {
  reason: DiscardReason;
  original: string;
  proposed?: string;
  violations: Entity[];
}

export interface RewriteResult {
  suggestions: RewriteSuggestion[];
  discarded: DiscardRecord[];
  /**
   * Share of generated suggestions that failed validation. Surfaced as a product
   * health metric (PRD 10) — a rising rate means the prompt is drifting toward
   * embellishment, and it is the earliest signal available.
   */
  discardRate: number;
  attempts: number;
}

export interface RewriteDeps {
  provider: ModelProvider;
  locale?: PromptLocale;
  maxRetries?: number;
}

function dedupeKey(s: RewriteSuggestionOutput): string {
  return `${s.kind}::${s.original.trim()}::${(s.proposed ?? s.question ?? '').trim()}`;
}

/**
 * Generates rewrite suggestions and enforces the fabrication rules on every one.
 *
 * Retries are batch-level rather than per-suggestion: the model is told which entities
 * were rejected and asked to regenerate, then everything is re-validated and merged
 * with the survivors of the first pass. Per-suggestion retries would cost one call
 * each for no better outcome, since the model cannot reliably target a single item.
 */
export async function generateRewrites(
  { provider, locale = 'zh', maxRetries = 1 }: RewriteDeps,
  profile: CareerProfile,
  posting: JobPosting,
  fit: JobFitOutput,
  signal?: AbortSignal,
): Promise<RewriteResult> {
  const prompt = promptCatalog(locale).resumeRewrite;
  const accepted = new Map<string, RewriteSuggestion>();
  const discarded: DiscardRecord[] = [];
  let generatedCount = 0;
  let retryFeedback: string | undefined;
  let attempts = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    attempts = attempt + 1;

    const { data } = await generateStructuredRetry(provider, {
      schema: RewriteBatchOutputSchema,
      system: prompt.system,
      user: prompt.buildUser({ profile, posting, fit, retryFeedback }),
      tier: 'deep',
      signal,
    });

    generatedCount += data.suggestions.length;
    const pendingViolations: Entity[] = [];

    for (const suggestion of data.suggestions) {
      const key = dedupeKey(suggestion);
      if (accepted.has(key)) continue;

      const verdict = validateRewrite(suggestion, { profile }, { attempt, maxRetries });

      if (verdict.outcome === 'pass') {
        accepted.set(key, {
          ...suggestion,
          targetRef: verdict.targetRef,
          id: nanoid(10),
          status: 'pending',
        });
        continue;
      }

      if (verdict.outcome === 'discard') {
        discarded.push({
          reason: verdict.reason,
          original: suggestion.original,
          proposed: suggestion.proposed,
          violations: verdict.violations,
        });
        continue;
      }

      pendingViolations.push(...verdict.violations);
    }

    if (pendingViolations.length === 0) break;
    retryFeedback = describeViolations(pendingViolations);
  }

  return {
    suggestions: [...accepted.values()],
    discarded,
    discardRate: generatedCount === 0 ? 0 : discarded.length / generatedCount,
    attempts,
  };
}

/**
 * Turns an answered `ask_user` question into a confirmed fact.
 *
 * This is what closes the loop: once the user supplies the missing detail, its entities
 * become legitimate whitelist members, so the rewrite that was previously impossible
 * becomes possible on the next run. Without this step `ask_user` would be a dead end.
 */
export function recordAnswer(
  profile: CareerProfile,
  suggestion: RewriteSuggestion,
  answer: string,
  now: () => Date = () => new Date(),
): CareerProfile {
  const trimmed = answer.trim();
  if (trimmed.length === 0) return profile;

  return {
    ...profile,
    version: profile.version + 1,
    confirmedFacts: [
      ...profile.confirmedFacts,
      {
        id: nanoid(10),
        question: suggestion.question ?? '',
        answer: trimmed,
        relatedTo: suggestion.targetRef,
        confirmedAt: now().toISOString(),
      },
    ],
  };
}
