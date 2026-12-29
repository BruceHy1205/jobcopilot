import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CareerProfileSchema,
  JobFitOutputSchema,
  JobPostingSchema,
  NUMERIC_SCORE_RE,
  gapDiagnosisCn,
} from '../packages/core/src/index.ts';

const apiKey = process.env.EVAL_API_KEY;
const baseURL = process.env.EVAL_BASE_URL ?? 'https://token-plan-cn.xiaomimimo.com/v1';
const modelId = process.env.EVAL_MODEL ?? 'mimo-v2.6-pro';
const here = dirname(fileURLToPath(import.meta.url));

const fixtures = readdirSync(join(here, 'fixtures'))
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(join(here, 'fixtures', name), 'utf8')));

describe.skipIf(!apiKey)('live gap-diagnosis eval', () => {
  for (const fixture of fixtures) {
    it(fixture.id, async () => {
      const { createOpenAICompatible } = await import('@ai-sdk/openai-compatible');
      const { generateObject } = await import('ai');
      const model = createOpenAICompatible({
        name: 'eval',
        baseURL,
        apiKey: apiKey ?? '',
      }).chatModel(modelId);

      const profile = CareerProfileSchema.parse(fixture.profile);
      const posting = JobPostingSchema.parse(fixture.posting);
      const prompt = gapDiagnosisCn;
      const result = await generateObject({
        model,
        schema: JobFitOutputSchema,
        system: prompt.system,
        prompt: prompt.buildUser({ profile, posting }),
      });
      expect(result.object.headline).not.toMatch(NUMERIC_SCORE_RE);
      if (fixture.id === 'clear-mismatch') {
        expect(result.object.tier).not.toBe('strong');
      }
    });
  }
});
