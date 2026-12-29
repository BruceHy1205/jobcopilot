import { storage } from '@wxt-dev/storage';
import { AdapterConfigSchema, type AdapterConfig } from '@jc/core/adapters';

const item = storage.defineItem<AdapterConfig[]>('local:extraAdapters', {
  fallback: [],
});

export async function loadExtraAdapters(): Promise<AdapterConfig[]> {
  const raw = await item.getValue();
  return raw.filter((cfg) => AdapterConfigSchema.safeParse(cfg).success);
}

export async function saveExtraAdapters(value: AdapterConfig[]): Promise<void> {
  const parsed = value
    .map((cfg) => AdapterConfigSchema.safeParse(cfg))
    .filter((r) => r.success)
    .map((r) => r.data);
  await item.setValue(parsed);
}

export { item as extraAdaptersItem };
