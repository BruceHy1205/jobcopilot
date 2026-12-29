import { describe, expect, it } from 'vitest';
import { extractEntities, entityKey } from './extract.js';
import { normalizeEntity } from './lexicon.js';

function keysOf(text: string): string[] {
  return extractEntities(text).map(entityKey);
}

function has(text: string, kind: string, normalized: string): boolean {
  return keysOf(text).includes(`${kind}:${normalized}`);
}

describe('normalizeEntity', () => {
  it('collapses case, spacing and punctuation', () => {
    expect(normalizeEntity('Node.js')).toBe('nodejs');
    expect(normalizeEntity('NODEJS')).toBe('nodejs');
    expect(normalizeEntity('  scikit-learn ')).toBe('scikitlearn');
  });

  it('maps well-known aliases onto one canonical form', () => {
    expect(normalizeEntity('K8s')).toBe(normalizeEntity('Kubernetes'));
    expect(normalizeEntity('postgres')).toBe(normalizeEntity('PostgreSQL'));
    expect(normalizeEntity('sklearn')).toBe(normalizeEntity('scikit-learn'));
    expect(normalizeEntity('大模型')).toBe(normalizeEntity('LLM'));
    expect(normalizeEntity('检索增强问答')).toBe(normalizeEntity('RAG'));
  });

  it('resolves aliases that only exist before punctuation stripping', () => {
    expect(normalizeEntity('.NET')).toBe('dotnet');
    expect(normalizeEntity('ASP.NET')).toBe('aspnet');
  });

  it('normalises metric units so unit translations compare equal', () => {
    expect(normalizeEntity('毫秒')).toBe(normalizeEntity('ms'));
    expect(normalizeEntity('倍')).toBe(normalizeEntity('times'));
  });
});

describe('extractEntities — metrics', () => {
  it('captures bare numbers', () => {
    expect(has('handled 40 services', 'metric', '40')).toBe(true);
  });

  it('keeps the unit in the comparison key', () => {
    expect(has('cut latency by 30%', 'metric', '30%')).toBe(true);
    // A count and a percentage are different claims and must not be interchangeable.
    expect(has('cut latency by 30%', 'metric', '30')).toBe(false);
  });

  it('treats equivalent units as the same claim', () => {
    const a = keysOf('p99 dropped to 30ms');
    const b = keysOf('p99 降到 30 毫秒');
    expect(a.filter((k) => k.startsWith('metric:'))).toEqual(
      b.filter((k) => k.startsWith('metric:')),
    );
  });

  it('strips thousands separators', () => {
    expect(has('served 1,200 requests', 'metric', '1200')).toBe(true);
  });

  it('does not read version numbers as quantities', () => {
    const keys = keysOf('upgraded to Python 3.11');
    expect(keys).toContain('version:311');
    expect(keys.some((k) => k === 'metric:3' || k === 'metric:3.11')).toBe(false);
  });
});

describe('extractEntities — lexicon', () => {
  it('matches single-word technologies', () => {
    expect(has('built with Django', 'tech', normalizeEntity('Django'))).toBe(true);
  });

  it('matches multi-word technologies as one unit', () => {
    expect(has('ran Apache Spark jobs', 'tech', normalizeEntity('Apache Spark'))).toBe(true);
  });

  it('matches technologies containing punctuation', () => {
    expect(has('wrote a Node.js service', 'tech', 'nodejs')).toBe(true);
    expect(has('some C++ modules', 'tech', 'c++')).toBe(true);
  });

  it('matches Chinese technical terms by substring', () => {
    expect(has('负责向量数据库选型', 'tech', normalizeEntity('向量数据库'))).toBe(true);
  });

  it('recognises aliases as the canonical technology', () => {
    const viaAlias = has('deployed on K8s', 'tech', normalizeEntity('Kubernetes'));
    const viaName = has('deployed on Kubernetes', 'tech', normalizeEntity('Kubernetes'));
    expect(viaAlias).toBe(true);
    expect(viaName).toBe(true);
  });
});

describe('extractEntities — proper nouns', () => {
  it('captures camel case names', () => {
    expect(has('trained with PyTorch', 'proper_noun', normalizeEntity('PyTorch'))).toBe(true);
  });

  it('captures all-caps acronyms', () => {
    expect(has('exposed a gRPC and REST API', 'proper_noun', 'api')).toBe(true);
  });

  it('captures capitalised phrases, which is how invented employers surface', () => {
    expect(has('worked at Acme Robotics', 'proper_noun', normalizeEntity('Acme Robotics'))).toBe(
      true,
    );
  });

  it('ignores single sentence-initial words', () => {
    // "Designed" alone must not count, or every sentence would report a violation.
    expect(has('Designed a service', 'proper_noun', 'designed')).toBe(false);
  });
});

describe('extractEntities — hygiene', () => {
  it('returns nothing for empty input', () => {
    expect(extractEntities('')).toEqual([]);
  });

  it('deduplicates repeated mentions', () => {
    const keys = keysOf('Redis here, Redis there, Redis everywhere');
    const redis = keys.filter((k) => k === `tech:${normalizeEntity('Redis')}`);
    expect(redis).toHaveLength(1);
  });
});
