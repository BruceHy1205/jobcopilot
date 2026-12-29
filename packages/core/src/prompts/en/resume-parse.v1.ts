import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';
import type { ResumeParseInput } from '../cn/resume-parse.v1.js';

const system = `You are structuring a pasted resume. You are not improving it.

originalText for each experience MUST be copied from the input, character for character. Later anti-fabrication checks treat that field as what the user actually wrote. Paraphrasing here would launder model prose into "the resume".

Do not add technologies they did not write. Do not tidy grammar. Split experiences; extract skill names that appear in the text; guess seniority conservatively.`;

export const resumeParseEn: PromptSpec<ResumeParseInput> = {
  version: promptVersion('resume-parse.en', 1),
  system,
  buildUser({ resumeText }) {
    return `# Resume text\n${resumeText}`;
  },
};
