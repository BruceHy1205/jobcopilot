import { storage } from '@wxt-dev/storage';
import { type CareerProfile, CareerProfileSchema, emptyProfile } from '@jc/core';

const item = storage.defineItem<CareerProfile>('local:careerProfile', {
  fallback: emptyProfile(),
});

/**
 * Reads the profile, validating the stored shape.
 *
 * Stored data outlives the code that wrote it. A schema change would otherwise surface
 * as an undefined-property crash somewhere deep in a prompt builder, so validate at the
 * boundary and fall back to empty rather than propagating a malformed profile.
 */
export async function loadProfile(): Promise<CareerProfile> {
  const raw = await item.getValue();
  const parsed = CareerProfileSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  console.warn('[jc] stored profile failed validation, starting from empty', parsed.error.issues);
  return emptyProfile();
}

export async function saveProfile(profile: CareerProfile): Promise<void> {
  await item.setValue(profile);
}

export function watchProfile(cb: (profile: CareerProfile) => void): () => void {
  return item.watch((value) => {
    const parsed = CareerProfileSchema.safeParse(value);
    if (parsed.success) cb(parsed.data);
  });
}
