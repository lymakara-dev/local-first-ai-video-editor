import { describe, expect, it } from 'vitest';
import type { Clip, Timeline, Track } from './schemas.js';
import {
  assetRangesToTimelineRanges,
  invertRanges,
  keepOnlyRanges,
  rippleDeleteRanges,
  timelineRangesToAssetRanges,
} from './ranges.js';

function track(id: string, kind: Track['kind']): Track {
  return { id, projectId: 'p', kind, name: id, sortOrder: 0, muted: false, locked: false };
}

function clip(
  id: string,
  trackId: string,
  startMs: number,
  durationMs: number,
  inMs = 0,
  assetId: string | null = 'a1',
  text: string | null = null,
): Clip {
  return { id, trackId, assetId, startMs, durationMs, inMs, text };
}

const tracks = [track('v', 'video'), track('au', 'audio'), track('sub', 'subtitle')];

describe('assetRangesToTimelineRanges', () => {
  it('maps asset-relative ranges through a trimmed clip into timeline time', () => {
    const t: Timeline = { tracks, clips: [clip('c1', 'v', 1000, 2000, 500)] };
    // asset range 1000..1500 lies inside clip's asset window [500..2500)
    expect(assetRangesToTimelineRanges(t, 'a1', [{ startMs: 1000, endMs: 1500 }])).toEqual([
      { startMs: 1500, endMs: 2000 },
    ]);
  });

  it('ignores ranges outside the clip in-window and clamps partial overlaps', () => {
    const t: Timeline = { tracks, clips: [clip('c1', 'v', 0, 1000, 1000)] }; // asset window [1000..2000)
    expect(
      assetRangesToTimelineRanges(t, 'a1', [
        { startMs: 0, endMs: 900 }, // fully before
        { startMs: 1800, endMs: 2600 }, // clamps to [1800..2000)
      ]),
    ).toEqual([{ startMs: 800, endMs: 1000 }]);
  });

  it('merges overlapping mapped ranges from multiple clips', () => {
    const t: Timeline = {
      tracks,
      clips: [clip('c1', 'v', 0, 1000, 0), clip('c2', 'v', 800, 1000, 0)],
    };
    // asset range 0..500 maps to [0..500] via c1 and [800..1300] via c2 -> two ranges
    const out = assetRangesToTimelineRanges(t, 'a1', [{ startMs: 0, endMs: 500 }]);
    expect(out).toEqual([
      { startMs: 0, endMs: 500 },
      { startMs: 800, endMs: 1300 },
    ]);
  });
});

describe('rippleDeleteRanges', () => {
  it('splits a clip around a deleted range and shifts the tail left', () => {
    const t: Timeline = { tracks, clips: [clip('c1', 'v', 0, 4000, 0)] };
    const out = rippleDeleteRanges(t, [{ startMs: 1000, endMs: 2000 }]);
    const clips = [...out.clips].sort((a, b) => a.startMs - b.startMs);
    expect(clips).toHaveLength(2);
    expect(clips[0]).toMatchObject({ id: 'c1', startMs: 0, durationMs: 1000, inMs: 0 });
    expect(clips[1]).toMatchObject({ startMs: 1000, durationMs: 2000, inMs: 2000 });
    expect(clips[1]!.id).not.toBe('c1');
  });

  it('ripples all tracks so downstream clips stay in sync', () => {
    const t: Timeline = {
      tracks,
      clips: [
        clip('c1', 'v', 0, 4000, 0),
        clip('s1', 'sub', 2500, 500, 0, null, 'hi'),
      ],
    };
    const out = rippleDeleteRanges(t, [{ startMs: 1000, endMs: 2000 }]);
    const sub = out.clips.find((c) => c.text === 'hi')!;
    expect(sub.startMs).toBe(1500);
    expect(sub.durationMs).toBe(500);
  });

  it('removes clips fully covered by a range', () => {
    const t: Timeline = {
      tracks,
      clips: [clip('c1', 'v', 0, 1000), clip('c2', 'v', 1000, 500), clip('c3', 'v', 1500, 1000)],
    };
    const out = rippleDeleteRanges(t, [{ startMs: 1000, endMs: 1500 }]);
    expect(out.clips.map((c) => c.id).sort()).toEqual(['c1', 'c3']);
    expect(out.clips.find((c) => c.id === 'c3')!.startMs).toBe(1000);
  });

  it('merges overlapping ranges and handles multiple cuts in one clip', () => {
    const t: Timeline = { tracks, clips: [clip('c1', 'v', 0, 5000, 0)] };
    const out = rippleDeleteRanges(t, [
      { startMs: 1000, endMs: 2000 },
      { startMs: 1500, endMs: 2500 }, // overlaps -> merged [1000..2500)
      { startMs: 4000, endMs: 4500 },
    ]);
    const clips = [...out.clips].sort((a, b) => a.startMs - b.startMs);
    expect(clips).toHaveLength(3);
    expect(clips[0]).toMatchObject({ startMs: 0, durationMs: 1000, inMs: 0 });
    expect(clips[1]).toMatchObject({ startMs: 1000, durationMs: 1500, inMs: 2500 });
    expect(clips[2]).toMatchObject({ startMs: 2500, durationMs: 500, inMs: 4500 });
  });

  it('is identity for empty or non-overlapping ranges', () => {
    const t: Timeline = { tracks, clips: [clip('c1', 'v', 0, 1000)] };
    expect(rippleDeleteRanges(t, [])).toEqual(t);
    expect(rippleDeleteRanges(t, [{ startMs: 5000, endMs: 6000 }]).clips[0]).toMatchObject({
      startMs: 0,
      durationMs: 1000,
    });
  });
});

describe('invertRanges', () => {
  it('returns the gaps between ranges within [0, totalMs)', () => {
    expect(
      invertRanges(
        [
          { startMs: 1000, endMs: 2000 },
          { startMs: 3000, endMs: 4000 },
        ],
        5000,
      ),
    ).toEqual([
      { startMs: 0, endMs: 1000 },
      { startMs: 2000, endMs: 3000 },
      { startMs: 4000, endMs: 5000 },
    ]);
  });

  it('handles ranges touching the boundaries and empty input', () => {
    expect(invertRanges([{ startMs: 0, endMs: 5000 }], 5000)).toEqual([]);
    expect(invertRanges([], 5000)).toEqual([{ startMs: 0, endMs: 5000 }]);
  });
});

describe('timelineRangesToAssetRanges', () => {
  it('projects timeline ranges back into asset time through a trimmed clip', () => {
    const t: Timeline = { tracks, clips: [clip('c1', 'v', 1000, 2000, 500)] };
    expect(timelineRangesToAssetRanges(t, 'a1', [{ startMs: 1500, endMs: 2000 }])).toEqual([
      { startMs: 1000, endMs: 1500 },
    ]);
  });

  it('clamps to the clip span and ignores other assets', () => {
    const t: Timeline = {
      tracks,
      clips: [clip('c1', 'v', 0, 1000, 0), clip('c2', 'v', 2000, 1000, 0, 'a2')],
    };
    expect(
      timelineRangesToAssetRanges(t, 'a1', [
        { startMs: 500, endMs: 2500 }, // covers end of c1 and part of a2's clip
      ]),
    ).toEqual([{ startMs: 500, endMs: 1000 }]);
  });
});

describe('keepOnlyRanges', () => {
  it('drops everything outside the kept ranges and closes the gaps', () => {
    const t: Timeline = { tracks, clips: [clip('c1', 'v', 0, 5000, 0)] };
    const out = keepOnlyRanges(t, [
      { startMs: 1000, endMs: 2000 },
      { startMs: 3000, endMs: 4000 },
    ]);
    const clips = [...out.clips].sort((a, b) => a.startMs - b.startMs);
    expect(clips).toHaveLength(2);
    expect(clips[0]).toMatchObject({ startMs: 0, durationMs: 1000, inMs: 1000 });
    expect(clips[1]).toMatchObject({ startMs: 1000, durationMs: 1000, inMs: 3000 });
  });
});
