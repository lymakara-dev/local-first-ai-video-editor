import { describe, expect, it } from 'vitest';
import { segmentsToSrt, segmentsToTxt, segmentsToVtt } from './srt.js';

describe('segmentsToSrt', () => {
  it('formats segments with srt timestamps and blank-line separation', () => {
    const srt = segmentsToSrt([
      { startMs: 0, endMs: 1500, text: 'Hello world' },
      { startMs: 61230, endMs: 3661999, text: 'Second line' },
    ]);
    expect(srt).toBe(
      '1\n00:00:00,000 --> 00:00:01,500\nHello world\n\n' +
        '2\n00:01:01,230 --> 01:01:01,999\nSecond line\n',
    );
  });

  it('returns an empty string for no segments', () => {
    expect(segmentsToSrt([])).toBe('');
  });
});

describe('segmentsToVtt', () => {
  it('emits a WEBVTT header and dot-separated milliseconds', () => {
    const vtt = segmentsToVtt([{ startMs: 0, endMs: 1500, text: 'Hello' }]);
    expect(vtt).toBe('WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nHello\n');
  });
});

describe('segmentsToTxt', () => {
  it('joins segment texts with newlines', () => {
    expect(
      segmentsToTxt([
        { startMs: 0, endMs: 1, text: 'One' },
        { startMs: 1, endMs: 2, text: 'Two' },
      ]),
    ).toBe('One\nTwo\n');
    expect(segmentsToTxt([])).toBe('');
  });
});
