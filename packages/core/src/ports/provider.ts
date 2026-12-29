import type { ZodType } from 'zod';

/**
 * Which class of model to use. Kept abstract on purpose: PRD 7.4 requires cost to be
 * controllable per feature, so nothing in the feature code may name a concrete model.
 * The tier→model mapping lives in settings (BYOK) or on the server (hosted).
 */
export type ModelTier = 'fast' | 'deep';

export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface StructuredRequest<T> {
  schema: ZodType<T>;
  system: string;
  user: string;
  tier: ModelTier;
  signal?: AbortSignal;
}

export interface StructuredResult<T> {
  data: T;
  modelId: string;
  usage?: TokenUsage;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  tier: ModelTier;
  signal?: AbortSignal;
}

/**
 * The single seam between features and model access.
 *
 * Two implementations exist (ARCHITECTURE.md 5): one talks to the user's own API key
 * directly, the other proxies through our server. Feature code depends only on this
 * interface, which is what lets the same build serve the self-hosted and hosted
 * paths without a second bundle.
 */
export interface ModelProvider {
  generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>>;
  streamChat(request: ChatRequest): AsyncIterable<string>;
  /**
   * Optional. Providers without an embeddings API omit it, and batch ranking skips the layer.
   * Vectors are a sort signal only — they never decide that a job conflicts with the profile.
   */
  embed?(texts: string[], signal?: AbortSignal): Promise<number[][]>;
}

export class ModelProviderError extends Error {
  constructor(
    message: string,
    readonly kind:
      | 'missing_credentials'
      | 'invalid_credentials'
      | 'rate_limited'
      | 'timeout'
      | 'schema_mismatch'
      | 'quota_exhausted'
      | 'unknown',
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'ModelProviderError';
  }
}
