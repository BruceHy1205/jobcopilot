import { clipPageText, PAGE_TEXT_LIMIT } from './protocol.js';

/**
 * Visible text of the tab the user asked to read.
 * The limit is passed as an argument so the injected function does not close
 * over an extension binding (Chrome serializes only the function source).
 */
export async function readTabText(tabId: number): Promise<string | undefined> {
  try {
    const [row] = await chrome.scripting.executeScript({
      target: { tabId },
      func: (limit: number) => (document.body?.innerText ?? '').slice(0, limit),
      args: [PAGE_TEXT_LIMIT],
    });
    return clipPageText(row?.result);
  } catch {
    return undefined;
  }
}
