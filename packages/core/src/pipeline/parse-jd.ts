import type { ModelProvider } from '../ports/provider.js';
import { JdParseOutputSchema, type JdParseInput, type JdParseOutput } from '../prompts/cn/jd-parse.v1.js';
import { promptCatalog, type PromptLocale } from '../prompts/catalog.js';
import { generateStructuredRetry } from './retry.js';

/**
 * Turns messy page text into structured posting fields (ARCHITECTURE.md 6.2 layer 2).
 *
 * Runs in the Side Panel, never in the content script. The script is only allowed
 * to read the DOM; the model call stays on the feature side of the port.
 */
export async function parseJobPosting(
  deps: { provider: ModelProvider; locale?: PromptLocale },
  input: JdParseInput,
  signal?: AbortSignal,
): Promise<JdParseOutput> {
  const prompt = promptCatalog(deps.locale).jdParse;
  const { data } = await generateStructuredRetry(deps.provider, {
    schema: JdParseOutputSchema,
    system: prompt.system,
    user: prompt.buildUser(input),
    tier: 'fast',
    signal,
  });
  return data;
}
