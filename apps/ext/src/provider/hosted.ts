import {
  ModelProviderError,
  type ChatRequest,
  type ModelProvider,
  type StructuredRequest,
  type StructuredResult,
} from '@jc/core';
import { HOSTED_API_VERSION, HOSTED_PATHS } from '@jc/hosted-contract';
import type { ProviderSettings } from '../storage/settings.js';
import { originPatternOf, hasEndpointPermission } from './permissions.js';

/**
 * Talks to a future closed-source API. Fails closed when unconfigured so the
 * open-source client never silently phones home (OPEN-SOURCE-STRATEGY.md §4).
 */
export class HostedProvider implements ModelProvider {
  constructor(private readonly settings: ProviderSettings) {}

  private base(): string {
    return this.settings.hostedBaseUrl.replace(/\/+$/, '');
  }

  async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    if (this.settings.hostedToken.trim().length === 0) {
      throw new ModelProviderError(
        '托管服务还没有登录。开源自用请改用自己的 API Key，或先开演示模式。',
        'missing_credentials',
      );
    }

    const pattern = originPatternOf(this.base());
    if (!pattern) {
      throw new ModelProviderError('托管 API 地址无效。', 'unknown');
    }
    const granted = await hasEndpointPermission(this.base());
    if (!granted) {
      throw new ModelProviderError('没有拿到托管 API 地址的访问授权。请先在设置页授权。', 'unknown');
    }

    let response: Response;
    try {
      response = await fetch(`${this.base()}${HOSTED_PATHS.generate}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.settings.hostedToken}`,
        },
        body: JSON.stringify({
          apiVersion: HOSTED_API_VERSION,
          schemaName: 'structured',
          system: request.system,
          user: request.user,
          tier: request.tier,
        }),
        signal: request.signal,
      });
    } catch (error) {
      if (error instanceof ModelProviderError) throw error;
      throw new ModelProviderError(
        '连不上托管 API。服务端未部署时请改用 BYOK。',
        'unknown',
        { cause: error },
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new ModelProviderError('托管登录已失效，请重新登录。', 'invalid_credentials');
    }
    if (response.status === 402) {
      throw new ModelProviderError('托管额度已用完。', 'quota_exhausted');
    }
    if (response.status === 429) {
      throw new ModelProviderError('托管接口限流，稍后再试。', 'rate_limited');
    }
    if (!response.ok) {
      throw new ModelProviderError('托管服务返回了错误。', 'unknown');
    }

    const body = (await response.json()) as { data: unknown; modelId?: string };
    return {
      data: request.schema.parse(body.data) as T,
      modelId: body.modelId ?? 'hosted',
    };
  }

  async *streamChat(_request: ChatRequest): AsyncIterable<string> {
    throw new ModelProviderError(
      '托管流式接口尚未开放。请改用 BYOK 做模拟面试。',
      'unknown',
    );
    yield '';
  }
}
