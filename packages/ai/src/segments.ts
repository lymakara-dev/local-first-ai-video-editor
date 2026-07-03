import type { Clip } from '@lfve/core';

export interface TranscriptSegment {
  startMs: number;
  endMs: number;
  text: string;
}

export interface TranscriptWord {
  startMs: number;
  endMs: number;
  text: string;
}

export interface WordsToSegmentsOptions {
  /** Start a new segment when the gap to the previous word exceeds this. */
  maxGapMs?: number;
  /** Start a new segment when the accumulated text would exceed this length. */
  maxChars?: number;
}

/**
 * Group word-level timestamps into subtitle-sized segments, splitting on
 * sentence-ending punctuation, long pauses, or length.
 */
export function wordsToSegments(
  words: TranscriptWord[],
  opts: WordsToSegmentsOptions = {},
): TranscriptSegment[] {
  const maxGapMs = opts.maxGapMs ?? 800;
  const maxChars = opts.maxChars ?? 80;
  const segments: TranscriptSegment[] = [];
  let current: TranscriptWord[] = [];

  const flush = () => {
    if (current.length === 0) return;
    segments.push({
      startMs: current[0]!.startMs,
      endMs: current[current.length - 1]!.endMs,
      text: current.map((w) => w.text.trim()).join(' ').trim(),
    });
    current = [];
  };

  for (const word of words) {
    if (word.text.trim().length === 0) continue;
    const prev = current[current.length - 1];
    const joined = current.map((w) => w.text.trim()).join(' ');
    if (
      prev &&
      (word.startMs - prev.endMs > maxGapMs || joined.length + word.text.trim().length + 1 > maxChars)
    ) {
      flush();
    }
    current.push(word);
    if (/[.?!]$/.test(word.text.trim())) flush();
  }
  flush();
  return segments;
}

const MIN_SUBTITLE_MS = 200;

/**
 * Convert transcript segments into non-overlapping subtitle clips for a track.
 * Empty segments are dropped; short ones are extended to a readable minimum;
 * overlapping ends are clamped to the next segment's start.
 */
export function segmentsToSubtitleClips(
  segs: TranscriptSegment[],
  trackId: string,
): Clip[] {
  const sorted = segs
    .map((s) => ({ ...s, text: s.text.trim() }))
    .filter((s) => s.text.length > 0)
    .sort((a, b) => a.startMs - b.startMs);

  const clips: Clip[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i]!;
    const startMs = Math.max(0, Math.round(s.startMs));
    let endMs = Math.max(Math.round(s.endMs), startMs + MIN_SUBTITLE_MS);
    const next = sorted[i + 1];
    if (next) endMs = Math.min(endMs, Math.round(next.startMs));
    const durationMs = endMs - startMs;
    if (durationMs < 50) continue;
    clips.push({
      id: crypto.randomUUID(),
      trackId,
      assetId: null,
      startMs,
      durationMs,
      inMs: 0,
      text: s.text,
    });
  }
  return clips;
}
