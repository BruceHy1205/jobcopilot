import { z } from 'zod';

/**
 * A bullet's charRange points into its parent Experience.originalText. Ranges are
 * computed by locating the bullet text inside the original, never supplied by a
 * model — if the text cannot be located, the model altered it and the bullet is
 * rejected. See locateBullets().
 */
export const BulletSchema = z.object({
  id: z.string(),
  text: z.string(),
  charRange: z.tuple([z.number().int(), z.number().int()]),
});
export type Bullet = z.infer<typeof BulletSchema>;

export const ExperienceSchema = z.object({
  id: z.string(),
  company: z.string(),
  role: z.string(),
  period: z.object({
    start: z.string(),
    end: z.string(),
  }),
  /** Verbatim text from the user's resume. Never rewritten in place. */
  originalText: z.string(),
  bullets: z.array(BulletSchema),
});
export type Experience = z.infer<typeof ExperienceSchema>;

/**
 * Every skill must trace back to an Experience. Skills without provenance are
 * rejected at parse time — this invariant is what makes the rewrite whitelist in
 * validation/rewrite.ts meaningful.
 */
export const SkillClaimSchema = z.object({
  name: z.string(),
  sourceRefs: z.array(z.string()).min(1),
  selfRated: z.enum(['familiar', 'proficient', 'expert']).optional(),
});
export type SkillClaim = z.infer<typeof SkillClaimSchema>;

export const EducationSchema = z.object({
  school: z.string(),
  degree: z.string(),
  field: z.string().optional(),
  period: z.object({ start: z.string(), end: z.string() }).optional(),
});
export type Education = z.infer<typeof EducationSchema>;

/**
 * Answers to `ask_user` rewrite suggestions. These are the only way new facts
 * enter the entity whitelist: a fact the user typed is a fact the user owns.
 */
export const ConfirmedFactSchema = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string(),
  relatedTo: z.string(),
  confirmedAt: z.string(),
});
export type ConfirmedFact = z.infer<typeof ConfirmedFactSchema>;

export const WeakSpotSchema = z.object({
  topic: z.string(),
  observedAt: z.string(),
  note: z.string(),
});
export type WeakSpot = z.infer<typeof WeakSpotSchema>;

export const SenioritySchema = z.enum(['junior', 'mid', 'senior', 'staff+']);
export type Seniority = z.infer<typeof SenioritySchema>;

export const CareerProfileSchema = z.object({
  /** Bumped on every edit so stale analyses can be detected. */
  version: z.number().int().nonnegative(),
  /** User-supplied. Never inferred by a model. */
  targetRoles: z.array(z.string()),
  seniority: SenioritySchema,
  experiences: z.array(ExperienceSchema),
  skills: z.array(SkillClaimSchema),
  education: z.array(EducationSchema),
  /**
   * Hard filters for batch screening. An omitted field is not a filter: unknown
   * JD facts never count as a conflict. `minSalary` is an annual floor in
   * `salaryCurrency`. `visaSponsorship: true` means the user needs sponsorship.
   */
  constraints: z.object({
    minSalary: z.number().positive().optional(),
    salaryCurrency: z.enum(['CNY', 'USD', 'EUR', 'GBP']).optional(),
    locations: z.array(z.string()).optional(),
    remoteOnly: z.boolean().optional(),
    visaSponsorship: z.boolean().optional(),
  }),
  confirmedFacts: z.array(ConfirmedFactSchema),
  weakSpots: z.array(WeakSpotSchema),
});
export type CareerProfile = z.infer<typeof CareerProfileSchema>;

export function emptyProfile(): CareerProfile {
  return {
    version: 0,
    targetRoles: [],
    seniority: 'mid',
    experiences: [],
    skills: [],
    education: [],
    constraints: {},
    confirmedFacts: [],
    weakSpots: [],
  };
}

/**
 * Collects every piece of text the user has authored or confirmed. This is the
 * provenance base for entity validation — deliberately excludes anything derived
 * from a job posting.
 */
export function profileTextCorpus(profile: CareerProfile): string[] {
  return [
    ...profile.experiences.flatMap((e) => [
      e.originalText,
      e.role,
      e.company,
      // Dates matter: the metric rule reads years as numbers, so omitting periods
      // would flag a rewrite that mentions "2023" as an invented figure.
      `${e.period.start} ${e.period.end}`,
    ]),
    ...profile.skills.map((s) => s.name),
    ...profile.education.flatMap((e) => [
      e.school,
      e.degree,
      e.field ?? '',
      e.period ? `${e.period.start} ${e.period.end}` : '',
    ]),
    ...profile.confirmedFacts.map((f) => f.answer),
  ].filter((s) => s.length > 0);
}
