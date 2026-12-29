import { useState } from 'react';
import { cx } from '../../src/ui/primitives.js';
import { ProviderSettingsForm } from '../../src/features/options/ProviderSettingsForm.js';
import { ProfileEditor } from '../../src/features/options/ProfileEditor.js';
import { DataControls } from '../../src/features/options/DataControls.js';
import { AdapterForm } from '../../src/features/options/AdapterForm.js';

type Tab = 'model' | 'profile' | 'adapters' | 'data';

export function App() {
  const [tab, setTab] = useState<Tab>('model');

  return (
    <div className="mx-auto max-w-3xl px-5 py-6">
      <header className="mb-5">
        <h1 className="text-[17px] font-semibold">RoleReady 设置</h1>
        <p className="mt-1 text-[12px] text-ink-400">
          所有数据都存在这台浏览器本地。简历和 JD 只会发给你自己配置的模型接口。
        </p>
      </header>

      <nav className="mb-4 flex gap-1 border-b border-ink-200 dark:border-ink-800">
        {(
          [
            ['model', '模型接入'],
            ['profile', '我的简历'],
            ['adapters', '适配器'],
            ['data', '数据'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={cx(
              '-mb-px border-b-2 px-3 py-2 text-[13px] font-medium transition-colors',
              tab === value
                ? 'border-accent-600 text-accent-700 dark:text-accent-300'
                : 'border-transparent text-ink-400 hover:text-ink-600 dark:hover:text-ink-200',
            )}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === 'model' ? <ProviderSettingsForm /> : null}
      {tab === 'profile' ? <ProfileEditor /> : null}
      {tab === 'adapters' ? <AdapterForm /> : null}
      {tab === 'data' ? <DataControls /> : null}
    </div>
  );
}
