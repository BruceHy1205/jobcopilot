import { useEffect, useState } from 'react';
import { ModelProviderError } from '@jc/core';
import { Badge, Button, Callout, Card, Input, SectionTitle, Spinner } from '../../ui/primitives.js';
import {
  DEFAULT_PROVIDER_SETTINGS,
  PROVIDER_PRESETS,
  effectiveMode,
  hydrateSettings,
  type ProviderMode,
  type ProviderSettings,
  providerSettings,
} from '../../storage/settings.js';
import { ByokProvider } from '../../provider/byok.js';
import {
  hasEndpointPermission,
  requestEndpointPermission,
  revokeEndpointPermission,
} from '../../provider/permissions.js';

type TestState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'ok'; reply: string }
  | { kind: 'failed'; message: string };

export function ProviderSettingsForm() {
  const [draft, setDraft] = useState<ProviderSettings>(DEFAULT_PROVIDER_SETTINGS);
  const [granted, setGranted] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: 'idle' });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void (async () => {
      const stored = hydrateSettings(await providerSettings.getValue());
      setDraft(stored);
      setGranted(await hasEndpointPermission(stored.baseUrl));
    })();
  }, []);

  const update = (patch: Partial<ProviderSettings>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setSaved(false);
    setTest({ kind: 'idle' });
  };

  const save = async () => {
    await providerSettings.setValue(draft);
    setSaved(true);
  };

  /**
   * Grant and verify in one click.
   *
   * Chrome only accepts `permissions.request` inside a user gesture, so the grant has to
   * happen here rather than lazily at first use — and without it the request fails on
   * CORS with an error that looks nothing like a permissions problem.
   */
  const grantAndTest = async () => {
    setTest({ kind: 'running' });

    const ok = granted || (await requestEndpointPermission(draft.baseUrl));
    setGranted(ok);
    if (!ok) {
      setTest({ kind: 'failed', message: '没有拿到该接口地址的访问授权，请求发不出去。' });
      return;
    }

    await providerSettings.setValue(draft);
    setSaved(true);

    try {
      const provider = new ByokProvider(draft);
      let reply = '';
      for await (const chunk of provider.streamChat({
        messages: [{ role: 'user', content: '回复"ok"两个字符，不要其他内容。' }],
        tier: 'fast',
      })) {
        reply += chunk;
        if (reply.length > 20) break;
      }
      setTest({ kind: 'ok', reply: reply.trim().slice(0, 40) });
    } catch (error) {
      setTest({
        kind: 'failed',
        message: error instanceof ModelProviderError ? error.message : '调用失败。',
      });
    }
  };

  return (
    <section className="space-y-3">
      <div>
        <SectionTitle hint="选一个填好默认值">服务商预设</SectionTitle>
        <div className="flex flex-wrap gap-1.5">
          {PROVIDER_PRESETS.map((preset) => (
            <Button
              key={preset.label}
              size="sm"
              variant={draft.baseUrl === preset.baseUrl ? 'primary' : 'secondary'}
              title={preset.hint}
              onClick={() =>
                update({
                  baseUrl: preset.baseUrl,
                  models: { fast: preset.fast, deep: preset.deep },
                })
              }
            >
              {preset.label}
            </Button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-ink-400">
          {PROVIDER_PRESETS.find((p) => p.baseUrl === draft.baseUrl)?.hint ??
            '任何 OpenAI 兼容接口都可以，自己填也行。'}
        </p>
      </div>

      <Card className="space-y-2.5">
        <label className="flex items-start gap-2.5 rounded-md bg-ink-50 px-2.5 py-2 dark:bg-ink-800/40">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={draft.demoMode}
            onChange={(e) => {
              const next = {
                ...draft,
                demoMode: e.target.checked,
                mode: (e.target.checked ? 'demo' : 'byok') as ProviderSettings['mode'],
              };
              setDraft(next);
              setSaved(false);
              setTest({ kind: 'idle' });
              void providerSettings.setValue(next).then(() => setSaved(true));
            }}
          />
          <span>
            <span className="block text-[12px] font-medium">演示模式</span>
            <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-400">
              不调用任何模型，用规则生成一份示例诊断。没有 API Key 时也能把主流程点通。
            </span>
          </span>
        </label>

        <label className="block">
          <span className="mb-1 block text-[12px] font-medium">接入方式</span>
          <select
            className="h-[30px] w-full rounded-md border border-ink-200 bg-white px-2 text-[13px] dark:border-ink-700 dark:bg-ink-900"
            value={effectiveMode(draft)}
            onChange={(e) => {
              const mode = e.target.value as ProviderMode;
              update({
                mode,
                demoMode: mode === 'demo',
              });
            }}
          >
            <option value="demo">演示（不调用模型）</option>
            <option value="byok">自有 API Key（开源自用）</option>
            <option value="hosted">托管服务（海外 SaaS，尚未开放）</option>
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-[12px] font-medium">接口地址</span>
          <Input
            value={draft.baseUrl}
            placeholder="https://api.example.com/v1"
            onChange={(e) => update({ baseUrl: e.target.value })}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[12px] font-medium">API Key</span>
          <Input
            type="password"
            value={draft.apiKey}
            placeholder="tp-..."
            autoComplete="off"
            onChange={(e) => update({ apiKey: e.target.value })}
          />
          <span className="mt-1 block text-[11px] text-ink-400">
            只存在这台浏览器的本地存储里，不会同步到你的 Google 账号，也不会发到任何第三方。
          </span>
        </label>

        <div className="flex gap-2">
          <label className="block flex-1">
            <span className="mb-1 block text-[12px] font-medium">
              轻量模型 <span className="font-normal text-ink-400">诊断用</span>
            </span>
            <Input
              value={draft.models.fast}
              onChange={(e) => update({ models: { ...draft.models, fast: e.target.value } })}
            />
          </label>
          <label className="block flex-1">
            <span className="mb-1 block text-[12px] font-medium">
              强模型 <span className="font-normal text-ink-400">改写与面试用</span>
            </span>
            <Input
              value={draft.models.deep}
              onChange={(e) => update({ models: { ...draft.models, deep: e.target.value } })}
            />
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-[12px] font-medium">
            Embedding 模型 <span className="font-normal text-ink-400">可选</span>
          </span>
          <Input
            value={draft.embeddingModel}
            placeholder="留空则只用规则排序，例如 text-embedding-3-small"
            onChange={(e) => update({ embeddingModel: e.target.value })}
          />
          <span className="mt-1 block text-[11px] text-ink-400">
            只在你点「按语义再排」时使用，会把任职要求和经历原文发给这个接口。MiMo Token Plan 不提供 embedding，留空即可。
          </span>
        </label>

        <div className="flex gap-2">
          <label className="block flex-1">
            <span className="mb-1 block text-[12px] font-medium">Prompt 语言</span>
            <select
              className="h-[30px] w-full rounded-md border border-ink-200 bg-white px-2 text-[13px] dark:border-ink-700 dark:bg-ink-900"
              value={draft.locale}
              onChange={(e) => update({ locale: e.target.value as ProviderSettings['locale'] })}
            >
              <option value="zh">中文</option>
              <option value="en">English (rewritten prompts, not a translation)</option>
            </select>
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-[12px] font-medium">托管 API（海外 SaaS，可选）</span>
          <Input
            value={draft.hostedBaseUrl}
            placeholder="https://api.example.com"
            onChange={(e) => update({ hostedBaseUrl: e.target.value })}
          />
          <span className="mt-1 block text-[11px] text-ink-400">
            本仓库不含服务端。填了地址也只是预留接口；没有 token 时会明确失败并走 BYOK。
          </span>
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium">托管登录 token</span>
          <Input
            type="password"
            value={draft.hostedToken}
            autoComplete="off"
            onChange={(e) => update({ hostedToken: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium">错误监控 DSN（可选）</span>
          <Input
            value={draft.sentryDsn}
            placeholder="默认关闭，填写也不会在当前版本发网络请求"
            autoComplete="off"
            onChange={(e) => update({ sentryDsn: e.target.value })}
          />
          <span className="mt-1 block text-[11px] text-ink-400">
            未填写则完全无上报。即使填写，当前构建也只走白名单脱敏骨架，不会打包 Sentry SDK。
          </span>
        </label>
      </Card>

      {draft.demoMode ? (
        <Callout tone="warn" title="演示模式已开">
          侧边栏会走规则输出，不会发网络请求。关掉演示模式并填好 Key 之后，「保存并测试连接」才有意义。
        </Callout>
      ) : null}
      {effectiveMode(draft) === 'hosted' ? (
        <Callout tone="neutral" title="托管服务尚未开放">
          本仓库不含服务端。没有 token 时会明确失败。开源自用请选「自有 API Key」。
        </Callout>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          disabled={draft.demoMode || effectiveMode(draft) === 'hosted' || test.kind === 'running'}
          onClick={() => void grantAndTest()}
        >
          {test.kind === 'running' ? (
            <>
              <Spinner /> 正在测试
            </>
          ) : (
            '保存并测试连接'
          )}
        </Button>
        <Button variant="secondary" onClick={() => void save()}>
          只保存
        </Button>
        {granted ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void revokeEndpointPermission(draft.baseUrl).then(() => setGranted(false))}
          >
            撤销该地址的访问授权
          </Button>
        ) : null}
        {saved && test.kind === 'idle' ? <Badge tone="good">已保存</Badge> : null}
      </div>

      {test.kind === 'ok' ? (
        <Callout tone="good" title="连接正常">
          模型回复：{test.reply || '（空）'}
        </Callout>
      ) : null}
      {test.kind === 'failed' ? (
        <Callout tone="bad" title="连接失败">
          {test.message}
        </Callout>
      ) : null}
    </section>
  );
}
