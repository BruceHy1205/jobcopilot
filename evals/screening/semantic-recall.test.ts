import { describe, expect, it } from 'vitest';
import {
  annotateSemanticHits,
  emptyProfile,
  NUMERIC_SCORE_RE,
  queueForReview,
  requirementLines,
  screenCandidates,
  type CareerProfile,
  type InboxItem,
} from '../../packages/core/src/index.ts';

const PAD =
  '团队会在面试里讲具体业务、协作方式和汇报关系。这里把职责和要求写完整，避免因为正文太短而被标成信息不够。补充说明只为把篇幅写够，不新增技术要求。面试会问项目取舍、协作对象和上线之后怎么看结果。';

function posting(title: string, required: string): string {
  return `岗位职责：\n完成分配的工作。\n${PAD}\n任职要求：\n${required}`.trim();
}

function profile(): CareerProfile {
  return {
    ...emptyProfile(),
    version: 2,
    targetRoles: ['AI 应用开发工程师'],
    experiences: [
      {
        id: 'exp-1',
        company: 'Example',
        role: 'AI 应用开发工程师',
        period: { start: '2020-01', end: '2024-01' },
        originalText: '把内部文档切成小段，按相似度找出相关段落再生成回答',
        bullets: [],
      },
    ],
  };
}

/**
 * Stand-in for an embedding model. It only knows two ideas, which is enough to prove
 * the sort key moves a wanted job up. A live model is whatever the user configured.
 */
function vectorFor(text: string): number[] {
  if (text.includes('切') && text.includes('相似')) return [1, 0];
  if (text.includes('销售线索')) return [0, 1];
  return [0, 0];
}

function item(id: string, addedAt: string, required: string, title = 'AI 应用开发工程师'): InboxItem {
  return {
    id,
    posting: {
      id,
      title,
      company: id,
      description: posting(title, required),
      requirements: [],
      extractedAt: addedAt,
      extractionMethod: 'manual',
    },
    sources: ['paste'],
    addedAt,
  };
}

const WANT_REQUIRED = '熟悉 Kubernetes\n熟悉 Terraform\n能把内部文档切块后按相似度检索再生成回答';
const SKIP_REQUIRED = '熟悉 Kubernetes\n熟悉 Terraform\n负责销售线索跟进和客户拜访';
const EASY_REQUIRED = '熟悉 Python';

describe('semantic sort signal', () => {
  const base = profile();
  const prioritize = item('easy', '2026-01-01T00:00:00.000Z', EASY_REQUIRED);
  const skips = [2, 3, 4, 5, 6].map((day) =>
    item(`skip-${day}`, `2026-01-0${day}T00:00:00.000Z`, SKIP_REQUIRED),
  );
  const want = item('want', '2026-01-07T00:00:00.000Z', WANT_REQUIRED);
  const items = [prioritize, ...skips, want];

  function ranked(batch: InboxItem[]) {
    return screenCandidates(base, batch, { now: new Date('2026-10-09T00:00:00.000Z'), locale: 'zh' });
  }

  it('leaves the wanted job outside the top 5 when every hit count is zero', () => {
    const view = ranked(items);
    const top = queueForReview(view, 5);
    expect(top).not.toContain('want');
    expect(view.find((candidate) => candidate.id === 'want')?.bucket).toBe('unlikely');
  });

  it('pulls the wanted job into the top 5 when requirement lines sit near the profile', () => {
    const texts = new Set<string>();
    for (const line of [base.experiences[0]!.originalText, ...items.flatMap((entry) => requirementLines(entry.posting.description))]) {
      texts.add(line);
    }
    const vectors = new Map([...texts].map((text) => [text, vectorFor(text)] as const));
    const annotated = annotateSemanticHits(base, items, vectors);
    const view = ranked(annotated);
    const top = queueForReview(view, 5);
    expect(top).toContain('want');
    expect(view[0]?.id).toBe('easy');
    expect(view.find((candidate) => candidate.id === 'want')?.bucket).toBe('unlikely');
    const wantView = view.find((candidate) => candidate.id === 'want');
    expect(wantView?.reasons.join('\n')).toContain('说法和你的经历接近');
    expect(wantView?.reasons.join('\n')).not.toMatch(NUMERIC_SCORE_RE);
    expect(view.findIndex((candidate) => candidate.id === 'want')).toBeLessThan(
      view.findIndex((candidate) => candidate.id === 'skip-2'),
    );
  });

  it('ignores hit counts that were computed for an older profile version', () => {
    const stale = items.map((entry) =>
      entry.id === 'want' ? { ...entry, semanticHits: 5, semanticForVersion: 0 } : entry,
    );
    const view = ranked(stale);
    expect(queueForReview(view, 5)).not.toContain('want');
  });
});
