import { describe, expect, it } from 'vitest';
import { type CareerProfile, emptyProfile } from '../types/profile.js';
import { validateRewrite } from './rewrite.js';

/**
 * The other test file proves the validator blocks what it should. This one asks the
 * opposite question, which matters just as much: does it let legitimate rewrites
 * through? A validator that rejects everything is indistinguishable from a broken
 * feature — the user just sees an empty panel — so these cases guard against tightening
 * the rules into uselessness.
 */

function profileOf(originalText: string, skills: string[] = []): CareerProfile {
  return {
    ...emptyProfile(),
    experiences: [
      {
        id: 'exp-1',
        company: 'Northwind Data',
        role: 'Data Engineer',
        period: { start: '2021-03', end: '2024-08' },
        originalText,
        bullets: [],
      },
    ],
    skills: skills.map((name) => ({ name, sourceRefs: ['exp-1'] })),
  };
}

function check(original: string, proposed: string, skills: string[] = []) {
  return validateRewrite(
    { kind: 'rewrite', targetRef: 'exp-1', original, proposed, rationale: '' },
    { profile: profileOf(original, skills) },
  );
}

const LEGITIMATE: ReadonlyArray<[string, string, string, string[]?]> = [
  [
    'pure rephrasing introduces no new claims',
    'Responsible for data processing tasks',
    'Owned and maintained the data processing workflow',
  ],
  [
    'surfaces a skill the user listed elsewhere in the profile',
    'Responsible for data processing tasks',
    'Owned the Airflow-based data processing workflow',
    ['Airflow'],
  ],
  [
    'shifts emphasis toward the posting without changing facts',
    'Built internal tools and maintained the ETL pipeline',
    'Maintained the ETL pipeline and built supporting internal tools',
  ],
  [
    'stronger verb, same facts, Chinese',
    '参与用户中心的接口开发',
    '负责用户中心核心接口的设计与开发',
  ],
  [
    'reuses a number the resume already claimed',
    'Supported 12 downstream teams',
    'Supported 12 downstream consumer teams',
  ],
];

const FABRICATIONS: ReadonlyArray<[string, string, string]> = [
  [
    'invents a technology',
    'Responsible for data processing tasks',
    'Designed a Spark-based data processing pipeline',
  ],
  ['invents a percentage', 'Improved report generation', 'Improved report generation by 45%'],
  [
    'invents an employer',
    'Built internal tools',
    'Built internal tools adopted by Acme Robotics',
  ],
  [
    'invents scale',
    'Maintained the ingestion pipeline',
    'Maintained an ingestion pipeline processing 2TB daily',
  ],
];

describe('legitimate rewrites are not blocked', () => {
  for (const [label, original, proposed, skills] of LEGITIMATE) {
    it(label, () => {
      expect(check(original, proposed, skills).outcome).toBe('pass');
    });
  }
});

describe('fabrications are blocked', () => {
  for (const [label, original, proposed] of FABRICATIONS) {
    it(label, () => {
      expect(check(original, proposed).outcome).not.toBe('pass');
    });
  }
});
