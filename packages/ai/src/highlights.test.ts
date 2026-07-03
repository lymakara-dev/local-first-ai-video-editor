import { describe, expect, it } from 'vitest';
import { scoreHighlights } from './highlights.js';

const quiet = (timeMs: number) => ({ timeMs, rmsDb: -60 });
const loud = (timeMs: number) => ({ timeMs, rmsDb: -15 });

describe('scoreHighlights', () => {
  it('ranks loud windows with cuts and speech above quiet empty ones', () => {
    const regions = scoreHighlights({
      durationMs: 12000,
      windowMs: 3000,
      rms: [loud(0), loud(1000), loud(2000), quiet(3000), quiet(4000), quiet(5000),
        quiet(6000), quiet(7000), quiet(8000), quiet(9000), quiet(10000), quiet(11000)],
      sceneBoundaries: [
        { timeMs: 500, score: 0.8 },
        { timeMs: 1500, score: 0.9 },
      ],
      speech: [{ startMs: 0, endMs: 2500 }],
      topN: 1,
    });
    expect(regions).toHaveLength(1);
    expect(regions[0]!.startMs).toBe(0);
    expect(regions[0]!.endMs).toBe(3000);
    expect(regions[0]!.score).toBeGreaterThan(0.5);
    expect(regions[0]!.reasons).toContain('loud audio');
    expect(regions[0]!.reasons).toContain('rapid cuts');
    expect(regions[0]!.reasons).toContain('speech');
  });

  it('merges adjacent top windows into one region', () => {
    const regions = scoreHighlights({
      durationMs: 12000,
      windowMs: 3000,
      rms: [loud(0), loud(3000), quiet(6000), quiet(9000)],
      sceneBoundaries: [],
      speech: [],
      topN: 2,
    });
    expect(regions).toHaveLength(1);
    expect(regions[0]).toMatchObject({ startMs: 0, endMs: 6000 });
  });

  it('returns separate regions for non-adjacent highlights, sorted by time', () => {
    const regions = scoreHighlights({
      durationMs: 15000,
      windowMs: 3000,
      rms: [loud(0), quiet(3000), quiet(6000), quiet(9000), loud(12000)],
      sceneBoundaries: [],
      speech: [],
      topN: 2,
    });
    expect(regions).toHaveLength(2);
    expect(regions[0]!.startMs).toBe(0);
    expect(regions[1]!.startMs).toBe(12000);
    expect(regions[1]!.endMs).toBe(15000);
  });

  it('handles empty inputs without crashing', () => {
    expect(
      scoreHighlights({ durationMs: 0, rms: [], sceneBoundaries: [], speech: [] }),
    ).toEqual([]);
  });
});
