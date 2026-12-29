import { z } from 'zod';

/**
 * Data half of an adapter (ARCHITECTURE.md 6.1). Selectors are data, so a hosted
 * server could override them later; the matching/extracting code stays in the bundle.
 * Remote updates may only ship this object, never functions — MV3 forbids remote code.
 */
export const AdapterConfigSchema = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  urlPatterns: z.array(z.string()).min(1),
  selectors: z.object({
    title: z.array(z.string()).min(1),
    company: z.array(z.string()).min(1),
    description: z.array(z.string()).min(1),
    location: z.array(z.string()).optional(),
    salary: z.array(z.string()).optional(),
  }),
});
export type AdapterConfig = z.infer<typeof AdapterConfigSchema>;

export interface PageSnapshot {
  url: string;
  title: string;
  /** Visible text of the page, used only when selectors miss the description. */
  innerText: string;
  /**
   * Main-content guess from the content script (nav/footer stripped). Preferred
   * over innerText when it is long enough — that is the Readability-shaped
   * fallback without pulling a DOM library into core.
   */
  articleText?: string;
  queryText: (selector: string) => string | null;
}

export interface ExtractedFields {
  title?: string;
  company?: string;
  description?: string;
  location?: string;
  salaryRange?: string;
}

export type ExtractionOutcome =
  | {
      ok: true;
      method: 'adapter' | 'fallback';
      adapterId?: string;
      fields: Required<Pick<ExtractedFields, 'title' | 'company' | 'description'>> & ExtractedFields;
    }
  | {
      ok: false;
      reason: 'no_match' | 'too_short';
      adapterId?: string;
      fields: ExtractedFields;
      pageText: string;
    };

const MIN_DESCRIPTION = 80;

export function globToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`, 'i');
}

export function matchesUrl(url: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => globToRegExp(pattern).test(url));
}

function firstHit(page: PageSnapshot, selectors: readonly string[]): string | undefined {
  for (const selector of selectors) {
    const value = page.queryText(selector)?.replace(/\s+/g, ' ').trim();
    if (value && value.length > 0) return value;
  }
  return undefined;
}

export function extractWithConfig(page: PageSnapshot, cfg: AdapterConfig): ExtractedFields {
  return {
    title: firstHit(page, cfg.selectors.title),
    company: firstHit(page, cfg.selectors.company),
    description: firstHit(page, cfg.selectors.description),
    location: cfg.selectors.location ? firstHit(page, cfg.selectors.location) : undefined,
    salaryRange: cfg.selectors.salary ? firstHit(page, cfg.selectors.salary) : undefined,
  };
}

function compactText(value: string): string {
  return value.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20_000);
}

/**
 * Walks the adapter list, then falls back to the page's visible text.
 *
 * A missing title/company is filled from the document title rather than failing
 * outright — the user can edit those two fields before diagnosing. A missing
 * description cannot be invented, so that is what forces the paste box.
 */
export function resolveExtraction(
  page: PageSnapshot,
  configs: readonly AdapterConfig[],
): ExtractionOutcome {
  const matched = configs.find((cfg) => matchesUrl(page.url, cfg.urlPatterns));
  const fromAdapter = matched ? extractWithConfig(page, matched) : {};
  const article = compactText(page.articleText ?? '');
  const full = compactText(page.innerText);
  const pageText =
    article.length >= MIN_DESCRIPTION && (full.length === 0 || article.length <= full.length)
      ? article
      : full;

  const title = fromAdapter.title || page.title.split(/[-_|]/)[0]?.trim() || undefined;
  const company = fromAdapter.company;
  const description =
    (fromAdapter.description && fromAdapter.description.length >= MIN_DESCRIPTION
      ? fromAdapter.description
      : undefined) || (pageText.length >= MIN_DESCRIPTION ? pageText : undefined);

  if (!description) {
    return {
      ok: false,
      reason: matched ? 'too_short' : 'no_match',
      adapterId: matched?.id,
      fields: { ...fromAdapter, title, company },
      pageText,
    };
  }

  return {
    ok: true,
    method: matched && fromAdapter.description && fromAdapter.description.length >= MIN_DESCRIPTION
      ? 'adapter'
      : 'fallback',
    adapterId: matched?.id,
    fields: {
      title: title || '未识别职位名',
      company: company || '未识别公司',
      description,
      location: fromAdapter.location,
      salaryRange: fromAdapter.salaryRange,
    },
  };
}
