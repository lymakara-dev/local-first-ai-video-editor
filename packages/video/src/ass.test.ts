import { describe, expect, it } from 'vitest';
import { DEFAULT_CAPTION_STYLE } from '@lfve/core';
import { buildAss } from './ass.js';

const res = { playResX: 1920, playResY: 1080 };

describe('buildAss', () => {
  it('emits script info, one default style and dialogue lines', () => {
    const ass = buildAss(
      [{ startMs: 0, endMs: 1500, text: 'Hello world' }],
      res,
    );
    expect(ass).toContain('PlayResX: 1920');
    expect(ass).toContain('PlayResY: 1080');
    // default: 5% of 1080 = 54px, white, centered bottom (an2), outline 2
    expect(ass).toContain('Style: S0,Arial,54,&H00FFFFFF,');
    expect(ass).toContain('Dialogue: 0,0:00:00.00,0:00:01.50,S0,,0,0,0,,Hello world');
  });

  it('deduplicates styles and maps position/align to numpad alignment', () => {
    const topLeft = { ...DEFAULT_CAPTION_STYLE, position: 'top' as const, align: 'left' as const };
    const ass = buildAss(
      [
        { startMs: 0, endMs: 1000, text: 'a', style: topLeft },
        { startMs: 1000, endMs: 2000, text: 'b', style: topLeft },
        { startMs: 2000, endMs: 3000, text: 'c' },
      ],
      res,
    );
    const styleLines = ass.split('\n').filter((l) => l.startsWith('Style: '));
    expect(styleLines).toHaveLength(2);
    // top-left = an7 → the 19th comma-separated field (Alignment) is 7
    const fields = styleLines.find((l) => l.includes('S0,'))!.split(',');
    expect(fields[18]).toBe('7');
  });

  it('escapes newlines and braces in text', () => {
    const ass = buildAss([{ startMs: 0, endMs: 1000, text: 'up\ndown {x}' }], res);
    expect(ass).toContain('up\\Ndown (x)');
  });

  it('writes \\k karaoke tags from word timings for karaoke styles', () => {
    const ass = buildAss(
      [
        {
          startMs: 1000,
          endMs: 3000,
          text: 'Hello world',
          style: { ...DEFAULT_CAPTION_STYLE, animation: 'karaoke' as const },
          words: [
            { startMs: 1000, endMs: 1500, text: 'Hello' },
            { startMs: 1500, endMs: 3000, text: 'world' },
          ],
        },
      ],
      res,
    );
    expect(ass).toContain('{\\k50}Hello {\\k150}world');
  });

  it('converts css colors with alpha to ASS &HAABBGGRR', () => {
    const ass = buildAss(
      [
        {
          startMs: 0,
          endMs: 1000,
          text: 'x',
          style: { ...DEFAULT_CAPTION_STYLE, color: '#ff8000', background: '#00000080' },
        },
      ],
      res,
    );
    // color #ff8000 -> &H000080FF ; background alpha 0x80 -> ASS alpha 0x7f
    expect(ass).toContain('&H000080FF');
    expect(ass).toContain('&H7F000000');
  });

  it('renders the pop animation as a two-stage spring scale', () => {
    const ass = buildAss(
      [
        {
          startMs: 0,
          endMs: 1000,
          text: 'Boom',
          style: { ...DEFAULT_CAPTION_STYLE, animation: 'pop' as const },
        },
      ],
      res,
    );
    // overshoot to 110% then settle to 100%
    expect(ass).toContain('\\fscx55\\fscy55');
    expect(ass).toContain('\\t(0,110,\\fscx110\\fscy110)');
    expect(ass).toContain('\\t(110,190,\\fscx100\\fscy100)');
    expect(ass).toContain('Boom');
  });

  it('keeps fade and scale animations as a plain fade (no scale transform)', () => {
    const ass = buildAss(
      [
        { startMs: 0, endMs: 1000, text: 'f', style: { ...DEFAULT_CAPTION_STYLE, animation: 'fade' as const } },
        { startMs: 1000, endMs: 2000, text: 's', style: { ...DEFAULT_CAPTION_STYLE, animation: 'scale' as const } },
      ],
      res,
    );
    expect(ass).toContain('{\\fad(150,100)}f');
    expect(ass).toContain('{\\fad(150,100)}s');
    expect(ass).not.toContain('\\t(');
  });
});
