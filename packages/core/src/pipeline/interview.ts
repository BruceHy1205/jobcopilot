import type { CareerProfile } from '../types/profile.js';
import type { JobPosting } from '../types/job.js';
import { type InterviewPrep, type JobFitOutput, InterviewPrepOutputSchema } from '../types/analysis.js';
import type { ModelProvider } from '../ports/provider.js';
import { promptCatalog, type PromptLocale } from '../prompts/catalog.js';
import { fillMissingLandmines } from '../validation/assertions.js';
import { generateStructuredRetry } from './retry.js';

export interface InterviewPrepResult {
  prep: InterviewPrep;
  /** Landmines added because the model skipped a high-severity unclosable gap. */
  synthesizedCount: number;
}

export async function prepareInterview(
  deps: { provider: ModelProvider; locale?: PromptLocale; now?: () => Date },
  profile: CareerProfile,
  posting: JobPosting,
  fit: JobFitOutput,
  signal?: AbortSignal,
): Promise<InterviewPrepResult> {
  const prompt = promptCatalog(deps.locale).interviewPrep;
  const { data, modelId } = await generateStructuredRetry(deps.provider, {
    schema: InterviewPrepOutputSchema,
    system: prompt.system,
    user: prompt.buildUser({ profile, posting, fit }),
    tier: 'deep',
    signal,
  });

  const { prep: filled, synthesizedCount } = fillMissingLandmines(data, fit);

  return {
    prep: {
      ...filled,
      meta: {
        profileVersion: profile.version,
        jobPostingId: posting.id,
        modelId,
        promptVersion: prompt.version,
        generatedAt: (deps.now ?? (() => new Date()))().toISOString(),
      },
    },
    synthesizedCount,
  };
}
