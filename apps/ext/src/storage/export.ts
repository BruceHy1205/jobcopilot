import type { CareerProfile, MockInterview, ScreeningInbox } from '@jc/core';
import type { PersistedAnalysis } from './session.js';

/**
 * Settings that are safe to leave the machine.
 *
 * The API key is intentionally not a field here. An empty-string placeholder would
 * still be a secret-shaped key in the JSON, and a future reader might fill it back in.
 */
export interface PublicSettings {
  baseUrl: string;
  models: Record<string, string>;
  embeddingModel: string;
  demoMode: boolean;
  mode: string;
  locale: string;
}

export interface ExportPayload {
  version: 1;
  exportedAt: string;
  profile: CareerProfile;
  settings: PublicSettings;
  analysis: PersistedAnalysis | null;
  mock: MockInterview | null;
  screening: ScreeningInbox | null;
}

export function publicSettings(settings: {
  baseUrl: string;
  apiKey?: string;
  models: Record<string, string>;
  embeddingModel?: string;
  demoMode: boolean;
  mode?: string;
  locale?: string;
  hostedBaseUrl?: string;
  hostedToken?: string;
  sentryDsn?: string;
}): PublicSettings {
  return {
    baseUrl: settings.baseUrl,
    models: settings.models,
    embeddingModel: settings.embeddingModel ?? '',
    demoMode: settings.demoMode === true,
    mode: settings.mode ?? 'byok',
    locale: settings.locale ?? 'zh',
  };
}

export function buildExportPayload(input: {
  profile: CareerProfile;
  settings: Parameters<typeof publicSettings>[0];
  analysis: PersistedAnalysis | null;
  mock: MockInterview | null;
  screening: ScreeningInbox | null;
  now?: Date;
}): ExportPayload {
  return {
    version: 1,
    exportedAt: (input.now ?? new Date()).toISOString(),
    profile: input.profile,
    settings: publicSettings(input.settings),
    analysis: input.analysis,
    mock: input.mock,
    screening: input.screening,
  };
}
