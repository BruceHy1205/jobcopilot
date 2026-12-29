import { BUILTIN_ADAPTERS, mergeAdapterConfigs, resolveExtraction, type AdapterConfig } from '@jc/core/adapters';

function extractArticleText(doc: Document): string {
  const root = doc.body;
  if (!root) return '';
  const clone = root.cloneNode(true) as HTMLElement;
  for (const sel of ['script', 'style', 'nav', 'footer', 'header', 'aside', 'form', 'iframe', 'noscript']) {
    clone.querySelectorAll(sel).forEach((node) => node.remove());
  }
  const candidates = [
    clone.querySelector('article'),
    clone.querySelector('[itemprop="description"]'),
    clone.querySelector('#content'),
    clone.querySelector('#jobDescriptionText'),
    clone.querySelector('main'),
    clone.querySelector('[role="main"]'),
    clone.querySelector('.job-description'),
    clone.querySelector('#app_body'),
    clone,
  ].filter((el): el is HTMLElement => el instanceof HTMLElement);

  let best = '';
  for (const el of candidates) {
    const text = (el.innerText ?? '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (text.length > best.length) best = text;
  }
  return best.slice(0, 20_000);
}

/**
 * Injected only after the user clicks "从当前页提取". Never registered as a
 * persistent content_script, so we do not scan pages in the background (PRD 6.1).
 */
export default defineUnlistedScript(() => {
  const extras = (globalThis as unknown as { __JC_ADAPTERS__?: AdapterConfig[] }).__JC_ADAPTERS__;
  const adapters =
    Array.isArray(extras) && extras.length > 0 ? extras : mergeAdapterConfigs([], BUILTIN_ADAPTERS);
  const snapshot = {
    url: location.href,
    title: document.title,
    innerText: document.body?.innerText ?? '',
    articleText: extractArticleText(document),
    queryText: (selector: string) => {
      const node = document.querySelector(selector);
      const text = node?.textContent?.replace(/\s+/g, ' ').trim();
      return text && text.length > 0 ? text : null;
    },
  };
  (globalThis as unknown as { __JC_EXTRACT__?: unknown }).__JC_EXTRACT__ =
    resolveExtraction(snapshot, adapters);
});
