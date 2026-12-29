import { storage } from '@wxt-dev/storage';

/**
 * Last http(s) tab the user had focused, published by the service worker once
 * the optional `tabs` permission exists. The side panel reads it synchronously
 * on click so the host-permission prompt can be raised inside the user gesture.
 */
export interface ActiveExtractTab {
  id: number;
  url: string;
}

let cached: ActiveExtractTab | null = null;

/**
 * Created on first storage touch. `defineItem` reads the area immediately,
 * which rejects in unit tests that never open the extension storage.
 */
let item: ReturnType<typeof storage.defineItem<ActiveExtractTab | null>> | undefined;

function bucket() {
  item ??= storage.defineItem<ActiveExtractTab | null>('session:activeExtractTab', {
    fallback: null,
  });
  return item;
}

export function peekActiveExtractTab(): ActiveExtractTab | null {
  return cached;
}

export function rememberActiveExtractTab(tab: ActiveExtractTab | null): void {
  cached = tab;
}

export async function publishActiveExtractTab(tab: ActiveExtractTab | null): Promise<void> {
  cached = tab;
  await bucket().setValue(tab);
}

export async function loadActiveExtractTab(): Promise<void> {
  cached = (await bucket().getValue()) ?? null;
}

export function watchActiveExtractTab(onChange?: (tab: ActiveExtractTab | null) => void): () => void {
  return bucket().watch((value) => {
    cached = value ?? null;
    onChange?.(cached);
  });
}

export async function captureActiveTab(): Promise<void> {
  const hasTabs = await chrome.permissions.contains({ permissions: ['tabs'] });
  if (!hasTabs) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null || !tab.url) return;
  if (!tab.url.startsWith('http://') && !tab.url.startsWith('https://')) return;
  await publishActiveExtractTab({ id: tab.id, url: tab.url });
}
