import type { AdapterConfig } from '@jc/core/adapters';

/**
 * Boss直聘 selectors for private / opt-in use.
 *
 * This package is NOT a dependency of `@jc/ext`. Shipping a DOM reader for
 * zhipin.com from a named public repository is a different act from privately
 * using one (OPEN-SOURCE-STRATEGY.md §6). Copy the JSON into Options → 适配器,
 * or depend on this package from a fork. Before a public release this directory
 * should move to its own repository.
 */
export const ZHIPIN_ADAPTER: AdapterConfig = {
  id: 'zhipin',
  version: 1,
  urlPatterns: [
    '*://*.zhipin.com/job_detail/*',
    '*://www.zhipin.com/job_detail/*',
    '*://*.zhipin.com/web/geek/job*',
  ],
  selectors: {
    title: ['.job-title .name', 'h1.name', '.info-primary .name', '.job-name'],
    company: ['.company-info .name', '.sider-company .name', 'a.company-name', '.company-name'],
    description: ['.job-sec-text', '.job-detail-section .job-sec-text', '.job-sec .text'],
    salary: ['.job-title .salary', 'span.salary', '.salary'],
    location: ['.job-location', '.text-city'],
  },
};
