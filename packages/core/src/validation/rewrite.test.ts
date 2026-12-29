import { describe, expect, it } from 'vitest';
import type { CareerProfile } from '../types/profile.js';
import { emptyProfile } from '../types/profile.js';
import type { RewriteSuggestionOutput } from '../types/analysis.js';
import { findAnchor, validateRewrite, buildWhitelist } from './rewrite.js';
import { entityKey, extractEntities } from '../entities/index.js';

function profileWith(originalText: string, extra: Partial<CareerProfile> = {}): CareerProfile {
  return {
    ...emptyProfile(),
    experiences: [
      {
        id: 'exp-1',
        company: 'Northwind Data',
        role: 'Backend Engineer',
        period: { start: '2021-03', end: '2024-08' },
        originalText,
        bullets: [],
      },
    ],
    ...extra,
  };
}

function suggestion(over: Partial<RewriteSuggestionOutput> = {}): RewriteSuggestionOutput {
  return {
    kind: 'rewrite',
    targetRef: 'exp-1',
    original: '负责数据处理任务',
    proposed: '负责数据处理任务',
    rationale: 'aligns with the posting',
    ...over,
  };
}

describe('findAnchor', () => {
  it('finds a quote inside the claimed experience', () => {
    const profile = profileWith('负责数据处理任务，维护每日报表');
    expect(findAnchor(profile, '负责数据处理任务', 'exp-1')).toEqual({
      experienceId: 'exp-1',
      corrected: false,
    });
  });

  it('tolerates reflowed whitespace', () => {
    const profile = profileWith('Owned the   ingestion\npipeline end to end');
    expect(findAnchor(profile, 'Owned the ingestion pipeline', 'exp-1')?.experienceId).toBe('exp-1');
  });

  it('recovers when the model attributes the quote to the wrong experience', () => {
    const profile = profileWith('Owned the ingestion pipeline');
    expect(findAnchor(profile, 'Owned the ingestion pipeline', 'exp-does-not-exist')).toEqual({
      experienceId: 'exp-1',
      corrected: true,
    });
  });

  it('rejects text the user never wrote', () => {
    const profile = profileWith('Owned the ingestion pipeline');
    expect(findAnchor(profile, 'Led a team of twelve engineers', 'exp-1')).toBeNull();
  });

  it('rejects an empty quote', () => {
    expect(findAnchor(profileWith('anything'), '   ', 'exp-1')).toBeNull();
  });
});

describe('buildWhitelist', () => {
  it('includes entities from elsewhere in the profile', () => {
    const profile = profileWith('负责数据处理任务', {
      skills: [{ name: 'Flink', sourceRefs: ['exp-1'] }],
    });
    const allowed = buildWhitelist(profile, '负责数据处理任务');
    const flink = extractEntities('Flink').map(entityKey);
    expect(flink.every((k) => allowed.has(k))).toBe(true);
  });

  it('includes answers the user gave to ask_user questions', () => {
    const profile = profileWith('负责数据处理任务', {
      confirmedFacts: [
        {
          id: 'f1',
          question: '这段用的是什么数据处理框架？',
          answer: '用的是 Flink，日均 2TB',
          relatedTo: 'exp-1',
          confirmedAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    const allowed = buildWhitelist(profile, '负责数据处理任务');
    expect(extractEntities('Flink').every((e) => allowed.has(entityKey(e)))).toBe(true);
  });

  it('includes employment dates so year references are not read as invented figures', () => {
    const allowed = buildWhitelist(profileWith('负责数据处理任务'), '负责数据处理任务');
    expect(extractEntities('2021').every((e) => allowed.has(entityKey(e)))).toBe(true);
  });
});

describe('validateRewrite — the PRD reference case', () => {
  // Straight from PRD 5.2: the original PRD offered this as a good example, but
  // "Spark" appears nowhere in the resume. If the user actually used Flink, the
  // resume is now a lie that collapses in the first technical interview.
  const profile = profileWith('负责数据处理任务');

  it('blocks a technology the resume never mentioned', () => {
    const verdict = validateRewrite(
      suggestion({ proposed: '设计并维护基于 Spark 的数据处理流程' }),
      { profile },
    );
    expect(verdict.outcome).not.toBe('pass');
    if (verdict.outcome === 'retry' || verdict.outcome === 'discard') {
      expect(verdict.violations.some((v) => v.raw.toLowerCase().includes('spark'))).toBe(true);
    }
  });

  it('allows the same rewrite once the user confirms the framework', () => {
    const confirmed = profileWith('负责数据处理任务', {
      confirmedFacts: [
        {
          id: 'f1',
          question: '这段用的是什么数据处理框架？',
          answer: 'Spark',
          relatedTo: 'exp-1',
          confirmedAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    const verdict = validateRewrite(
      suggestion({ proposed: '设计并维护基于 Spark 的数据处理流程' }),
      { profile: confirmed },
    );
    expect(verdict.outcome).toBe('pass');
  });
});

describe('validateRewrite — job posting entities are never trusted', () => {
  // The single most consequential rule in the validator. A posting demanding
  // Kubernetes is not evidence the candidate has touched Kubernetes, so requirements
  // must never widen the whitelist. The ValidationContext type has no posting field
  // at all, which is what keeps this from regressing.
  it('blocks a requirement copied verbatim out of the posting', () => {
    const profile = profileWith('Deployed services with Docker Compose');
    const verdict = validateRewrite(
      suggestion({
        original: 'Deployed services with Docker Compose',
        proposed: 'Deployed services with Docker Compose and Kubernetes',
      }),
      { profile },
    );
    expect(verdict.outcome).not.toBe('pass');
  });
});

describe('validateRewrite — metrics are terminal', () => {
  const profile = profileWith('Reduced report latency for the analytics team');

  it('discards invented percentages without offering a retry', () => {
    const verdict = validateRewrite(
      suggestion({
        original: 'Reduced report latency for the analytics team',
        proposed: 'Reduced report latency by 40% for the analytics team',
      }),
      { profile },
    );
    expect(verdict.outcome).toBe('discard');
    if (verdict.outcome === 'discard') expect(verdict.reason).toBe('fabricated_metric');
  });

  it('ignores the retry budget for metric violations', () => {
    const verdict = validateRewrite(
      suggestion({
        original: 'Reduced report latency for the analytics team',
        proposed: 'Reduced report latency by 40%',
      }),
      { profile },
      { attempt: 0, maxRetries: 5 },
    );
    expect(verdict.outcome).toBe('discard');
  });

  it('accepts a number the resume already claimed', () => {
    const withNumber = profileWith('Cut p99 latency to 30ms across 12 services');
    const verdict = validateRewrite(
      suggestion({
        original: 'Cut p99 latency to 30ms across 12 services',
        proposed: 'Cut p99 latency to 30ms across 12 services in production',
      }),
      { profile: withNumber },
    );
    expect(verdict.outcome).toBe('pass');
  });

  it('accepts a unit translation of an existing number', () => {
    const withNumber = profileWith('把 p99 降到 30 毫秒');
    const verdict = validateRewrite(
      suggestion({ original: '把 p99 降到 30 毫秒', proposed: '将 p99 延迟降至 30ms' }),
      { profile: withNumber },
    );
    expect(verdict.outcome).toBe('pass');
  });
});

describe('validateRewrite — retry budget', () => {
  const profile = profileWith('Built the ingestion service');
  const offending = suggestion({
    original: 'Built the ingestion service',
    proposed: 'Built the ingestion service on Kafka',
  });

  it('asks for a retry on the first non-metric violation', () => {
    const verdict = validateRewrite(offending, { profile }, { attempt: 0, maxRetries: 1 });
    expect(verdict.outcome).toBe('retry');
  });

  it('discards once the budget is spent', () => {
    const verdict = validateRewrite(offending, { profile }, { attempt: 1, maxRetries: 1 });
    expect(verdict.outcome).toBe('discard');
    if (verdict.outcome === 'discard') expect(verdict.reason).toBe('unfounded_entities');
  });
});

describe('validateRewrite — aliases must not read as fabrication', () => {
  it('accepts the canonical name when the resume used the alias', () => {
    const profile = profileWith('Ran workloads on K8s in production');
    const verdict = validateRewrite(
      suggestion({
        original: 'Ran workloads on K8s in production',
        proposed: 'Ran production workloads on Kubernetes',
      }),
      { profile },
    );
    expect(verdict.outcome).toBe('pass');
  });
});

describe('validateRewrite — suggestion kinds', () => {
  const profile = profileWith('负责数据处理任务');

  it('passes ask_user without grounding anything, since questions assert nothing', () => {
    const verdict = validateRewrite(
      suggestion({
        kind: 'ask_user',
        proposed: undefined,
        question: '这段用的是什么数据处理框架？规模大概多少数据量？',
      }),
      { profile },
    );
    expect(verdict.outcome).toBe('pass');
  });

  it('discards ask_user with no question', () => {
    const verdict = validateRewrite(
      suggestion({ kind: 'ask_user', proposed: undefined, question: '  ' }),
      { profile },
    );
    expect(verdict.outcome).toBe('discard');
    if (verdict.outcome === 'discard') expect(verdict.reason).toBe('malformed');
  });

  it('passes reorder, which changes no wording', () => {
    const verdict = validateRewrite(
      suggestion({ kind: 'reorder', proposed: undefined }),
      { profile },
    );
    expect(verdict.outcome).toBe('pass');
  });

  it('discards a rewrite with no proposed text', () => {
    const verdict = validateRewrite(suggestion({ proposed: '   ' }), { profile });
    expect(verdict.outcome).toBe('discard');
    if (verdict.outcome === 'discard') expect(verdict.reason).toBe('malformed');
  });

  it('discards when the anchor cannot be found', () => {
    const verdict = validateRewrite(
      suggestion({ original: 'Something the user never wrote' }),
      { profile },
    );
    expect(verdict.outcome).toBe('discard');
    if (verdict.outcome === 'discard') expect(verdict.reason).toBe('anchor_not_found');
  });

  it('reports the corrected reference when the model mislabelled it', () => {
    const verdict = validateRewrite(suggestion({ targetRef: 'wrong-id' }), { profile });
    expect(verdict.outcome).toBe('pass');
    if (verdict.outcome === 'pass') expect(verdict.targetRef).toBe('exp-1');
  });
});

describe('validateRewrite — documented limitations', () => {
  // Recorded as executable notes rather than prose so they stay visible. Both are
  // covered by the third defence (diff UI), never by this validator.
  it('cannot catch semantic inflation that introduces no new entity', () => {
    const profile = profileWith('负责数据处理');
    const verdict = validateRewrite(
      suggestion({ original: '负责数据处理', proposed: '主导设计了整套数据处理架构' }),
      { profile },
    );
    // "主导设计" overstates the role, but names nothing new. Only the user can judge.
    expect(verdict.outcome).toBe('pass');
  });

  it('misses Chinese technology names absent from the lexicon', () => {
    const profile = profileWith('负责检索模块');
    const verdict = validateRewrite(
      suggestion({ original: '负责检索模块', proposed: '负责检索模块，引入了倒排压缩算法' }),
      { profile },
    );
    // Chinese carries no capitalisation signal, so unknown terms slip through.
    expect(verdict.outcome).toBe('pass');
  });
});
