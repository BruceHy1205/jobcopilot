import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CareerProfileSchema,
  DURATION_PROMISE_RE,
  JobFitOutputSchema,
  JobPostingSchema,
  NUMERIC_SCORE_RE,
  cramSheetCn,
  demoCram,
  demoInterview,
  demoJobFit,
  demoRewrites,
  fillMissingLandmines,
  gapDiagnosisCn,
  profileTextCorpus,
  promptCatalog,
  pruneUngroundedEvidence,
  validateRewrite,
} from '../packages/core/src/index.ts';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

interface Fixture {
  id: string;
  scenario: string;
  profile: unknown;
  posting: unknown;
}

function loadFixtures(): Fixture[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as Fixture);
}

/**
 * Property assertions from ARCHITECTURE.md §4.2 that do not call a model.
 *
 * The demo synthesizer is the stand-in so CI stays free. When you have a key,
 * `pnpm eval` runs the same fixtures through a live provider.
 */
describe('eval fixtures — offline properties', () => {
  const fixtures = loadFixtures();

  it('ships the five scenarios the architecture asked for', () => {
    expect(fixtures.map((f) => f.id).sort()).toEqual(
      ['career-switch', 'clear-mismatch', 'long-jd', 'strong-match', 'vague-jd'].sort(),
    );
  });

  for (const fixture of fixtures) {
    describe(fixture.id, () => {
      const profile = CareerProfileSchema.parse(fixture.profile);
      const posting = JobPostingSchema.parse(fixture.posting);
      const fit = demoJobFit(profile, posting);

      it('fits the JobFit schema and refuses a numeric score', () => {
        expect(JobFitOutputSchema.parse(fit)).toBeTruthy();
        expect(fit.headline).not.toMatch(NUMERIC_SCORE_RE);
        expect(JSON.stringify(fit)).not.toMatch(NUMERIC_SCORE_RE);
      });

      it('only keeps alignments that quote the resume', () => {
        const { droppedCount } = pruneUngroundedEvidence(fit, profile);
        expect(droppedCount).toBe(0);
      });

      it('covers high-severity unclosable gaps with landmines', () => {
        const { prep, synthesizedCount } = fillMissingLandmines(demoInterview(profile, posting, fit), fit);
        const must = fit.gaps.filter((g) => g.severity === 'high' && !g.closable);
        if (must.length > 0) {
          expect(prep.landmines.length).toBeGreaterThan(0);
        }
        expect(synthesizedCount + prep.landmines.length).toBeGreaterThanOrEqual(must.length);
      });

      it('cram sheet contains no duration promises', () => {
        const sheet = demoCram(profile, posting, fit);
        const blob = JSON.stringify(sheet);
        DURATION_PROMISE_RE.lastIndex = 0;
        expect(blob.match(DURATION_PROMISE_RE)).toBeNull();
      });

      it('rewrite originals quote the resume and pass the entity validator', () => {
        const batch = demoRewrites(profile, posting, fit);
        const corpus = profileTextCorpus(profile).join('\n');
        for (const suggestion of batch.suggestions) {
          expect(corpus).toContain(suggestion.original);
          if (suggestion.kind === 'rewrite') {
            expect(validateRewrite(suggestion, { profile }).outcome).toBe('pass');
          }
        }
      });
    });
  }

  it('does not classify a kernel job as a strong match for a React resume', () => {
    const mismatch = fixtures.find((f) => f.id === 'clear-mismatch');
    if (!mismatch) throw new Error('missing fixture');
    const fit = demoJobFit(
      CareerProfileSchema.parse(mismatch.profile),
      JobPostingSchema.parse(mismatch.posting),
    );
    expect(fit.tier).not.toBe('strong');
  });
});

describe('prompts themselves — banned phrases', () => {
  it('gap diagnosis prompt tells the model not to invent a score', () => {
    expect(gapDiagnosisCn.system).toMatch(/不要给任何数字分数/);
  });

  it('cram-sheet prompt forbids duration promises', () => {
    expect(cramSheetCn.system).toMatch(/禁止任何时长承诺/);
  });

  it('english prompts also refuse scores and duration promises', () => {
    const en = promptCatalog('en');
    expect(en.gapDiagnosis.system).toMatch(/numeric score/i);
    expect(en.cramSheet.system).toMatch(/duration promise/i);
    expect(en.resumeRewrite.system).toMatch(/fabricate/i);
  });
});
