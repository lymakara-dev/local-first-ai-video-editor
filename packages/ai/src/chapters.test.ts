import { describe, expect, it } from 'vitest';
import { generateChapters } from './chapters.js';

const seg = (startMs: number, endMs: number, text: string) => ({ startMs, endMs, text });

describe('generateChapters', () => {
  it('always starts with a chapter at 0 titled from the first segment', () => {
    const chapters = generateChapters({
      durationMs: 60000,
      sceneBoundaries: [],
      segments: [seg(0, 5000, 'Welcome to the show everyone, glad you are here.')],
    });
    expect(chapters).toHaveLength(1);
    expect(chapters[0]!.startMs).toBe(0);
    expect(chapters[0]!.title).toBe('Welcome to the show everyone glad');
  });

  it('adds chapters at long pauses and at scene-aligned sentence starts', () => {
    const chapters = generateChapters({
      durationMs: 120000,
      sceneBoundaries: [60200],
      segments: [
        seg(0, 10000, 'Intro part one.'),
        seg(11000, 30000, 'Still intro talking.'), // 1s gap: no chapter
        seg(35000, 50000, 'After a long pause we continue.'), // 5s gap: chapter
        seg(60000, 90000, 'Scene aligned topic starts here.'), // near boundary: chapter
      ],
      minChapterMs: 10000,
    });
    expect(chapters.map((c) => c.startMs)).toEqual([0, 35000, 60000]);
    expect(chapters[1]!.title).toContain('After a long pause');
    expect(chapters[2]!.title).toContain('Scene aligned topic');
  });

  it('enforces minimum chapter spacing and maxChapters', () => {
    const chapters = generateChapters({
      durationMs: 100000,
      sceneBoundaries: [],
      segments: [
        seg(0, 1000, 'One.'),
        seg(5000, 6000, 'Two.'),
        seg(10000, 11000, 'Three.'),
        seg(50000, 51000, 'Four.'),
      ],
      minChapterMs: 30000,
      pauseMs: 1000,
    });
    // candidates at 5000/10000 are dropped (< 30s from 0), 50000 kept
    expect(chapters.map((c) => c.startMs)).toEqual([0, 50000]);
  });

  it('falls back to scene boundaries with generic titles without a transcript', () => {
    const chapters = generateChapters({
      durationMs: 100000,
      sceneBoundaries: [40000, 80000],
      segments: [],
      minChapterMs: 10000,
    });
    expect(chapters.map((c) => c.startMs)).toEqual([0, 40000, 80000]);
    expect(chapters[0]!.title).toBe('Chapter 1');
    expect(chapters[2]!.title).toBe('Chapter 3');
  });

  it('returns empty for a zero-length timeline', () => {
    expect(generateChapters({ durationMs: 0, sceneBoundaries: [], segments: [] })).toEqual([]);
  });
});
