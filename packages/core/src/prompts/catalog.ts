import type { PromptSpec } from './types.js';
import type { GapDiagnosisInput } from './cn/gap-diagnosis.v1.js';
import { gapDiagnosisCn } from './cn/gap-diagnosis.v1.js';
import type { ResumeRewriteInput } from './cn/resume-rewrite.v1.js';
import { resumeRewriteCn } from './cn/resume-rewrite.v1.js';
import type { ResumeParseInput } from './cn/resume-parse.v1.js';
import { resumeParseCn } from './cn/resume-parse.v1.js';
import type { InterviewPrepInput } from './cn/interview-prep.v1.js';
import { interviewPrepCn } from './cn/interview-prep.v1.js';
import type { CramSheetInput } from './cn/cram-sheet.v1.js';
import { cramSheetCn } from './cn/cram-sheet.v1.js';
import type { MockFeedbackInput, MockInterviewerInput } from './cn/mock-interview.v1.js';
import { mockFeedbackCn, mockInterviewerCn } from './cn/mock-interview.v1.js';
import type { JdParseInput } from './cn/jd-parse.v1.js';
import { jdParseCn } from './cn/jd-parse.v1.js';
import { gapDiagnosisEn } from './en/gap-diagnosis.v1.js';
import { resumeRewriteEn } from './en/resume-rewrite.v1.js';
import { resumeParseEn } from './en/resume-parse.v1.js';
import { interviewPrepEn } from './en/interview-prep.v1.js';
import { cramSheetEn } from './en/cram-sheet.v1.js';
import { mockFeedbackEn, mockInterviewerEn } from './en/mock-interview.v1.js';
import { jdParseEn } from './en/jd-parse.v1.js';

export type PromptLocale = 'zh' | 'en';

export interface PromptCatalog {
  locale: PromptLocale;
  gapDiagnosis: PromptSpec<GapDiagnosisInput>;
  resumeRewrite: PromptSpec<ResumeRewriteInput>;
  resumeParse: PromptSpec<ResumeParseInput>;
  interviewPrep: PromptSpec<InterviewPrepInput>;
  cramSheet: PromptSpec<CramSheetInput>;
  mockInterviewer: PromptSpec<MockInterviewerInput>;
  mockFeedback: PromptSpec<MockFeedbackInput>;
  jdParse: PromptSpec<JdParseInput>;
}

const zh: PromptCatalog = {
  locale: 'zh',
  gapDiagnosis: gapDiagnosisCn,
  resumeRewrite: resumeRewriteCn,
  resumeParse: resumeParseCn,
  interviewPrep: interviewPrepCn,
  cramSheet: cramSheetCn,
  mockInterviewer: mockInterviewerCn,
  mockFeedback: mockFeedbackCn,
  jdParse: jdParseCn,
};

const en: PromptCatalog = {
  locale: 'en',
  gapDiagnosis: gapDiagnosisEn,
  resumeRewrite: resumeRewriteEn,
  resumeParse: resumeParseEn,
  interviewPrep: interviewPrepEn,
  cramSheet: cramSheetEn,
  mockInterviewer: mockInterviewerEn,
  mockFeedback: mockFeedbackEn,
  jdParse: jdParseEn,
};

export function promptCatalog(locale: PromptLocale = 'zh'): PromptCatalog {
  return locale === 'en' ? en : zh;
}
