import { useEffect, useState } from 'react';
import type { CareerProfile } from '@jc/core';
import { emptyProfile } from '@jc/core';
import {
  DEFAULT_PROVIDER_SETTINGS,
  hydrateSettings,
  type ProviderSettings,
  providerSettings,
} from '../storage/settings.js';
import { loadProfile, watchProfile } from '../storage/profile.js';

export interface Stored {
  settings: ProviderSettings;
  profile: CareerProfile;
  setProfile: (profile: CareerProfile) => void;
  loading: boolean;
}

/**
 * Loads settings and profile, then keeps them in sync.
 *
 * Watching matters because the options page runs in a separate document: without it, a
 * user who pastes an API key and comes back to the panel would still be told to go
 * configure one.
 */
export function useStored(): Stored {
  const [settings, setSettings] = useState<ProviderSettings>(DEFAULT_PROVIDER_SETTINGS);
  const [profile, setProfile] = useState<CareerProfile>(emptyProfile());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [nextSettings, nextProfile] = await Promise.all([
        providerSettings.getValue(),
        loadProfile(),
      ]);
      if (!active) return;
      setSettings(hydrateSettings(nextSettings));
      setProfile(nextProfile);
      setLoading(false);
    })();

    const unwatchSettings = providerSettings.watch((value) => {
      if (value) setSettings(hydrateSettings(value));
    });
    const unwatchProfile = watchProfile(setProfile);

    return () => {
      active = false;
      unwatchSettings();
      unwatchProfile();
    };
  }, []);

  return { settings, profile, setProfile, loading };
}
