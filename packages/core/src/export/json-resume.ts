import type { CareerProfile } from '../types/profile.js';
import type { RewriteSuggestion } from '../types/analysis.js';

/**
 * JSON Resume (v1) shapes we emit. Intentionally a subset: themes need
 * basics/work/education/skills and ignore the rest. Extra fields are allowed
 * by the spec but keep the surface small so a bad theme cannot depend on them.
 */
export interface JsonResumeBasics {
  name?: string;
  label?: string;
  summary?: string;
  email?: string;
  phone?: string;
  location?: { city?: string; region?: string };
}

export interface JsonResumeWork {
  name: string;
  position: string;
  startDate: string;
  endDate?: string;
  summary?: string;
  highlights?: string[];
}

export interface JsonResumeEducation {
  institution: string;
  area?: string;
  studyType?: string;
  startDate?: string;
  endDate?: string;
}

export interface JsonResumeSkill {
  name: string;
  level?: string;
  keywords?: string[];
}

export interface JsonResumeDocument {
  $schema?: string;
  basics: JsonResumeBasics;
  work: JsonResumeWork[];
  education: JsonResumeEducation[];
  skills: JsonResumeSkill[];
  meta?: {
    generator: string;
    version: string;
  };
}

export interface JsonResumeContact {
  name?: string;
  email?: string;
  phone?: string;
  city?: string;
  region?: string;
  /** One-line target title; defaults to the first targetRole. */
  label?: string;
  /** Short bio; defaults to a generated line from roles + seniority. */
  summary?: string;
}

export interface ToJsonResumeOptions {
  /** Contact block is not in CareerProfile — supply it at export time. */
  contact?: JsonResumeContact;
  /**
   * Accepted rewrite suggestions. Each `rewrite` replaces its `original`
   * with `proposed` inside the matching experience. `reorder` is ignored here
   * (order stays source-of-truth in the profile). `ask_user` never rewrites.
   */
  acceptedRewrites?: RewriteSuggestion[];
}

/** "2021-03" / "2021-03-15" / "present" → JSON Resume-friendly date. */
export function toResumeDate(value: string | undefined, isEnd = false): string | undefined {
  if (!value) return undefined;
  const raw = value.trim();
  if (!raw) return undefined;
  if (/^(present|now|至今|今)$/i.test(raw)) return undefined;
  // Already ISO date
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  // YYYY-MM
  if (/^\d{4}-\d{2}$/.test(raw)) return `${raw}-01`;
  // YYYY
  if (/^\d{4}$/.test(raw)) return `${raw}-01-01`;
  return isEnd ? undefined : raw;
}

/**
 * Applies accepted `rewrite` suggestions by replacing the anchored original
 * with the proposed text. Only exact (whitespace-collapsed) matches are
 * replaced — a suggestion the user accepted must still be present in the
 * source, otherwise we skip rather than invent a substitution.
 */
export function applyAcceptedRewrites(
  text: string,
  accepted: RewriteSuggestion[] | undefined,
): string {
  if (!accepted?.length) return text;
  let out = text;
  for (const s of accepted) {
    if (s.kind !== 'rewrite' || s.status !== 'accepted') continue;
    if (!s.original || !s.proposed) continue;
    if (out.includes(s.original)) {
      out = out.split(s.original).join(s.proposed);
    }
  }
  return out;
}

function experienceHighlights(
  originalText: string,
  bullets: { text: string }[],
): string[] {
  if (bullets.length > 0) return bullets.map((b) => b.text.trim()).filter(Boolean);
  // No structured bullets: split on Chinese/English sentence ends for theme lists.
  return originalText
    .split(/[。；;\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);
}

const SENIORITY_LABEL: Record<string, string> = {
  junior: 'Junior',
  mid: 'Mid-level',
  senior: 'Senior',
  'staff+': 'Staff+',
};

/**
 * CareerProfile → JSON Resume document.
 *
 * Contact fields are not stored in the profile (deliberately: resume corpus
 * and identity stay separate). Pass them in via `options.contact` when the
 * caller has them (e.g. a future profile header field).
 */
export function toJsonResume(
  profile: CareerProfile,
  options: ToJsonResumeOptions = {},
): JsonResumeDocument {
  const contact = options.contact ?? {};
  const label =
    contact.label ??
    profile.targetRoles[0] ??
    (profile.seniority ? `${SENIORITY_LABEL[profile.seniority] ?? profile.seniority} professional` : undefined);

  const summary =
    contact.summary ??
    [
      profile.targetRoles.length > 0
        ? `目标方向：${profile.targetRoles.join('、')}`
        : null,
      profile.seniority ? `资历：${SENIORITY_LABEL[profile.seniority] ?? profile.seniority}` : null,
    ]
      .filter(Boolean)
      .join(' · ');

  const work: JsonResumeWork[] = profile.experiences.map((e) => {
    const text = applyAcceptedRewrites(e.originalText, options.acceptedRewrites);
    const endDate = toResumeDate(e.period.end, true);
    return {
      name: e.company,
      position: e.role,
      startDate: toResumeDate(e.period.start) ?? e.period.start,
      // Omitted for present / 至今 — JSON Resume treats missing endDate as current.
      ...(endDate ? { endDate } : {}),
      summary: text,
      highlights: experienceHighlights(text, e.bullets),
    };
  });

  // Stable order: reverse chronological (profile order is usually oldest-first
  // or as-written; sort by startDate desc so themes that skip ordering still look right).
  work.sort((a, b) => (a.startDate < b.startDate ? 1 : a.startDate > b.startDate ? -1 : 0));

  const education: JsonResumeEducation[] = profile.education.map((ed) => ({
    institution: ed.school,
    studyType: ed.degree,
    ...(ed.field ? { area: ed.field } : {}),
    ...(ed.period?.start ? { startDate: toResumeDate(ed.period.start) ?? ed.period.start } : {}),
    ...(ed.period?.end ? { endDate: toResumeDate(ed.period.end, true) ?? ed.period.end } : {}),
  }));

  const skills: JsonResumeSkill[] = profile.skills.map((s) => ({
    name: s.name,
    ...(s.selfRated ? { level: s.selfRated } : {}),
  }));

  return {
    $schema: 'https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json',
    basics: {
      ...(contact.name ? { name: contact.name } : {}),
      ...(label ? { label } : {}),
      ...(summary ? { summary } : {}),
      ...(contact.email ? { email: contact.email } : {}),
      ...(contact.phone ? { phone: contact.phone } : {}),
      ...(contact.city || contact.region
        ? {
            location: {
              ...(contact.city ? { city: contact.city } : {}),
              ...(contact.region ? { region: contact.region } : {}),
            },
          }
        : {}),
    },
    work,
    education,
    skills,
    meta: {
      generator: 'RoleReady (JobCopilot)',
      version: 'json-resume-bridge/1',
    },
  };
}
