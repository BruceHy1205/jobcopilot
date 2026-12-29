/**
 * How a failed diagnosis affects the rest of the batch.
 *
 * Quota and credential failures stop the queue so the user is not charged for
 * calls that will fail the same way. Rate limits and timeouts are worth one
 * retry. Anything else is this posting only.
 */
export function reviewErrorAction(kind: string): 'stop' | 'retry' | 'skip' {
  if (kind === 'quota_exhausted' || kind === 'invalid_credentials' || kind === 'missing_credentials') {
    return 'stop';
  }
  if (kind === 'rate_limited' || kind === 'timeout') return 'retry';
  return 'skip';
}

/** Ids still queued after one posting fails. A stop keeps the failed id so resume can retry it. */
export function pendingAfterFailure(pendingIds: readonly string[], failedId: string, action: 'stop' | 'skip'): string[] {
  if (action === 'stop') return [...pendingIds];
  return pendingIds.filter((id) => id !== failedId);
}
