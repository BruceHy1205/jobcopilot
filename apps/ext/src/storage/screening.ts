import { storage } from '@wxt-dev/storage';
import { emptyInbox, ScreeningInboxSchema, type ScreeningInbox } from '@jc/core';

const inboxItem = storage.defineItem<ScreeningInbox>('local:screeningInbox', {
  fallback: emptyInbox(),
});

const modeItem = storage.defineItem<'single' | 'batch'>('local:panelMode', {
  fallback: 'single',
});

export async function loadScreeningInbox(): Promise<ScreeningInbox> {
  const raw = await inboxItem.getValue();
  const parsed = ScreeningInboxSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  console.warn('[jc] stored screening inbox failed validation, starting empty', parsed.error.issues);
  return emptyInbox();
}

export async function saveScreeningInbox(value: ScreeningInbox): Promise<void> {
  const parsed = ScreeningInboxSchema.safeParse(value);
  if (!parsed.success) {
    console.warn('[jc] refused to store an invalid screening inbox', parsed.error.issues);
    return;
  }
  await inboxItem.setValue(parsed.data);
}

export async function loadPanelMode(): Promise<'single' | 'batch'> {
  const value = await modeItem.getValue();
  return value === 'batch' ? 'batch' : 'single';
}

export async function savePanelMode(mode: 'single' | 'batch'): Promise<void> {
  await modeItem.setValue(mode);
}
