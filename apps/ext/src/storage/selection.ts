import { storage } from '@wxt-dev/storage';
import type { SelectionJobDraft } from '../extract/selection.js';

/**
 * One-shot handoff from the context-menu click (background) to JobInput
 * (side panel). Same `local:` bucket as the rest of the client — not `sync:`.
 */
export interface PendingSelectionJd extends SelectionJobDraft {
  sourceUrl?: string;
  addedAt: string;
}

const item = storage.defineItem<PendingSelectionJd | null>('local:pendingSelectionJd', {
  fallback: null,
});

export async function loadPendingSelectionJd(): Promise<PendingSelectionJd | null> {
  return item.getValue();
}

export async function savePendingSelectionJd(value: PendingSelectionJd): Promise<void> {
  await item.setValue(value);
}

export async function clearPendingSelectionJd(): Promise<void> {
  await item.setValue(null);
}

export function watchPendingSelectionJd(
  cb: (value: PendingSelectionJd | null) => void,
): () => void {
  return item.watch((value) => {
    cb(value ?? null);
  });
}
