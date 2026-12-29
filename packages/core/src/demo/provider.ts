import type {
  ChatRequest,
  ModelProvider,
  StructuredRequest,
  StructuredResult,
} from '../ports/provider.js';
import {
  CramSheetOutputSchema,
  InterviewPrepOutputSchema,
  JobFitOutputSchema,
  MockFeedbackOutputSchema,
  RewriteBatchOutputSchema,
} from '../types/analysis.js';
import { ResumeParseOutputSchema } from '../prompts/cn/resume-parse.v1.js';
import { JobPostingDraftSchema } from '../types/job.js';
import {
  DEMO_INTERVIEWER_LINES,
  DEMO_MODEL_ID,
  demoCram,
  demoFeedback,
  demoInterview,
  demoJobFit,
  demoParseResume,
  demoRewrites,
} from './analysis.js';
import { DEMO_PROFILE } from './analysis.js';
import type { CareerProfile } from '../types/profile.js';
import type { JobPosting } from '../types/job.js';
import type { JobFitOutput } from '../types/analysis.js';

/**
 * A ModelProvider that never leaves the machine.
 *
 * Feature pipelines keep talking to the same interface; this implementation answers
 * from the deterministic demo/* helpers. The schema.parse step is kept so a demo
 * payload that drifts from the contract fails in tests the same way a bad model
 * response would.
 */
export class DemoProvider implements ModelProvider {
  readonly id = DEMO_MODEL_ID;

  constructor(
    private readonly ctx: {
      profile: CareerProfile;
      posting?: JobPosting | null;
      fit?: JobFitOutput | null;
    } = { profile: DEMO_PROFILE },
  ) {}

  async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const data = this.payload(request);
    return { data: request.schema.parse(data) as T, modelId: DEMO_MODEL_ID };
  }

  async *streamChat(_request: ChatRequest): AsyncIterable<string> {
    const asked = _request.messages.filter((m) => m.role === 'assistant').length;
    const line = DEMO_INTERVIEWER_LINES[Math.min(asked, DEMO_INTERVIEWER_LINES.length - 1)] ?? '';
    for (const chunk of line.match(/.{1,8}/g) ?? [line]) {
      yield chunk;
    }
  }

  private payload<T>(request: StructuredRequest<T>): unknown {
    const profile = this.ctx.profile;
    const posting = this.ctx.posting;
    const fit = this.ctx.fit;
    const schema = request.schema as unknown;

    if (schema === JobFitOutputSchema) {
      if (!posting) throw new Error('demo diagnosis needs a posting');
      return demoJobFit(profile, posting);
    }
    if (schema === RewriteBatchOutputSchema) {
      if (!posting || !fit) throw new Error('demo rewrite needs posting + fit');
      return demoRewrites(profile, posting, fit);
    }
    if (schema === InterviewPrepOutputSchema) {
      if (!posting || !fit) throw new Error('demo interview needs posting + fit');
      return demoInterview(profile, posting, fit);
    }
    if (schema === CramSheetOutputSchema) {
      if (!posting || !fit) return demoCram(profile, posting ?? asPosting(''), fit ?? demoJobFit(profile, asPosting('')));
      return demoCram(profile, posting, fit);
    }
    if (schema === MockFeedbackOutputSchema) {
      return demoFeedback();
    }
    if (schema === ResumeParseOutputSchema) {
      const text = request.user.replace(/^# 简历原文\n/, '');
      return demoParseResume(text);
    }
    if (schema === JobPostingDraftSchema) {
      return {
        title: '演示职位',
        company: '示例公司',
        location: '远程',
        requirements: ['Python'],
        salaryRange: undefined,
        employmentType: undefined,
      };
    }
    throw new Error('demo provider has no payload for this schema');
  }
}

function asPosting(description: string): JobPosting {
  return {
    id: 'demo-job',
    title: '演示职位',
    company: '示例公司',
    description,
    requirements: [],
    extractedAt: new Date().toISOString(),
    extractionMethod: 'manual',
  };
}
