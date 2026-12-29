import { nanoid } from 'nanoid';
import type { CareerProfile, Experience, SkillClaim } from '../types/profile.js';
import { emptyProfile } from '../types/profile.js';
import type { ModelProvider } from '../ports/provider.js';
import { ResumeParseOutputSchema } from '../prompts/cn/resume-parse.v1.js';
import { promptCatalog, type PromptLocale } from '../prompts/catalog.js';
import { generateStructuredRetry } from './retry.js';

/** Skills listed in a resume's skills section, with no experience to tie them to. */
export const SKILLS_SECTION_REF = 'resume:skills-section';

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export interface ParseResumeResult {
  profile: CareerProfile;
  /**
   * Experiences whose originalText was not found verbatim in the input. The model
   * rewrote them, so nothing downstream can treat them as the user's own words.
   */
  alteredExperiences: string[];
}

/**
 * Turns pasted resume text into a CareerProfile.
 *
 * The verbatim check is the point of this function, not a nicety. `originalText` is the
 * baseline that anchors and the entity whitelist are computed from, so if a model
 * polished a bullet during parsing, every later fabrication check would be comparing
 * against the model's prose instead of the user's. Altered entries are reported so the
 * UI can ask the user to fix them rather than silently building on them.
 */
export async function parseResume(
  deps: { provider: ModelProvider; locale?: PromptLocale },
  resumeText: string,
  signal?: AbortSignal,
): Promise<ParseResumeResult> {
  const prompt = promptCatalog(deps.locale).resumeParse;
  const { data } = await generateStructuredRetry(deps.provider, {
    schema: ResumeParseOutputSchema,
    system: prompt.system,
    user: prompt.buildUser({ resumeText }),
    tier: 'fast',
    signal,
  });

  const haystack = collapse(resumeText);
  const altered: string[] = [];

  const experiences: Experience[] = data.experiences.map((raw) => {
    const originalText = raw.originalText.trim();
    if (originalText.length > 0 && !haystack.includes(collapse(originalText))) {
      altered.push(`${raw.company} ${raw.role}`.trim());
    }
    return {
      id: nanoid(8),
      company: raw.company,
      role: raw.role,
      period: { start: raw.start, end: raw.end },
      originalText,
      bullets: [],
    };
  });

  // Provenance is derived by rule rather than asked of the model: a skill belongs to
  // every experience whose text mentions it, and otherwise to the skills section.
  const skills: SkillClaim[] = data.skills
    .map((name) => name.trim())
    .filter((name) => name.length > 0)
    .map((name) => {
      const needle = name.toLowerCase();
      const refs = experiences
        .filter((exp) => exp.originalText.toLowerCase().includes(needle))
        .map((exp) => exp.id);
      return { name, sourceRefs: refs.length > 0 ? refs : [SKILLS_SECTION_REF] };
    });

  return {
    profile: {
      ...emptyProfile(),
      version: 1,
      seniority: data.seniority,
      experiences,
      skills,
      education: data.education.map((edu) => ({
        school: edu.school,
        degree: edu.degree,
        field: edu.field,
      })),
    },
    alteredExperiences: altered,
  };
}
