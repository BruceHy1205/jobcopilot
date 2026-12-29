import type { AdapterConfig } from './extract.js';

/**
 * Built-in adapters shipped with the open-source client.
 *
 * Domestic job-board configs (Boss直聘, …) are intentionally absent. They live in
 * `packages/adapter-zhipin` and must be pasted in by the user (OPEN-SOURCE-STRATEGY.md §6).
 *
 * `generic` is last: it matches any http(s) URL so a site we have not seen still gets a
 * best-effort read, then the paste box if that is too thin.
 */
export const GREENHOUSE_ADAPTER: AdapterConfig = {
  id: 'greenhouse',
  version: 1,
  urlPatterns: [
    '*://boards.greenhouse.io/*',
    '*://job-boards.greenhouse.io/*',
    '*://*.greenhouse.io/jobs/*',
    '*://*.greenhouse.io/embed/job_app*',
  ],
  selectors: {
    title: ['.app-title', 'h1.app-title', 'h1'],
    company: ['.company-name', '.app-title + .company-name', '[data-company]'],
    description: ['#content', '#app_body', '.job-post', '[data-job-description]'],
    location: ['.location', '.app-location'],
  },
};

export const LEVER_ADAPTER: AdapterConfig = {
  id: 'lever',
  version: 1,
  urlPatterns: ['*://jobs.lever.co/*'],
  selectors: {
    title: ['.posting-headline h2', 'h2', 'h1'],
    company: ['.main-header-logo img[alt]', '.sort-by-time posting-category'],
    description: ['.content .section-wrapper', '.posting-page .content', '[data-qa="job-description"]'],
    location: ['.posting-categories .location', '.location'],
    salary: ['.salary', '[data-qa="salary"]'],
  },
};

export const INDEED_ADAPTER: AdapterConfig = {
  id: 'indeed',
  version: 1,
  urlPatterns: [
    '*://*.indeed.com/viewjob*',
    '*://*.indeed.com/jobs*',
    '*://*.indeed.com/job/*',
  ],
  selectors: {
    title: ['h2.jobsearch-JobInfoHeader-title', 'h1.jobsearch-JobInfoHeader-title', 'h1'],
    company: ['[data-company-name]', '.jobsearch-InlineCompanyRating-companyHeader', '[data-testid="inlineHeader-companyName"]'],
    description: ['#jobDescriptionText', '[id="jobDescriptionText"]', '[data-testid="jobDescriptionText"]'],
    location: ['[data-testid="inlineHeader-companyLocation"]', '.jobsearch-JobInfoHeader-subtitle'],
  },
};

export const ASHBY_ADAPTER: AdapterConfig = {
  id: 'ashby',
  version: 1,
  urlPatterns: ['*://jobs.ashbyhq.com/*'],
  selectors: {
    title: ['h1', '[class*="job-title"]'],
    company: ['[class*="company"]', 'header a'],
    description: ['[class*="description"]', 'article', 'main'],
    location: ['[class*="location"]'],
  },
};

export const GENERIC_ADAPTER: AdapterConfig = {
  id: 'generic',
  version: 1,
  urlPatterns: ['http://*/*', 'https://*/*'],
  selectors: {
    title: ['h1', '[itemprop="title"]', '.job-title'],
    company: ['[itemprop="hiringOrganization"]', '.company', '.company-name'],
    description: [
      '[itemprop="description"]',
      'article',
      '.job-description',
      '#job-description',
      'main',
    ],
    location: ['[itemprop="jobLocation"]'],
    salary: ['[itemprop="baseSalary"]'],
  },
};

/** Site-specific first, generic last. Extra user adapters are prepended at runtime. */
export const BUILTIN_ADAPTERS: readonly AdapterConfig[] = [
  GREENHOUSE_ADAPTER,
  LEVER_ADAPTER,
  INDEED_ADAPTER,
  ASHBY_ADAPTER,
  GENERIC_ADAPTER,
];

export function mergeAdapterConfigs(
  extras: readonly AdapterConfig[],
  builtins: readonly AdapterConfig[] = BUILTIN_ADAPTERS,
): AdapterConfig[] {
  const extraGeneric = extras.filter((c) => c.id === 'generic');
  const extraSpecific = extras.filter((c) => c.id !== 'generic');
  const builtinGeneric = builtins.filter((c) => c.id === 'generic');
  const builtinSpecific = builtins.filter((c) => c.id !== 'generic');
  const seen = new Set<string>();
  const out: AdapterConfig[] = [];
  for (const cfg of [...extraSpecific, ...builtinSpecific, ...extraGeneric, ...builtinGeneric]) {
    if (seen.has(cfg.id)) continue;
    seen.add(cfg.id);
    out.push(cfg);
  }
  return out;
}
