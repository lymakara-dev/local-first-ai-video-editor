import { describe, expect, it } from 'vitest';
import {
  POP_CAPTION_STYLE,
  buildPopCaptionClips,
  wordsToPopGroups,
  type PopWord,
} from './pop-captions.js';

function w(startMs: number, endMs: number, text: string): PopWord {
  return { startMs, endMs, text };
}

describe('wordsToPopGroups', () => {
  it('splits into groups of at most maxWords (default 3)', () => {
    const words = [
      w(0, 100, 'one'), w(100, 200, 'two'), w(200, 300, 'three'),
      w(300, 400, 'four'), w(400, 500, 'five'),
    ];
    const groups = wordsToPopGroups(words);
    expect(groups.map((g) => g.text)).toEqual(['one two three', 'four five']);
    expect(groups[0]).toMatchObject({ startMs: 0, endMs: 300 });
    expect(groups[1]).toMatchObject({ startMs: 300, endMs: 500 });
  });

  it('starts a new group after a gap larger than maxGapMs', () => {
    const words = [w(0, 100, 'a'), w(1000, 1100, 'b')];
    const groups = wordsToPopGroups(words, { maxGapMs: 700 });
    expect(groups.map((g) => g.text)).toEqual(['a', 'b']);
  });

  it('ends a group on sentence-ending punctuation', () => {
    const words = [w(0, 100, 'Hi.'), w(150, 250, 'there')];
    const groups = wordsToPopGroups(words);
    expect(groups.map((g) => g.text)).toEqual(['Hi.', 'there']);
  });

  it('skips empty/whitespace words', () => {
    const words = [w(0, 100, 'a'), w(100, 200, '  '), w(200, 300, 'b')];
    const groups = wordsToPopGroups(words);
    expect(groups.map((g) => g.text)).toEqual(['a b']);
  });

  it('respects a custom maxWords', () => {
    const words = [w(0, 100, 'a'), w(100, 200, 'b'), w(200, 300, 'c')];
    const groups = wordsToPopGroups(words, { maxWords: 2 });
    expect(groups.map((g) => g.text)).toEqual(['a b', 'c']);
  });
});

describe('buildPopCaptionClips', () => {
  it('builds non-overlapping subtitle clips with the style baked in', () => {
    const groups = [
      { startMs: 0, endMs: 100, text: 'a' },      // short → extended to 200ms, then clamped to next start
      { startMs: 150, endMs: 900, text: 'b c' },
    ];
    const clips = buildPopCaptionClips(groups, 'sub1', '{"animation":"pop"}');
    expect(clips).toHaveLength(2);
    expect(clips[0]).toMatchObject({ trackId: 'sub1', assetId: null, startMs: 0, text: 'a', styleJson: '{"animation":"pop"}' });
    // clip 0 end clamped to next start (150) → duration 150
    expect(clips[0]!.durationMs).toBe(150);
    expect(clips[1]).toMatchObject({ startMs: 150, text: 'b c' });
    expect(clips[1]!.durationMs).toBe(750);
  });

  it('drops groups shorter than 50ms after clamping and empty text', () => {
    const groups = [
      { startMs: 0, endMs: 100, text: '   ' },       // empty → dropped
      { startMs: 100, endMs: 130, text: 'x' },        // extended to 200ms but next clamps it
      { startMs: 120, endMs: 500, text: 'y' },
    ];
    const clips = buildPopCaptionClips(groups, 'sub1', '{}');
    // 'x' clamped to next start 120 → duration 20 < 50 → dropped; only 'y' survives
    expect(clips.map((c) => c.text)).toEqual(['y']);
  });
});

describe('POP_CAPTION_STYLE', () => {
  it('is the bold-pop preset with the pop animation', () => {
    expect(POP_CAPTION_STYLE.animation).toBe('pop');
  });
});
