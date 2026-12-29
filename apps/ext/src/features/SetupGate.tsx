import { DEMO_PROFILE } from '@jc/core';
import { Button, Callout } from '../ui/primitives.js';
import { hydrateSettings, providerSettings } from '../storage/settings.js';
import { saveProfile } from '../storage/profile.js';

export function SetupGate({ reason }: { reason: 'no-key' | 'no-profile' }) {
  const copy =
    reason === 'no-key'
      ? {
          title: '先配一个模型',
          body:
            'RoleReady 用你自己的 API Key 直连模型，没有中间服务器。' +
            '你的简历和 JD 只会发给你指定的那个接口，我们收不到任何数据。',
          action: '去填 API Key',
        }
      : {
          title: '先把简历填进来',
          body:
            '所有分析都建立在你的真实经历上。没有简历，模型只能对着 JD 说空话。' +
            '粘贴纯文本就行，不用排版。',
          action: '去填简历',
        };

  const startDemo = async () => {
    const current = await providerSettings.getValue();
    await providerSettings.setValue(
      hydrateSettings({
        ...current,
        demoMode: true,
        mode: 'demo',
      }),
    );
    await saveProfile(DEMO_PROFILE);
  };

  return (
    <div className="space-y-3 px-1 py-6">
      <h1 className="text-[15px] font-semibold">{copy.title}</h1>
      <p className="text-[12px] leading-relaxed text-ink-500 dark:text-ink-400">{copy.body}</p>
      <Button variant="primary" onClick={() => chrome.runtime.openOptionsPage()}>
        {copy.action}
      </Button>
      <Button variant="secondary" onClick={() => void startDemo()}>
        用演示模式先走一遍流程
      </Button>
      {reason === 'no-key' ? (
        <Callout tone="neutral">
          演示模式不调用任何模型，用一份示例简历和规则生成输出，用来确认扩展能装上、主流程能点通。
          真要看 AI 质量，再去填 API Key。
        </Callout>
      ) : null}
    </div>
  );
}
