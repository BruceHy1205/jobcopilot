import { z } from 'zod';

/**
 * Attached by the app, never by a model. promptVersion is not optional: without it
 * a bad output cannot be traced to the prompt that produced it.
 */
export const AnalysisMetaSchema = z.object({
  profileVersion: z.number().int(),
  jobPostingId: z.string(),
  modelId: z.string(),
  promptVersion: z.string(),
  generatedAt: z.string(),
});
export type AnalysisMeta = z.infer<typeof AnalysisMetaSchema>;

// ---------------------------------------------------------------------------
// Gap diagnosis (PRD 5.1)
// ---------------------------------------------------------------------------

/**
 * Four buckets, no numeric score. A model cannot produce a score that stays stable
 * across runs, and a score that moves on refresh destroys trust faster than it
 * builds it. Reasons carry the value; the tier is only a sort key.
 */
export const FitTierSchema = z.enum(['strong', 'worth_applying', 'stretch', 'not_recommended']);
export type FitTier = z.infer<typeof FitTierSchema>;

export const GapSeveritySchema = z.enum(['low', 'medium', 'high']);
export type GapSeverity = z.infer<typeof GapSeveritySchema>;

export const JobFitOutputSchema = z.object({
  tier: FitTierSchema,
  headline: z.string(),
  aligned: z.array(
    z.object({
      requirement: z.string(),
      /** Must quote the resume verbatim. Checked by assertEvidenceGrounded(). */
      evidence: z.string(),
    }),
  ),
  gaps: z.array(
    z.object({
      requirement: z.string(),
      severity: GapSeveritySchema,
      /** Whether the gap can realistically be closed before interviewing. */
      closable: z.boolean(),
    }),
  ),
  /** Things the posting leaves genuinely ambiguous. Honesty beats false precision. */
  unknowns: z.array(z.string()),
  /** Same capability, different vocabulary — the free tier's real payload. */
  terminologyGaps: z.array(z.object({ theirTerm: z.string(), yourTerm: z.string() })),
});
export type JobFitOutput = z.infer<typeof JobFitOutputSchema>;

export const JobFitSchema = JobFitOutputSchema.extend({ meta: AnalysisMetaSchema });
export type JobFit = z.infer<typeof JobFitSchema>;

// ---------------------------------------------------------------------------
// Resume rewrite (PRD 5.2)
// ---------------------------------------------------------------------------

export const RewriteKindSchema = z.enum(['rewrite', 'reorder', 'ask_user']);
export type RewriteKind = z.infer<typeof RewriteKindSchema>;

export const RewriteSuggestionOutputSchema = z.object({
  kind: RewriteKindSchema,
  /** Which Experience this touches. */
  targetRef: z.string(),
  /** Must match the resume verbatim; the anchor check discards anything else. */
  original: z.string(),
  proposed: z.string().optional(),
  /** Present when kind === 'ask_user': what the model needs to know first. */
  question: z.string().optional(),
  rationale: z.string(),
});
export type RewriteSuggestionOutput = z.infer<typeof RewriteSuggestionOutputSchema>;

export const RewriteBatchOutputSchema = z.object({
  suggestions: z.array(RewriteSuggestionOutputSchema),
});
export type RewriteBatchOutput = z.infer<typeof RewriteBatchOutputSchema>;

export const RewriteSuggestionSchema = RewriteSuggestionOutputSchema.extend({
  id: z.string(),
  status: z.enum(['pending', 'accepted', 'rejected']),
});
export type RewriteSuggestion = z.infer<typeof RewriteSuggestionSchema>;

// ---------------------------------------------------------------------------
// Interview prep (PRD 5.3)
// ---------------------------------------------------------------------------

export const RoundTypeSchema = z.enum([
  'screen',
  'technical',
  'system_design',
  'behavioral',
  'hiring_manager',
]);
export type RoundType = z.infer<typeof RoundTypeSchema>;

export const QuestionRiskSchema = z.enum(['safe', 'shaky', 'exposed']);
export type QuestionRisk = z.infer<typeof QuestionRiskSchema>;

export const InterviewPrepOutputSchema = z.object({
  rounds: z.array(
    z.object({
      type: RoundTypeSchema,
      questions: z.array(
        z.object({
          question: z.string(),
          /** Must tie back to a specific line in the posting. */
          why: z.string(),
          /** Which existing experience answers this, quoting the resume. */
          yourAngle: z.string(),
          risk: QuestionRiskSchema,
        }),
      ),
    }),
  ),
  /**
   * The sharp questions the user is actually afraid of. Every high-severity
   * unclosable gap must surface here — enforced by assertLandminesCoverGaps().
   */
  landmines: z.array(z.object({ question: z.string(), strategy: z.string() })),
});
export type InterviewPrepOutput = z.infer<typeof InterviewPrepOutputSchema>;

export const InterviewPrepSchema = InterviewPrepOutputSchema.extend({ meta: AnalysisMetaSchema });
export type InterviewPrep = z.infer<typeof InterviewPrepSchema>;

// ---------------------------------------------------------------------------
// Cram sheet (PRD 5.4)
// ---------------------------------------------------------------------------

export const CramSheetOutputSchema = z.object({
  items: z.array(
    z.object({
      topic: z.string(),
      whyItMatters: z.string(),
      /** The minimum understanding that survives an interview, 3-5 items. */
      mustKnow: z.array(z.string()),
      likelyQuestion: z.string(),
      /**
       * How to answer honestly when you genuinely don't know it. Teaching this
       * beats teaching users to bluff, and it is what they actually need.
       */
      honestFallback: z.string(),
    }),
  ),
});
export type CramSheetOutput = z.infer<typeof CramSheetOutputSchema>;

export const CramSheetSchema = CramSheetOutputSchema.extend({ meta: AnalysisMetaSchema });
export type CramSheet = z.infer<typeof CramSheetSchema>;

// ---------------------------------------------------------------------------
// Mock interview (PRD 5.5)
// ---------------------------------------------------------------------------

export const MockModeSchema = z.enum(['technical', 'behavioral', 'landmine_drill']);
export type MockMode = z.infer<typeof MockModeSchema>;

export const ChatTurnSchema = z.object({
  role: z.enum(['interviewer', 'candidate']),
  content: z.string(),
  at: z.string(),
});
export type ChatTurn = z.infer<typeof ChatTurnSchema>;

export const MockFeedbackOutputSchema = z.object({
  perQuestion: z.array(
    z.object({
      question: z.string(),
      whatWorked: z.string(),
      whatMissed: z.string(),
      betterAngle: z.string(),
    }),
  ),
  /** Cross-question habits, e.g. "you lead with implementation before context". */
  patterns: z.array(z.string()),
  /** Written back to the profile so the next session probes these. */
  weakSpots: z.array(z.string()),
});
export type MockFeedbackOutput = z.infer<typeof MockFeedbackOutputSchema>;

export const MockInterviewSchema = z.object({
  id: z.string(),
  mode: MockModeSchema,
  jobPostingId: z.string(),
  turns: z.array(ChatTurnSchema),
  /** Only populated once the session ends — never mid-session (PRD 5.5). */
  feedback: MockFeedbackOutputSchema.optional(),
  startedAt: z.string(),
  endedAt: z.string().optional(),
});
export type MockInterview = z.infer<typeof MockInterviewSchema>;

// ---------------------------------------------------------------------------
// Application outcome (PRD 5.6)
// ---------------------------------------------------------------------------

export const OutcomeSchema = z.enum(['applied', 'interview', 'rejected', 'offer']);
export type Outcome = z.infer<typeof OutcomeSchema>;
