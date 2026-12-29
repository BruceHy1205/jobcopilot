import { JdParseOutputSchema } from '../prompts/cn/jd-parse.v1.js';
import { parseJobPosting } from './parse-jd.js';
import { DemoProvider } from '../demo/provider.js';
import { DEMO_PROFILE } from '../demo/analysis.js';
import { describe, expect, it } from 'vitest';

describe('parseJobPosting', () => {
  it('uses the demo posting draft schema', async () => {
    const provider = new DemoProvider({ profile: DEMO_PROFILE });
    const draft = await parseJobPosting(
      { provider },
      { pageText: 'Staff Backend at Example. Kafka and Kubernetes in production.'.repeat(4) },
    );
    expect(JdParseOutputSchema.parse(draft).title.length).toBeGreaterThan(0);
  });
});
