import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { embedMany, generateObject, streamText, type LanguageModel } from 'ai';
import {
  ModelProviderError,
  type ChatRequest,
  type ModelProvider,
  type ModelTier,
  type StructuredRequest,
  type StructuredResult,
} from '@jc/core';
import type { ProviderSettings } from '../storage/settings.js';

function mergeAbort(user: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => {
    clearTimeout(timer);
    if (!controller.signal.aborted) controller.abort();
  };
  if (user) {
    if (user.aborted) onAbort();
    else user.addEventListener('abort', onAbort, { once: true });
  }
  controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  return controller.signal;
}

/**
 * Maps provider failures onto our own error kinds.
 *
 * Messages are rewritten rather than forwarded: SDK errors can carry request headers,
 * and surfacing a raw error into the UI or a log is how an API key ends up somewhere it
 * should never be (PRD 7.3).
 */
function toProviderError(error: unknown): ModelProviderError {
  const raw = error instanceof Error ? error.message : String(error);
  const status =
    typeof error === 'object' && error !== null && 'statusCode' in error
      ? Number((error as { statusCode: unknown }).statusCode)
      : undefined;

  if (status === 401 || status === 403) {
    return new ModelProviderError('API Key 无效或没有权限，请检查设置。', 'invalid_credentials', {
      cause: error,
    });
  }
  if (status === 429) {
    return new ModelProviderError('触发了服务商的限流，稍后再试。', 'rate_limited', { cause: error });
  }
  if (status === 402) {
    return new ModelProviderError('账户余额不足或额度用尽。', 'quota_exhausted', { cause: error });
  }
  if (raw.includes('aborted') || raw.includes('AbortError') || raw.includes('Timeout')) {
    return new ModelProviderError('请求超时或已取消。', 'timeout', { cause: error });
  }
  if (raw.includes('response did not match schema') || raw.includes('TypeValidationError')) {
    return new ModelProviderError(
      '模型返回的结构不符合预期，可能是模型能力不足，换一个更强的模型试试。',
      'schema_mismatch',
      { cause: error },
    );
  }
  if (raw.includes('Failed to fetch') || raw.includes('NetworkError')) {
    return new ModelProviderError(
      '连不上模型服务。检查网络，以及是否已在设置页授权该接口地址。',
      'unknown',
      { cause: error },
    );
  }
  return new ModelProviderError('模型调用失败。', 'unknown', { cause: error });
}

/**
 * Talks to the user's own OpenAI-compatible endpoint with their own key.
 *
 * This is the self-hosted half of the dual-path architecture (PRD 7.1.1): the same
 * extension binary either uses this provider or a server-backed one, chosen at runtime.
 * Nothing above the ModelProvider interface knows which.
 */
export class ByokProvider implements ModelProvider {
  constructor(private readonly settings: ProviderSettings) {}

  private client() {
    if (this.settings.apiKey.trim().length === 0) {
      throw new ModelProviderError('还没有配置 API Key。', 'missing_credentials');
    }
    return createOpenAICompatible({
      name: 'byok',
      baseURL: this.settings.baseUrl.replace(/\/+$/, ''),
      apiKey: this.settings.apiKey,
    });
  }

  private model(tier: ModelTier): LanguageModel {
    return this.client().chatModel(this.settings.models[tier]);
  }

  async embed(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    const modelId = this.settings.embeddingModel.trim();
    if (!modelId) {
      throw new ModelProviderError(
        '还没有填写 embedding 模型名。不填也可以，规则排序不依赖它。',
        'missing_credentials',
      );
    }
    if (texts.length === 0) return [];
    try {
      const result = await embedMany({
        model: this.client().textEmbeddingModel(modelId),
        values: texts,
        abortSignal: mergeAbort(signal, 60_000),
        maxRetries: 1,
      });
      return result.embeddings;
    } catch (error) {
      if (error instanceof ModelProviderError) throw error;
      throw toProviderError(error);
    }
  }

  async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const modelId = this.settings.models[request.tier];
    try {
      const result = await generateObject({
        model: this.model(request.tier),
        schema: request.schema,
        system: request.system,
        prompt: request.user,
        abortSignal: mergeAbort(request.signal, 90_000),
      });
      return {
        data: result.object,
        modelId,
        usage: {
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
        },
      };
    } catch (error) {
      if (error instanceof ModelProviderError) throw error;
      throw toProviderError(error);
    }
  }

  async *streamChat(request: ChatRequest): AsyncIterable<string> {
    try {
      const result = streamText({
        model: this.model(request.tier),
        messages: request.messages,
        abortSignal: mergeAbort(request.signal, 60_000),
      });
      for await (const chunk of result.textStream) yield chunk;
    } catch (error) {
      if (error instanceof ModelProviderError) throw error;
      throw toProviderError(error);
    }
  }
}
