import type { ModelTier, PromptLocale } from '@jc/core';

/**
 * BYOK credentials and model routing.
 *
 * Any OpenAI-compatible endpoint works, which is the point: one code path reaches
 * Xiaomi MiMo, DeepSeek, Qwen, Kimi, OpenRouter, a local Ollama, or OpenAI itself.
 * Writing a bespoke adapter per vendor would be a permanent maintenance tax for no user benefit.
 */
export type ProviderMode = 'demo' | 'byok' | 'hosted';

export interface ProviderSettings {
  baseUrl: string;
  apiKey: string;
  /** Cheap model for diagnosis, stronger model for rewriting and interviews (PRD 7.4). */
  models: Record<ModelTier, string>;
  /** Optional. Empty means batch ranking stays on rules and never calls an embeddings API. */
  embeddingModel: string;
  /**
   * When true, no vendor call is made. The UI is driven by DemoProvider so the
   * main flow can be walked without an API key (blocked-dependency fallback).
   */
  demoMode: boolean;
  mode: ProviderMode;
  locale: PromptLocale;
  hostedBaseUrl: string;
  hostedToken: string;
  /** Empty by default — telemetry is opt-in and still sanitized. */
  sentryDsn: string;
}

export const DEFAULT_PROVIDER_SETTINGS: ProviderSettings = {
  baseUrl: 'https://token-plan-cn.xiaomimimo.com/v1',
  apiKey: '',
  models: { fast: 'mimo-v2.6-flash', deep: 'mimo-v2.6-pro' },
  embeddingModel: '',
  demoMode: false,
  mode: 'byok',
  locale: 'zh',
  hostedBaseUrl: '',
  hostedToken: '',
  sentryDsn: '',
};

/** Factory default before MiMo Token Plan. Migrated only when the user never set a key. */
const LEGACY_DEEPSEEK_DEFAULT = {
  baseUrl: 'https://api.deepseek.com/v1',
  fast: 'deepseek-chat',
  deep: 'deepseek-chat',
} as const;

export function hydrateSettings(raw: Partial<ProviderSettings> | null | undefined): ProviderSettings {
  const base = raw ?? {};
  const storedFast = base.models?.fast ?? LEGACY_DEEPSEEK_DEFAULT.fast;
  const storedDeep = base.models?.deep ?? LEGACY_DEEPSEEK_DEFAULT.deep;
  const untouchedDeepSeekDefault =
    (base.apiKey ?? '').trim().length === 0 &&
    base.baseUrl === LEGACY_DEEPSEEK_DEFAULT.baseUrl &&
    storedFast === LEGACY_DEEPSEEK_DEFAULT.fast &&
    storedDeep === LEGACY_DEEPSEEK_DEFAULT.deep;
  const seeded: Partial<ProviderSettings> = untouchedDeepSeekDefault
    ? { ...base, baseUrl: DEFAULT_PROVIDER_SETTINGS.baseUrl, models: { ...DEFAULT_PROVIDER_SETTINGS.models } }
    : base;
  const next: ProviderSettings = {
    ...DEFAULT_PROVIDER_SETTINGS,
    ...seeded,
    models: { ...DEFAULT_PROVIDER_SETTINGS.models, ...seeded.models },
  };
  if (typeof next.embeddingModel !== 'string') next.embeddingModel = '';
  if (next.demoMode) next.mode = 'demo';
  return next;
}

export function isConfigured(settings: ProviderSettings): boolean {
  const mode = effectiveMode(settings);
  if (mode === 'demo') return true;
  if (mode === 'hosted') return settings.hostedToken.trim().length > 0;
  return settings.apiKey.trim().length > 0 && settings.baseUrl.trim().length > 0;
}

export function effectiveMode(settings: ProviderSettings): ProviderMode {
  if (settings.demoMode || settings.mode === 'demo') return 'demo';
  if (settings.mode === 'hosted') return 'hosted';
  return 'byok';
}

/** Presets so the first-run experience is not an empty box and a shrug. */
export const PROVIDER_PRESETS: ReadonlyArray<{
  label: string;
  baseUrl: string;
  fast: string;
  deep: string;
  hint: string;
}> = [
  {
    label: '小米 MiMo Token Plan',
    baseUrl: 'https://token-plan-cn.xiaomimimo.com/v1',
    fast: 'mimo-v2.6-flash',
    deep: 'mimo-v2.6-pro',
    hint: '国内可直连。Key 以 tp- 或 ttp- 开头，不能用按量付费的 sk-',
  },
  {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    fast: 'deepseek-chat',
    deep: 'deepseek-chat',
    hint: '国内可直连，价格低，中文表现好',
  },
  {
    label: '阿里云百炼（通义千问）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    fast: 'qwen-plus',
    deep: 'qwen-max',
    hint: '国内可直连，有免费额度',
  },
  {
    label: '月之暗面 Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    fast: 'moonshot-v1-8k',
    deep: 'moonshot-v1-32k',
    hint: '国内可直连，长上下文',
  },
  {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    fast: 'openai/gpt-4o-mini',
    deep: 'anthropic/claude-sonnet-4',
    hint: '一个 key 用多家模型，需要能访问境外网络',
  },
  {
    label: '本地 Ollama',
    baseUrl: 'http://localhost:11434/v1',
    fast: 'qwen2.5:7b',
    deep: 'qwen2.5:14b',
    hint: '完全离线，简历不出本机；效果取决于本地模型',
  },
];
