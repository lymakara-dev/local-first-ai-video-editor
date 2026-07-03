import { describe, expect, it } from 'vitest';
import type { Clip, Timeline, Track } from './schemas.js';
import {
  addClip,
  deleteClip,
  moveClip,
  snapCandidates,
  snapTo,
  splitClip,
  timelineDurationMs,
  trackIsValid,
  trimClip,
} from './timeline.js';

function track(id: string, kind: Track['kind'] = 'video'): Track {
  return { id, projectId: 'p1', kind, name: id, sortOrder: 0, muted: false, locked: false };
}

function clip(id: string, trackId: string, startMs: number, durationMs: number, inMs = 0): Clip {
  return { id, trackId, assetId: 'a1', startMs, durationMs, inMs, text: null };
}

function tl(clips: Clip[]): Timeline {
  return { tracks: [track('t1'), track('t2')], clips };
}

describe('addClip / moveClip', () => {
  it('adds a clip onto an empty track at the requested position', () => {
    const t = addClip(tl([]), clip('c1', 't1', 1000, 2000));
    expect(t.clips).toHaveLength(1);
    expect(t.clips[0]).toMatchObject({ id: 'c1', startMs: 1000, durationMs: 2000 });
  });

  it('clamps a move so clips on the same track never overlap', () => {
    const base = tl([clip('c1', 't1', 0, 1000), clip('c2', 't1', 5000, 1000)]);
    // try to move c2 onto the middle of c1 -> should land flush after c1 (closest legal)
    const t = moveClip(base, 'c2', 't1', 200);
    const moved = t.clips.find((c) => c.id === 'c2')!;
    expect(moved.startMs).toBe(1000);
    expect(trackIsValid(t, 't1')).toBe(true);
  });

  it('moves a clip to another track', () => {
    const base = tl([clip('c1', 't1', 0, 1000)]);
    const t = moveClip(base, 'c1', 't2', 3000);
    const moved = t.clips.find((c) => c.id === 'c1')!;
    expect(moved.trackId).toBe('t2');
    expect(moved.startMs).toBe(3000);
  });

  it('never places a clip at negative time', () => {
    const base = tl([clip('c1', 't1', 500, 1000)]);
    const t = moveClip(base, 'c1', 't1', -400);
    expect(t.clips[0]!.startMs).toBe(0);
  });
});

describe('trimClip', () => {
  it('trim start shifts startMs and inMs by the delta and shrinks duration', () => {
    const base = tl([clip('c1', 't1', 1000, 2000, 500)]);
    const t = trimClip(base, 'c1', 'start', 300);
    expect(t.clips[0]).toMatchObject({ startMs: 1300, inMs: 800, durationMs: 1700 });
  });

  it('trim end grows/shrinks duration', () => {
    const base = tl([clip('c1', 't1', 1000, 2000)]);
    const t = trimClip(base, 'c1', 'end', -500);
    expect(t.clips[0]!.durationMs).toBe(1500);
  });

  it('clamps to minimum duration of 50ms', () => {
    const base = tl([clip('c1', 't1', 1000, 2000)]);
    const t = trimClip(base, 'c1', 'end', -3000);
    expect(t.clips[0]!.durationMs).toBe(50);
  });

  it('trim start cannot push inMs below zero', () => {
    const base = tl([clip('c1', 't1', 1000, 2000, 100)]);
    const t = trimClip(base, 'c1', 'start', -500);
    expect(t.clips[0]).toMatchObject({ startMs: 900, inMs: 0, durationMs: 2100 });
  });

  it('trim end stops at the next neighbour', () => {
    const base = tl([clip('c1', 't1', 0, 1000), clip('c2', 't1', 1500, 1000)]);
    const t = trimClip(base, 'c1', 'end', 2000);
    expect(t.clips.find((c) => c.id === 'c1')!.durationMs).toBe(1500);
  });
});

describe('splitClip', () => {
  it('splits an asset clip into two contiguous clips with correct inMs', () => {
    const base = tl([clip('c1', 't1', 1000, 2000, 500)]);
    const t = splitClip(base, 'c1', 2000);
    expect(t.clips).toHaveLength(2);
    const [a, b] = [...t.clips].sort((x, y) => x.startMs - y.startMs);
    expect(a).toMatchObject({ startMs: 1000, durationMs: 1000, inMs: 500 });
    expect(b).toMatchObject({ startMs: 2000, durationMs: 1000, inMs: 1500 });
    expect(b!.id).not.toBe(a!.id);
  });

  it('copies text into both halves for subtitle clips', () => {
    const sub: Clip = { id: 's1', trackId: 't1', assetId: null, startMs: 0, durationMs: 1000, inMs: 0, text: 'hello' };
    const t = splitClip(tl([sub]), 's1', 400);
    expect(t.clips.map((c) => c.text)).toEqual(['hello', 'hello']);
  });

  it('is identity when the split point is outside the clip', () => {
    const base = tl([clip('c1', 't1', 1000, 2000)]);
    expect(splitClip(base, 'c1', 999)).toBe(base);
    expect(splitClip(base, 'c1', 3000)).toBe(base);
  });
});

describe('deleteClip', () => {
  it('removes the clip', () => {
    const base = tl([clip('c1', 't1', 0, 1000), clip('c2', 't1', 2000, 1000)]);
    const t = deleteClip(base, 'c1');
    expect(t.clips.map((c) => c.id)).toEqual(['c2']);
  });
});

describe('snapping', () => {
  it('collects sorted unique edges excluding a clip', () => {
    const base = tl([clip('c1', 't1', 0, 1000), clip('c2', 't1', 1000, 500)]);
    expect(snapCandidates(base, 'c2')).toEqual([0, 1000]);
    expect(snapCandidates(base, null)).toEqual([0, 1000, 1500]);
  });

  it('snaps to the nearest candidate within threshold, else returns input', () => {
    expect(snapTo(980, [0, 1000], 50)).toBe(1000);
    expect(snapTo(900, [0, 1000], 50)).toBe(900);
    expect(snapTo(20, [0, 1000], 50)).toBe(0);
  });
});

describe('timelineDurationMs', () => {
  it('is 0 for an empty timeline and max clip end otherwise', () => {
    expect(timelineDurationMs(tl([]))).toBe(0);
    expect(timelineDurationMs(tl([clip('c1', 't1', 1000, 2500)]))).toBe(3500);
  });
});
