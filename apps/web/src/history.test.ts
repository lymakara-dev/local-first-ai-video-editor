import { describe, expect, it } from 'vitest';
import type { Timeline } from '@lfve/core';
import { History, makeCommand } from './history.js';

const base: Timeline = {
  tracks: [
    { id: 't1', projectId: 'p', kind: 'video', name: 'V1', sortOrder: 0, muted: false, locked: false },
  ],
  clips: [
    { id: 'c1', trackId: 't1', assetId: 'a', startMs: 0, durationMs: 1000, inMs: 0, text: null },
  ],
};

const moveTo5s = makeCommand('Move clip', (t) => ({
  ...t,
  clips: t.clips.map((c) => (c.id === 'c1' ? { ...c, startMs: 5000 } : c)),
}));

describe('History', () => {
  it('applies a command and undoes back to the original timeline', () => {
    const h = new History();
    const after = h.apply(base, moveTo5s);
    expect(after.clips[0]!.startMs).toBe(5000);
    expect(h.canUndo()).toBe(true);
    const undone = h.undo(after);
    expect(undone).toEqual(base);
    expect(h.canUndo()).toBe(false);
  });

  it('redo reapplies an undone command', () => {
    const h = new History();
    const after = h.apply(base, moveTo5s);
    const undone = h.undo(after);
    expect(h.canRedo()).toBe(true);
    const redone = h.redo(undone);
    expect(redone.clips[0]!.startMs).toBe(5000);
    expect(h.canRedo()).toBe(false);
  });

  it('a new command after undo clears the redo stack', () => {
    const h = new History();
    const after = h.apply(base, moveTo5s);
    const undone = h.undo(after);
    const other = makeCommand('Delete clip', (t) => ({ ...t, clips: [] }));
    h.apply(undone, other);
    expect(h.canRedo()).toBe(false);
  });

  it('undo/redo with empty stacks are identity', () => {
    const h = new History();
    expect(h.undo(base)).toBe(base);
    expect(h.redo(base)).toBe(base);
  });
});
