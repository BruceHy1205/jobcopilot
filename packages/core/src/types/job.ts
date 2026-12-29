import { z } from 'zod';

export const ExtractionMethodSchema = z.enum(['adapter', 'fallback', 'llm', 'manual']);
export type ExtractionMethod = z.infer<typeof ExtractionMethodSchema>;

/**
 * Requirement ranges point into JobPosting.description so every claim the product
 * makes about "the job asks for X" can be traced back to the posting text.
 */
export const RequirementSchema = z.object({
  text: z.string(),
  charRange: z.tuple([z.number().int(), z.number().int()]).optional(),
});
export type Requirement = z.infer<typeof RequirementSchema>;

export const JobPostingSchema = z.object({
  id: z.string(),
  title: z.string(),
  company: z.string(),
  location: z.string().optional(),
  employmentType: z.string().optional(),
  salaryRange: z.string().optional(),
  description: z.string(),
  requirements: z.array(RequirementSchema),
  sourceUrl: z.string().optional(),
  extractedAt: z.string(),
  extractionMethod: ExtractionMethodSchema,
  adapterId: z.string().optional(),
});
export type JobPosting = z.infer<typeof JobPostingSchema>;

/** What a model is allowed to produce when parsing a raw posting. */
export const JobPostingDraftSchema = JobPostingSchema.pick({
  title: true,
  company: true,
  location: true,
  employmentType: true,
  salaryRange: true,
}).extend({
  requirements: z.array(z.string()),
});
export type JobPostingDraft = z.infer<typeof JobPostingDraftSchema>;
