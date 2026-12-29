import type { CareerProfile } from '../types/profile.js';
import type { JobPosting } from '../types/job.js';
import {
  type CramSheet,
  type InterviewPrepOutput,
  type JobFitOutput,
  CramSheetOutputSchema,
} from '../types/analysis.js';
import type { ModelProvider } from '../ports/provider.js';
import { promptCatalog, type PromptLocale } from '../prompts/catalog.js';
import { sanitizeCramSheet } from '../validation/assertions.js';
import { generateStructuredRetry } from './retry.js';

export async function generateCramSheet(
  deps: { provider: ModelProvider; locale?: PromptLocale; now?: () => Date },
  profile: CareerProfile,
  posting: JobPosting,
  fit: JobFitOutput,
  prep?: InterviewPrepOutput,
  signal?: AbortSignal,
): Promise<CramSheet> {
  const prompt = promptCatalog(deps.locale).cramSheet;
  const { data, modelId } = await generateStructuredRetry(deps.provider, {
    schema: CramSheetOutputSchema,
    system: prompt.system,
    user: prompt.buildUser({ profile, posting, fit, prep }),
    tier: 'deep',
    signal,
  });

  const sanitized = sanitizeCramSheet(data);

  return {
    ...sanitized,
    meta: {
      profileVersion: profile.version,
      jobPostingId: posting.id,
      modelId,
      promptVersion: prompt.version,
      generatedAt: (deps.now ?? (() => new Date()))().toISOString(),
    },
  };
}
