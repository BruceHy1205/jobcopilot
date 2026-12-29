import { storage } from '@wxt-dev/storage';
import { type MockInterview, MockInterviewSchema } from '@jc/core';

const item = storage.defineItem<MockInterview | null>('local:activeMock', {
  fallback: null,
});

/**
 * The in-progress session is written after every turn.
 *
 * Closing the side panel (or Chrome killing the page) is the default way a mock
 * interview dies, and losing the whole conversation is how users decide never to
 * start one again. Feedback is included so a finished session survives a refresh
 * long enough to be read.
 */
export async function loadActiveMock(): Promise<MockInterview | null> {
  const raw = await item.getValue();
  if (!raw) return null;
  const parsed = MockInterviewSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export async function saveActiveMock(session: MockInterview | null): Promise<void> {
  await item.setValue(session);
}
