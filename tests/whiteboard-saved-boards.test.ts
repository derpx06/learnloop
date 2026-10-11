import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  boardHref,
  createOpenBoard,
  listSavedBoards,
  removeSavedBoard,
  renameSavedBoard,
  touchSavedBoard,
} from '@/lib/whiteboard/saved-boards';

describe('saved whiteboards', () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    vi.stubGlobal('window', { dispatchEvent: () => true });
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a.map((_, i) => i + 1) });
  });

  it('creates empty open boards with valid ids, without crypto.randomUUID (plain-http pages)', () => {
    const id = createOpenBoard('a@b.c');
    expect(id).toMatch(/^wb-[a-z0-9]{16}$/);
    expect(listSavedBoards('a@b.c')[0]).toMatchObject({ stageId: id, kind: 'open', name: '' });
  });

  it('keeps an open board name once given, renames and removes', () => {
    const id = createOpenBoard('a@b.c');
    touchSavedBoard('a@b.c', id, 'ignored', 'open');
    renameSavedBoard('a@b.c', id, 'Photosynthesis');
    touchSavedBoard('a@b.c', id, 'ignored', 'open');
    expect(listSavedBoards('a@b.c')[0].name).toBe('Photosynthesis');
    removeSavedBoard('a@b.c', id);
    expect(listSavedBoards('a@b.c')).toEqual([]);
  });

  it('keeps accounts apart and links boards by kind', () => {
    touchSavedBoard('one@x.y', 'stage-1', 'Course', 'course');
    expect(listSavedBoards('two@x.y')).toEqual([]);
    expect(boardHref(listSavedBoards('one@x.y')[0])).toBe('/course/stage-1/whiteboard');
    expect(boardHref({ stageId: 'wb-ab', kind: 'open', name: '', updatedAt: 0 })).toBe(
      '/whiteboards/wb-ab',
    );
  });
});
