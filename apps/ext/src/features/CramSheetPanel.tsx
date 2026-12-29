import type { CramSheet } from '@jc/core';
import { Button, Card, EmptyState, SectionTitle, Spinner } from '../ui/primitives.js';

export function CramSheetPanel({
  sheet,
  busy,
  onGenerate,
}: {
  sheet: CramSheet | null;
  busy: boolean;
  onGenerate: () => void;
}) {
  if (!sheet) {
    return (
      <div className="space-y-3">
        <EmptyState title="还没有突击清单">
          不是学习路线。目标是面试被问到时不露怯，以及真的不会时怎么诚实地说。
        </EmptyState>
        <Button variant="primary" className="w-full" disabled={busy} onClick={onGenerate}>
          {busy ? (
            <>
              <Spinner /> 正在整理
            </>
          ) : (
            '生成面试突击清单'
          )}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {sheet.items.map((item, i) => (
        <Card key={i} className="space-y-2">
          <div>
            <h3 className="text-[13px] font-semibold">{item.topic}</h3>
            <p className="mt-0.5 text-[11px] text-ink-400">{item.whyItMatters}</p>
          </div>
          <div>
            <SectionTitle>面试够用的最小认知</SectionTitle>
            <ul className="space-y-1">
              {item.mustKnow.map((line, j) => (
                <li key={j} className="text-[12px] leading-relaxed">
                  · {line}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="text-[11px] text-ink-400">最可能的问法</div>
            <p className="text-[12px] font-medium">{item.likelyQuestion}</p>
          </div>
          <div className="rounded-md bg-ink-100 px-2.5 py-2 dark:bg-ink-800">
            <div className="text-[11px] font-medium text-ink-500 dark:text-ink-400">
              真的不会时，可以这样说
            </div>
            <p className="mt-0.5 text-[12px] leading-relaxed">{item.honestFallback}</p>
          </div>
        </Card>
      ))}
      <Button variant="secondary" className="w-full" disabled={busy} onClick={onGenerate}>
        {busy ? '正在重新整理' : '重新生成'}
      </Button>
      <Button
        variant="ghost"
        className="w-full"
        onClick={() => {
          const text = sheet.items
            .map(
              (item) =>
                `${item.topic}\n${item.mustKnow.map((line) => `· ${line}`).join('\n')}\n不会时可以说：${item.honestFallback}`,
            )
            .join('\n\n');
          void navigator.clipboard.writeText(text);
        }}
      >
        复制突击清单
      </Button>
    </div>
  );
}
