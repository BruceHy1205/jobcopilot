import { describe, expect, it } from 'vitest';
import {
  contextMenuTitle,
  selectionToJobDraft,
  SHORT_SELECTION,
  TITLE_MAX_CHARS,
} from './selection.js';

describe('contextMenuTitle', () => {
  it('follows the product locale, not the page language', () => {
    expect(contextMenuTitle('zh')).toBe('添加为职位描述');
    expect(contextMenuTitle('en')).toBe('Add as job description');
  });
});

describe('selectionToJobDraft', () => {
  it('returns null for whitespace', () => {
    expect(selectionToJobDraft('   \n\t  ')).toBeNull();
  });

  it('puts a long posting into description and does not invent a company', () => {
    const body =
      'We are hiring a backend engineer to own Kafka pipelines in production. '.repeat(6);
    const draft = selectionToJobDraft(body);
    expect(draft).not.toBeNull();
    expect(draft?.company).toBe('');
    expect(draft?.title).toBe('');
    expect(draft?.description).toContain('Kafka');
    expect(draft!.description.length).toBeGreaterThan(SHORT_SELECTION);
  });

  it('uses a short one-line selection as both title and description', () => {
    const draft = selectionToJobDraft('Staff Software Engineer, Platform');
    expect(draft).toEqual({
      title: 'Staff Software Engineer, Platform',
      company: '',
      description: 'Staff Software Engineer, Platform',
    });
  });

  it('takes a short first line as title when the rest is the JD', () => {
    const draft = selectionToJobDraft(
      'Platform Engineer\n\nHarbor is hiring a Platform Engineer to run Kubernetes and Terraform in production. Compensation is not listed.',
    );
    expect(draft?.title).toBe('Platform Engineer');
    expect(draft?.company).toBe('');
    expect(draft?.description).toContain('Kubernetes');
  });

  it('does not treat a long wrapped first paragraph as a title', () => {
    const sentence = 'A'.repeat(TITLE_MAX_CHARS + 10);
    const draft = selectionToJobDraft(`${sentence}\n\nMore requirements follow for five years.`);
    expect(draft?.title).toBe('');
    expect(draft?.description.startsWith('A')).toBe(true);
  });

  it('never fills company even if the snippet mentions one', () => {
    const draft = selectionToJobDraft('Backend at Example Corp');
    expect(draft?.company).toBe('');
    expect(draft?.description).toBe('Backend at Example Corp');
  });
});
