import { ModelProviderError, type ModelProvider, type StructuredRequest, type StructuredResult } from '../ports/provider.js';

/**
 * One automatic retry on schema mismatch (ARCHITECTURE.md §9).
 *
 * The UI still has to handle a second failure — we surface the raw-error kind
 * rather than swallowing it. Retrying more than once is almost always the same
 * malformed payload at extra cost.
 */
export async function generateStructuredRetry<T>(
  provider: ModelProvider,
  request: StructuredRequest<T>,
): Promise<StructuredResult<T>> {
  try {
    return await provider.generateStructured(request);
  } catch (error) {
    if (error instanceof ModelProviderError && error.kind === 'schema_mismatch') {
      return provider.generateStructured(request);
    }
    throw error;
  }
}
