import { z } from 'zod';
import { JobFitSchema } from './analysis.js';
import { JobPostingSchema } from './job.js';

export const ScreeningSourceSchema = z.enum(['paste', 'selection', 'extract', 'ats_board']);
export type ScreeningSource = z.infer<typeof ScreeningSourceSchema>;

export const JdLineSchema = z.object({
  text: z.string(),
  charRange: z.tuple([z.number().int(), z.number().int()]),
});
export type JdLine = z.infer<typeof JdLineSchema>;

export const JdSectionsSchema = z.object({
  required: z.array(JdLineSchema),
  preferred: z.array(JdLineSchema),
  responsibilities: z.array(JdLineSchema),
  other: z.array(JdLineSchema),
  /** No recognised heading: every line is `other`, and coverage is unknown. */
  structure: z.enum(['headed', 'unheaded']),
});
export type JdSections = z.infer<typeof JdSectionsSchema>;

export const WorkModeSchema = z.enum(['remote', 'hybrid', 'onsite', 'unknown']);
export type WorkMode = z.infer<typeof WorkModeSchema>;

export const JdFactsSchema = z.object({
  workMode: z.object({
    value: WorkModeSchema,
    evidence: z.string().optional(),
  }),
  locations: z.array(z.object({ raw: z.string(), normalized: z.string() })),
  salary: z
    .object({
      min: z.number().optional(),
      max: z.number().optional(),
      currency: z.enum(['CNY', 'USD', 'EUR', 'GBP', 'other']),
      /** Always normalised to a yearly amount. `months` records a CN monthly package. */
      period: z.literal('year'),
      months: z.number().optional(),
      raw: z.string(),
    })
    .optional(),
  yearsRequired: z.object({ min: z.number(), raw: z.string() }).optional(),
  visa: z.object({
    value: z.enum(['sponsors', 'no_sponsorship', 'unknown']),
    evidence: z.string().optional(),
  }),
});
export type JdFacts = z.infer<typeof JdFactsSchema>;

export const HardStatusSchema = z.enum(['pass', 'unknown', 'conflict']);
export type HardStatus = z.infer<typeof HardStatusSchema>;

export const HardCheckSchema = z.object({
  constraint: z.enum(['location', 'remote', 'salary', 'visa']),
  status: HardStatusSchema,
  jdEvidence: z.string().optional(),
  profileValue: z.string().optional(),
});
export type HardCheck = z.infer<typeof HardCheckSchema>;

export const TechMentionSchema = z.object({
  raw: z.string(),
  normalized: z.string(),
});
export type TechMention = z.infer<typeof TechMentionSchema>;

export const CoverageBandSchema = z.enum(['all', 'most', 'some', 'none', 'unknown']);
export type CoverageBand = z.infer<typeof CoverageBandSchema>;

export const RankSignalsSchema = z.object({
  role: z.enum(['match', 'adjacent', 'mismatch', 'unknown']),
  required: z.object({
    covered: z.array(TechMentionSchema),
    missing: z.array(TechMentionSchema),
    band: CoverageBandSchema,
  }),
  preferred: z.object({
    covered: z.array(TechMentionSchema),
    missing: z.array(TechMentionSchema),
  }),
  years: z.enum(['ok', 'below', 'unknown']),
  quality: z.enum(['ok', 'thin']),
  /**
   * Requirement lines whose wording sits close to the profile.
   * Sort-only. Zero when the user has not run semantic ranking, or the profile version changed.
   */
  semantic: z.number().int().nonnegative().default(0),
});
export type RankSignals = z.infer<typeof RankSignalsSchema>;

export const ScreeningBucketSchema = z.enum([
  'conflict',
  'prioritize',
  'maybe',
  'unlikely',
  'unclear',
]);
export type ScreeningBucket = z.infer<typeof ScreeningBucketSchema>;

export const UserOverrideSchema = z.enum(['force_review', 'dismissed']);
export type UserOverride = z.infer<typeof UserOverrideSchema>;

export const ScreeningCandidateSchema = z.object({
  id: z.string(),
  posting: JobPostingSchema,
  sources: z.array(ScreeningSourceSchema),
  dedupKey: z.string(),
  addedAt: z.string(),
  sections: JdSectionsSchema,
  facts: JdFactsSchema,
  hard: z.array(HardCheckSchema),
  signals: RankSignalsSchema,
  bucket: ScreeningBucketSchema,
  /** Plain-language reasons. Never a numeric match score. */
  reasons: z.array(z.string()),
  userOverride: UserOverrideSchema.optional(),
  fit: JobFitSchema.optional(),
  fitError: z.string().optional(),
});
export type ScreeningCandidate = z.infer<typeof ScreeningCandidateSchema>;

/** What the extension persists. Derived fields are recomputed on read. */
export const InboxItemSchema = z.object({
  id: z.string(),
  posting: JobPostingSchema,
  sources: z.array(ScreeningSourceSchema).min(1),
  addedAt: z.string(),
  userOverride: UserOverrideSchema.optional(),
  fit: JobFitSchema.optional(),
  fitCacheKey: z.string().optional(),
  droppedEvidenceCount: z.number().int().nonnegative().optional(),
  fitError: z.string().optional(),
  /** Sort-only. Ignored unless `semanticForVersion` equals the current profile version. */
  semanticHits: z.number().int().nonnegative().optional(),
  semanticForVersion: z.number().int().nonnegative().optional(),
});
export type InboxItem = z.infer<typeof InboxItemSchema>;

export const DEFAULT_REVIEW_LIMIT = 5;
export const MAX_REVIEW_LIMIT = 20;
export const MAX_INBOX = 200;

export const ScreeningInboxSchema = z.object({
  limit: z.number().int().min(1).max(MAX_REVIEW_LIMIT),
  items: z.array(InboxItemSchema).max(MAX_INBOX),
  queue: z.object({
    running: z.boolean(),
    pendingIds: z.array(z.string()),
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    stoppedReason: z.string().optional(),
  }),
});
export type ScreeningInbox = z.infer<typeof ScreeningInboxSchema>;

export function emptyInbox(): ScreeningInbox {
  return {
    limit: DEFAULT_REVIEW_LIMIT,
    items: [],
    queue: { running: false, pendingIds: [], inputTokens: 0, outputTokens: 0 },
  };
}
