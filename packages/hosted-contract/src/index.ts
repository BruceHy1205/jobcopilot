/**
 * Contract between the open-source client and a future closed-source hosted API.
 *
 * This package is types and constants only. There is no server implementation in
 * this repository (OPEN-SOURCE-STRATEGY.md: the server stays unpublished).
 * `@jc/ext`'s HostedProvider speaks this shape and fails closed when unconfigured.
 */
export const HOSTED_API_VERSION = 1;

export type HostedTier = 'fast' | 'deep';

export interface HostedGenerateRequest {
  apiVersion: typeof HOSTED_API_VERSION;
  schemaName: string;
  system: string;
  user: string;
  tier: HostedTier;
}

export interface HostedGenerateResponse<T> {
  data: T;
  modelId: string;
  usage?: { inputTokens?: number; outputTokens?: number };
  credits?: { remaining: number; resetsAt?: string };
}

export interface HostedCreditBalance {
  remaining: number;
  resetsAt?: string;
}

/** Credit costs the client may display. The server is the source of truth. */
export const CREDIT_COSTS = {
  diagnose: 1,
  rewrite: 3,
  interviewPrep: 3,
  cram: 2,
  mockTurn: 2,
  mockFeedback: 3,
  jdParse: 1,
} as const;

export const HOSTED_PATHS = {
  generate: '/v1/generate',
  stream: '/v1/stream',
  credits: '/v1/credits',
  adapters: '/v1/adapters',
} as const;
