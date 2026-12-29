import type { PromptLocale } from '@jc/core';
import type { PendingSelectionJd } from '../storage/selection.js';
import { ADD_SELECTION_MENU_ID, contextMenuTitle, selectionToJobDraft } from './selection.js';

export type SidePanelTarget = { tabId: number } | { windowId: number };

export interface SelectionMenuApi {
  remove(id: string): Promise<void>;
  create(props: { id: string; title: string; contexts: readonly ['selection'] }): Promise<void>;
}

/**
 * `contextMenus.create` reports a duplicate id through `runtime.lastError`
 * (it does not reject). Two startup paths — the stored settings read and the
 * settings watch — both install the menu, so the calls have to be serialized
 * and the previous id removed first.
 */
let menuChain: Promise<void> = Promise.resolve();

export function resetSelectionMenuSyncForTests(): void {
  menuChain = Promise.resolve();
}

export function selectionMenuSync(locale: PromptLocale, api: SelectionMenuApi = chromeSelectionMenuApi()): Promise<void> {
  const job = menuChain.then(() => installSelectionMenu(locale, api));
  menuChain = job.then(
    () => undefined,
    () => undefined,
  );
  return job;
}

async function installSelectionMenu(locale: PromptLocale, api: SelectionMenuApi): Promise<void> {
  const props = {
    id: ADD_SELECTION_MENU_ID,
    title: contextMenuTitle(locale),
    contexts: ['selection'] as const,
  };
  await api.remove(ADD_SELECTION_MENU_ID).catch(() => undefined);
  try {
    await api.create(props);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes('duplicate')) {
      console.error('[jc] context menu create failed', error);
      return;
    }
    await api.remove(ADD_SELECTION_MENU_ID).catch(() => undefined);
    try {
      await api.create(props);
    } catch (retryError) {
      console.error('[jc] context menu create failed', retryError);
    }
  }
}

interface MenuChrome {
  contextMenus: {
    remove(id: string, callback: () => void): unknown;
    create(
      props: { id: string; title: string; contexts: readonly ['selection'] },
      callback: () => void,
    ): unknown;
  };
  readLastError(): { message?: string } | undefined;
}

/**
 * Callback form: Chrome sets `runtime.lastError` instead of rejecting, and
 * leaving it unread is itself an extension error ("Unchecked runtime.lastError").
 */
function isPromise(value: unknown): value is Promise<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

export function menuApiFrom(chromeLike: MenuChrome): SelectionMenuApi {
  return {
    remove(id) {
      return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        try {
          const pending = chromeLike.contextMenus.remove(id, () => {
            void chromeLike.readLastError();
            finish();
          }) as unknown;
          if (isPromise(pending)) void pending.then(finish, finish);
        } catch {
          finish();
        }
      });
    },
    create(props) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (error?: Error) => {
          if (settled) return;
          settled = true;
          if (error) reject(error);
          else resolve();
        };
        try {
          const pending = chromeLike.contextMenus.create(props, () => {
            const error = chromeLike.readLastError();
            finish(error?.message ? new Error(error.message) : undefined);
          }) as unknown;
          if (isPromise(pending)) {
            void pending.then(
              () => finish(),
              (error: unknown) =>
                finish(error instanceof Error ? error : new Error(String(error))),
            );
          }
        } catch (error) {
          finish(error instanceof Error ? error : new Error(String(error)));
        }
      });
    },
  };
}

function chromeSelectionMenuApi(): SelectionMenuApi {
  return menuApiFrom({
    contextMenus: {
      remove(id, callback) {
        return chrome.contextMenus.remove(id, callback);
      },
      create(props, callback) {
        return chrome.contextMenus.create({ ...props, contexts: [...props.contexts] }, callback);
      },
    },
    readLastError: () => chrome.runtime.lastError,
  });
}

/**
 * Context-menu click → side panel.
 *
 * `sidePanel.open` has to run in the user-gesture turn. Awaiting storage
 * first makes Chrome reject it with "may only be called in response to a
 * user gesture", which leaves a closed panel closed. Open first, then save;
 * the panel's storage watch fills the form when the write lands.
 */
export async function beginSelectionIntake(input: {
  selectionText: string;
  tab?: { id?: number; windowId?: number; url?: string };
  openPanel: (target: SidePanelTarget) => void;
  save: (value: PendingSelectionJd) => Promise<void> | void;
  now?: () => string;
}): Promise<boolean> {
  const draft = selectionToJobDraft(input.selectionText);
  if (!draft) return false;

  const tab = input.tab;
  try {
    if (tab?.id != null) input.openPanel({ tabId: tab.id });
    else if (tab?.windowId != null) input.openPanel({ windowId: tab.windowId });
  } catch (error) {
    console.error('[jc] failed to open side panel after selection intake', error);
  }

  await input.save({
    ...draft,
    sourceUrl: tab?.url,
    addedAt: (input.now ?? (() => new Date().toISOString()))(),
  });
  return true;
}
