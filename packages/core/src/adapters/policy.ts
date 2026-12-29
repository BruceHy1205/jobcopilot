/**
 * Hosts we must not read via a DOM adapter, even with a generic matcher
 * (PRD 6.1 / LinkedIn ToS).
 *
 * Matching lives here so the background script can refuse before requesting a
 * host permission or injecting a content script. A selector miss is not enough:
 * `generic` matches every http(s) URL.
 *
 * This block applies only to "extract current page". The context-menu action
 * "添加为职位描述" is user-initiated paste: Chrome supplies `selectionText`
 * without our reading the DOM, so LinkedIn (and every other host) is allowed.
 */
export function isBlockedExtractionHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'linkedin.com' || host.endsWith('.linkedin.com');
  } catch {
    return false;
  }
}
