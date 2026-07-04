import { describe, expect, it } from 'vitest';
import { extractKeywords, heuristicMetadata } from './metadata.js';

const seg = (startMs: number, endMs: number, text: string) => ({ startMs, endMs, text });

describe('extractKeywords', () => {
  it('ranks frequent content words above rare ones and skips stopwords', () => {
    const text =
      'The rocket engine burns fuel. The engine mixes fuel and oxygen. ' +
      'Engineers test the engine daily.';
    const keywords = extractKeywords(text, 3);
    expect(keywords[0]).toBe('engine');
    expect(keywords).toContain('fuel');
    expect(keywords).not.toContain('the');
    expect(keywords).not.toContain('and');
  });

  it('lowercases, strips punctuation and ignores short tokens', () => {
    const keywords = extractKeywords('Coffee! COFFEE, coffee? Ok go', 5);
    expect(keywords[0]).toBe('coffee');
    expect(keywords).not.toContain('ok');
    expect(keywords).not.toContain('go');
  });

  it('returns empty for empty text', () => {
    expect(extractKeywords('', 5)).toEqual([]);
  });
});

describe('heuristicMetadata', () => {
  const segments = [
    seg(0, 5000, 'Today we are building a rocket engine from scratch.'),
    seg(5000, 10000, 'First we machine the combustion chamber.'),
    seg(10000, 15000, 'The engine roars to life on the test stand.'),
  ];

  it('fills every field deterministically from the transcript', () => {
    const keywords = extractKeywords(segments.map((s) => s.text).join(' '), 10);
    const meta = heuristicMetadata(segments, keywords);
    expect(meta.title.length).toBeGreaterThan(0);
    expect(meta.title.toLowerCase()).toContain('rocket');
    expect(meta.hook).toBe('Today we are building a rocket engine from scratch.');
    expect(meta.summary).toContain('Today we are building');
    expect(meta.cta.length).toBeGreaterThan(0);
  });

  it('handles an empty transcript gracefully', () => {
    const meta = heuristicMetadata([], []);
    expect(meta.title).toBe('Untitled video');
    expect(meta.summary).toBe('');
  });
});
