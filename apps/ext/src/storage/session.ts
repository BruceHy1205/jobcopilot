import { storage } from '@wxt-dev/storage';
import type { CramSheet, InterviewPrep, JobFit, JobPosting, RewriteResult } from '@jc/core';
import type { ApplicationStatus } from '@jc/core';

export interface PersistedAnalysis {
  posting: JobPosting;
  fit: JobFit;
  rewrite: RewriteResult | null;
  prep: InterviewPrep | null;
  cram: CramSheet | null;
  droppedEvidenceCount: number;
  synthesizedLandmines: number;
  outcome?: ApplicationStatus;
}

const item = storage.defineItem<PersistedAnalysis | null>('local:activeAnalysis', {
  fallback: null,
});

export async function loadActiveAnalysis(): Promise<PersistedAnalysis | null> {
  return item.getValue();
}

export async function saveActiveAnalysis(value: PersistedAnalysis | null): Promise<void> {
  await item.setValue(value);
}
