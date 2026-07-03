import { describe, expect, it } from 'vitest';
import { segmentsToSrt } from './srt.js';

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
