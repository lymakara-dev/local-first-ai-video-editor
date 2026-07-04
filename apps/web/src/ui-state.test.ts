import { describe, expect, it } from 'vitest';
import { DEFAULT_UI_STATE, loadUiState, saveUiState, UI_STATE_KEY } from './ui-state.js';

function fakeStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: () => null,
    get length() {
      return map.size;
    },
  };
}

describe('ui-state', () => {
  it('round-trips state through storage', () => {
    const storage = fakeStorage();
    const state = {
      collapsedPanels: { scenes: true, metadata: true },
      leftOpen: false,
      rightOpen: true,
    };
    saveUiState(state, storage);
    expect(loadUiState(storage)).toEqual(state);
  });

  it('returns defaults when nothing is stored', () => {
    expect(loadUiState(fakeStorage())).toEqual(DEFAULT_UI_STATE);
  });

  it('returns defaults on corrupt JSON', () => {
    const storage = fakeStorage({ [UI_STATE_KEY]: '{not json' });
    expect(loadUiState(storage)).toEqual(DEFAULT_UI_STATE);
  });

  it('fills missing fields from defaults', () => {
    const storage = fakeStorage({ [UI_STATE_KEY]: '{"leftOpen":false}' });
    expect(loadUiState(storage)).toEqual({ ...DEFAULT_UI_STATE, leftOpen: false });
  });

  it('does not throw when storage is unavailable', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;
    expect(loadUiState(broken)).toEqual(DEFAULT_UI_STATE);
    expect(() => saveUiState(DEFAULT_UI_STATE, broken)).not.toThrow();
  });
});
