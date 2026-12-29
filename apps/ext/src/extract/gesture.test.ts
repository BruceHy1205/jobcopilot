import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADD_SELECTION_MENU_ID } from './selection.js';
import {
  beginSelectionIntake,
  menuApiFrom,
  resetSelectionMenuSyncForTests,
  selectionMenuSync,
  type SelectionMenuApi,
} from './gesture.js';

beforeEach(() => {
  resetSelectionMenuSyncForTests();
});

function scriptedMenus() {
  const items = new Map<string, string>();
  const log: string[] = [];
  const api: SelectionMenuApi = {
    async remove(id) {
      log.push('remove');
      await Promise.resolve();
      if (!items.has(id)) throw new Error(`Cannot find menu item with id ${id}`);
      items.delete(id);
    },
    async create(props) {
      log.push('create');
      await Promise.resolve();
      if (items.has(props.id)) {
        throw new Error(`Cannot create item with duplicate id ${props.id}`);
      }
      items.set(props.id, props.title);
    },
  };
  return { api, log, items };
}

describe('selectionMenuSync', () => {
  it('removes then creates, and a missing id is not a failure', async () => {
    const { api, log, items } = scriptedMenus();
    await selectionMenuSync('zh', api);
    expect(log).toEqual(['remove', 'create']);
    expect(items.get(ADD_SELECTION_MENU_ID)).toBe('添加为职位描述');
  });

  it('serializes overlapping installs so the id is never duplicated', async () => {
    const { api, log, items } = scriptedMenus();
    await Promise.all([selectionMenuSync('zh', api), selectionMenuSync('en', api)]);
    expect(log).toEqual(['remove', 'create', 'remove', 'create']);
    expect(items.size).toBe(1);
    expect(items.get(ADD_SELECTION_MENU_ID)).toBe('Add as job description');
  });

  it('retries once when create reports a duplicate id', async () => {
    const log: string[] = [];
    let creates = 0;
    const api: SelectionMenuApi = {
      async remove() {
        log.push('remove');
      },
      async create() {
        log.push('create');
        creates += 1;
        if (creates === 1) throw new Error('Cannot create item with duplicate id jc/add-selection-as-jd');
      },
    };
    await expect(selectionMenuSync('zh', api)).resolves.toBeUndefined();
    expect(log).toEqual(['remove', 'create', 'remove', 'create']);
  });

  it('reads lastError in the create and remove callbacks', async () => {
    const errors = [
      { message: 'Cannot find menu item with id jc/add-selection-as-jd' },
      { message: 'Cannot create item with duplicate id jc/add-selection-as-jd' },
    ];
    const seen: string[] = [];
    const api = menuApiFrom({
      contextMenus: {
        remove(_id, callback) {
          seen.push('remove');
          callback();
        },
        create(_props, callback) {
          seen.push('create');
          callback();
        },
      },
      readLastError() {
        seen.push('read');
        return errors.shift();
      },
    });

    await expect(api.remove(ADD_SELECTION_MENU_ID)).resolves.toBeUndefined();
    await expect(api.create({ id: ADD_SELECTION_MENU_ID, title: '添加为职位描述', contexts: ['selection'] })).rejects.toThrow(
      /duplicate id/,
    );
    expect(seen).toEqual(['remove', 'read', 'create', 'read']);
  });
});

describe('beginSelectionIntake', () => {
  it('opens the side panel before saving', async () => {
    const order: string[] = [];
    const ok = await beginSelectionIntake({
      selectionText: 'Platform Engineer\n\nHarbor is hiring a Platform Engineer to run Kubernetes and Terraform in production.',
      tab: { id: 3, windowId: 9, url: 'https://example.com/' },
      openPanel: (target) => {
        order.push('open');
        expect(target).toEqual({ tabId: 3 });
      },
      save: async (value) => {
        order.push('save');
        expect(value.description).toContain('Kubernetes');
        expect(value.company).toBe('');
        expect(value.sourceUrl).toBe('https://example.com/');
        expect(value.addedAt).toBe('2026-10-15T00:00:00.000Z');
      },
      now: () => '2026-10-15T00:00:00.000Z',
    });
    expect(ok).toBe(true);
    expect(order).toEqual(['open', 'save']);
  });

  it('uses the window when the click has no tab id', async () => {
    let target: unknown;
    const ok = await beginSelectionIntake({
      selectionText: 'Staff Software Engineer, Platform',
      tab: { windowId: 9, url: 'https://example.com/' },
      openPanel: (next) => {
        target = next;
      },
      save: async () => undefined,
    });
    expect(ok).toBe(true);
    expect(target).toEqual({ windowId: 9 });
  });

  it('does not open or save an empty selection', async () => {
    let opened = false;
    const ok = await beginSelectionIntake({
      selectionText: '  \n\t ',
      tab: { id: 1 },
      openPanel: () => {
        opened = true;
      },
      save: async () => {
        throw new Error('should not save');
      },
    });
    expect(ok).toBe(false);
    expect(opened).toBe(false);
  });

  it('still saves when opening the panel throws', async () => {
    const order: string[] = [];
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const ok = await beginSelectionIntake({
      selectionText: 'Backend engineer owning Kafka pipelines in production for five years.',
      tab: { id: 2, url: 'https://example.com/' },
      openPanel: () => {
        order.push('open');
        throw new Error('sidePanel.open() may only be called in response to a user gesture');
      },
      save: async () => {
        order.push('save');
      },
    });
    expect(ok).toBe(true);
    expect(order).toEqual(['open', 'save']);
    errorSpy.mockRestore();
  });
});
