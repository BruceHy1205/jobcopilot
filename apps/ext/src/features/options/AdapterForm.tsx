import { useEffect, useState } from 'react';
import { AdapterConfigSchema, type AdapterConfig } from '@jc/core/adapters';
import { Badge, Button, Callout, SectionTitle, Textarea } from '../../ui/primitives.js';
import { loadExtraAdapters, saveExtraAdapters } from '../../storage/adapters.js';

const EXAMPLE = `{
  "id": "example-board",
  "version": 1,
  "urlPatterns": ["https://jobs.example.com/*"],
  "selectors": {
    "title": ["h1"],
    "company": [".company-name"],
    "description": ["article"]
  }
}`;

export function AdapterForm() {
  const [text, setText] = useState('[]');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void loadExtraAdapters().then((list) => setText(JSON.stringify(list, null, 2)));
  }, []);

  const save = async () => {
    setError(null);
    try {
      const parsed: unknown = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const adapters: AdapterConfig[] = [];
      for (const item of list) {
        const result = AdapterConfigSchema.safeParse(item);
        if (!result.success) {
          setError('JSON 不是合法的 AdapterConfig（只要选择器数据，不要函数）。');
          return;
        }
        adapters.push(result.data);
      }
      await saveExtraAdapters(adapters);
      setSaved(true);
    } catch {
      setError('不是合法 JSON。');
    }
  };

  return (
    <section className="space-y-3">
      <SectionTitle hint="数据，不是代码">额外适配器</SectionTitle>
      <p className="text-[12px] leading-relaxed text-ink-500 dark:text-ink-400">
        主扩展只内置 Greenhouse / Lever / Indeed / Ashby 和通用兜底。国内站点（如 Boss直聘）请把 JSON
        贴在这里，不会随默认安装分发。模板见仓库 <code>docs/adapters/TEMPLATE.json</code>。
      </p>
      <Textarea rows={14} value={text} onChange={(e) => { setText(e.target.value); setSaved(false); }} />
      {error ? <Callout tone="bad">{error}</Callout> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => void save()}>
          保存适配器
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setText(EXAMPLE);
            setSaved(false);
          }}
        >
          填入模板
        </Button>
        {saved ? <Badge tone="good">已保存</Badge> : null}
      </div>
    </section>
  );
}
