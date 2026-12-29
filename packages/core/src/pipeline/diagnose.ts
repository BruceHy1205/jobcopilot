import type { CareerProfile } from '../types/profile.js';
import type { JobPosting } from '../types/job.js';
import { type JobFit, JobFitOutputSchema } from '../types/analysis.js';
import type { ModelProvider } from '../ports/provider.js';
import { promptCatalog, type PromptLocale } from '../prompts/catalog.js';
import { pruneUngroundedEvidence } from '../validation/assertions.js';
import { generateStructuredRetry } from './retry.js';

export interface DiagnoseDeps {
  provider: ModelProvider;
  locale?: PromptLocale;
  now?: () => Date;
}

export interface DiagnoseResult {
  fit: JobFit;
  /** Alignments dropped for quoting text the resume does not contain. */
  droppedEvidenceCount: number;
  /** Present when the provider reports it. Batch review sums this for the user. */
  usage?: { inputTokens?: number; outputTokens?: number };
}

export async function diagnoseJobFit(
  { provider, locale = 'zh', now = () => new Date() }: DiagnoseDeps,
  profile: CareerProfile,
  posting: JobPosting,
  signal?: AbortSignal,
): Promise<DiagnoseResult> {
  const prompt = promptCatalog(locale).gapDiagnosis;
  const { data, modelId, usage } = await generateStructuredRetry(provider, {
    schema: JobFitOutputSchema,
    system: prompt.system,
    user: prompt.buildUser({ profile, posting }),
    tier: 'fast',
    signal,
  });

  const { fit: pruned, droppedCount } = pruneUngroundedEvidence(data, profile);

  return {
    fit: {
      ...pruned,
      meta: {
        profileVersion: profile.version,
        jobPostingId: posting.id,
        modelId,
        promptVersion: prompt.version,
        generatedAt: now().toISOString(),
      },
    },
    droppedEvidenceCount: droppedCount,
    usage,
  };
}
