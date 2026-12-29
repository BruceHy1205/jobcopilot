import {
  EXTRACT_COPY,
  EXTRACT_MESSAGE,
  classifyExtractUrl,
  injectFailed,
  responseAfterInject,
  type ExtractResponse,
} from '../src/extract/protocol.js';
import { readTabText } from '../src/extract/page-text.js';
import { ADD_SELECTION_MENU_ID } from '../src/extract/selection.js';
import { beginSelectionIntake, selectionMenuSync } from '../src/extract/gesture.js';
import type { ExtractionOutcome } from '@jc/core';
import { BUILTIN_ADAPTERS, mergeAdapterConfigs, type AdapterConfig } from '@jc/core/adapters';
import { loadExtraAdapters } from '../src/storage/adapters.js';
import { hydrateSettings, providerSettings } from '../src/storage/settings.js';
import { savePendingSelectionJd } from '../src/storage/selection.js';
import { captureActiveTab } from '../src/extract/active-tab.js';

async function extractCurrentTab(): Promise<ExtractResponse> {
  const hasTabs = await chrome.permissions.contains({ permissions: ['tabs'] });
  if (!hasTabs) {
    return { ok: false, reason: 'permission_denied', message: EXTRACT_COPY.tabsDenied };
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null) {
    return { ok: false, reason: 'no_tab', message: EXTRACT_COPY.noTab };
  }

  const classified = classifyExtractUrl(tab.url);
  if (classified.kind === 'failure') return classified.response;

  const hasHost = await chrome.permissions.contains({ origins: [classified.origin] });
  if (!hasHost) {
    return { ok: false, reason: 'permission_denied', message: EXTRACT_COPY.hostDenied };
  }

  const tabId = tab.id;
  let scriptInjected = false;
  try {
    const extras = await loadExtraAdapters();
    const adapters = mergeAdapterConfigs(extras, BUILTIN_ADAPTERS);
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (configs: AdapterConfig[]) => {
        (globalThis as unknown as { __JC_ADAPTERS__?: AdapterConfig[] }).__JC_ADAPTERS__ = configs;
      },
      args: [adapters],
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['extract-page.js'],
    });
    scriptInjected = true;
    const [injected] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => (globalThis as unknown as { __JC_EXTRACT__?: ExtractionOutcome }).__JC_EXTRACT__,
    });
    return responseAfterInject({
      url: classified.url,
      outcome: injected?.result,
      scriptInjected,
      readPageText: () => readTabText(tabId),
    });
  } catch {
    return responseAfterInject({
      url: classified.url,
      outcome: undefined,
      scriptInjected,
      readPageText: () => readTabText(tabId),
    });
  }
}

export default defineBackground(() => {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error: unknown) => console.error('[jc] failed to set side panel behavior', error));

  void providerSettings.getValue().then((raw) => {
    void selectionMenuSync(hydrateSettings(raw).locale);
  });
  providerSettings.watch((value) => {
    if (value) void selectionMenuSync(hydrateSettings(value).locale);
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== ADD_SELECTION_MENU_ID) return;
    void beginSelectionIntake({
      selectionText: info.selectionText ?? '',
      tab,
      openPanel: (target) => {
        void chrome.sidePanel.open(target).catch((error: unknown) => {
          console.error('[jc] failed to open side panel after selection intake', error);
        });
      },
      save: savePendingSelectionJd,
    });
  });

  const publishTab = () => {
    void captureActiveTab().catch((error: unknown) => console.error('[jc] failed to note the active tab', error));
  };
  chrome.tabs.onActivated.addListener(publishTab);
  chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
    if (changeInfo.url) publishTab();
  });
  chrome.permissions.onAdded.addListener((permissions) => {
    if (permissions.permissions?.includes('tabs') || permissions.origins?.length) publishTab();
  });
  publishTab();

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== EXTRACT_MESSAGE) return;
    void extractCurrentTab()
      .then((response) => {
        sendResponse(response);
      })
      .catch((error: unknown) => {
        console.error('[jc] extract failed', error);
        sendResponse(injectFailed(EXTRACT_COPY.injectMissing));
      });
    return true;
  });
});
