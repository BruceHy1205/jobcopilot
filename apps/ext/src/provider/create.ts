import { DemoProvider, type CareerProfile, type JobFit, type JobPosting, type ModelProvider } from '@jc/core';
import { effectiveMode, type ProviderSettings } from '../storage/settings.js';
import { ByokProvider } from './byok.js';
import { HostedProvider } from './hosted.js';

export function createProvider(
  settings: ProviderSettings,
  ctx: {
    profile: CareerProfile;
    posting?: JobPosting | null;
    fit?: JobFit | null;
  },
): ModelProvider {
  switch (effectiveMode(settings)) {
    case 'demo':
      return new DemoProvider(ctx);
    case 'hosted':
      return new HostedProvider(settings);
    default:
      return new ByokProvider(settings);
  }
}
