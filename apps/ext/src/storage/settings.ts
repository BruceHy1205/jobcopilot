import { storage } from '@wxt-dev/storage';
import { DEFAULT_PROVIDER_SETTINGS, type ProviderSettings } from './provider-config.js';

export {
  DEFAULT_PROVIDER_SETTINGS,
  PROVIDER_PRESETS,
  effectiveMode,
  hydrateSettings,
  isConfigured,
  type ProviderMode,
  type ProviderSettings,
} from './provider-config.js';

/**
 * `local:` not `sync:`. Chrome's sync storage replicates through Google's servers, and
 * an API key the user pasted must not leave their machine (PRD 7.3). The convenience of
 * cross-device sync is not worth silently exfiltrating a credential.
 */
export const providerSettings = storage.defineItem<ProviderSettings>('local:providerSettings', {
  fallback: DEFAULT_PROVIDER_SETTINGS,
});
