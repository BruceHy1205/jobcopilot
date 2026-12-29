import type { PromptLocale } from '@jc/core';

/**
 * Context-menu intake for a user-highlighted snippet.
 *
 * This is paste-equivalent: Chrome hands us `info.selectionText` after the user
 * chooses the menu item. It is not a DOM adapter, does not inject a content
 * script, and must not go through `isBlockedExtractionHost` — LinkedIn ToS
 * forbids reading the page; it does not forbid the user copying text they can
 * see. See `packages/core/src/adapters/policy.ts`.
 */
export const ADD_SELECTION_MENU_ID = 'jc/add-selection-as-jd' as const;

export const MAX_SELECTION_CHARS = 20_000;

/** Same floor as `resolveExtraction`'s description threshold. */
export const SHORT_SELECTION = 80;

/** A title field this long is almost certainly a sentence, not a job name. */
export const TITLE_MAX_CHARS = 80;

export interface SelectionJobDraft {
  title: string;
  /** Always empty — we never infer a company from selected text. */
  company: string;
  description: string;
}

export function contextMenuTitle(locale: PromptLocale = 'zh'): string {
  return locale === 'en' ? 'Add as job description' : '添加为职位描述';
}

function compact(value: string): string {
  return value.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function looksLikeTitle(line: string): boolean {
  if (line.length === 0 || line.length > TITLE_MAX_CHARS) return false;
  if (/https?:\/\//i.test(line)) return false;
  if (line.includes('\n')) return false;
  return true;
}

/**
 * Maps a highlighted snippet onto JobInput fields.
 *
 * Description always gets the text (the user asked to add a JD). A short
 * one-line selection, or a short first line followed by a body, may also fill
 * title. Company is never guessed.
 */
export function selectionToJobDraft(raw: string): SelectionJobDraft | null {
  const description = compact(raw).slice(0, MAX_SELECTION_CHARS);
  if (description.length === 0) return null;

  const lines = description
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const first = lines[0] ?? '';

  let title = '';
  if (description.length < SHORT_SELECTION && looksLikeTitle(first)) {
    title = first;
  } else if (looksLikeTitle(first) && lines.length >= 2) {
    title = first;
  }

  return { title, company: '', description };
}
