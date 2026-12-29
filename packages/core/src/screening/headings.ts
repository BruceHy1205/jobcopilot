export type SectionName = 'required' | 'preferred' | 'responsibilities' | 'other';

export interface HeadingRule {
  section: SectionName;
  /** Tested against a trimmed line, case-insensitive. */
  pattern: RegExp;
}

/**
 * Heading phrases that Chinese and English postings actually use.
 *
 * Preferred is listed before required so "Preferred qualifications" is not
 * swallowed by a broader requirements rule. Bare words like "要求" are omitted:
 * they show up mid-sentence and would slice the posting in the wrong place.
 */
export const HEADING_RULES: readonly HeadingRule[] = [
  {
    section: 'preferred',
    pattern:
      /^(加分项|加分条件|优先条件|优先考虑|优先资格|nice to have|nice-to-have|preferred qualifications|preferred|bonus points|bonus|plus)/i,
  },
  {
    section: 'required',
    pattern:
      /^(任职要求|岗位要求|职位要求|任职资格|我们希望你|requirements|qualifications|what you(?:'|’)ll need|what you will need|must[- ]haves?)/i,
  },
  {
    section: 'responsibilities',
    pattern:
      /^(岗位职责|工作职责|工作内容|职责描述|responsibilities|what you(?:'|’)ll do|what you will do|the role|about the role)/i,
  },
  {
    section: 'other',
    pattern: /^(公司介绍|关于我们|公司简介|福利待遇|福利|about us|about the company|who we are|benefits|perks)/i,
  },
];

/** In-line softeners that override a "required" heading for that line only. */
export const PREFERRED_INLINE_RE =
  /更佳|优先考虑|加分|优先|nice to have|preferred|a bonus|\bbonus\b|\bplus\b/i;

/** The line names a technology in order to say it is not required. Drop the line. */
export const DISCARD_LINE_RE = /无需|不要求|不是必须|not required|no need|isn'?t required|is not required/i;
