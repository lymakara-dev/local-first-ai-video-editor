import type { CaptionStyle, Clip } from './schemas.js';
import { CAPTION_PRESETS } from './schemas.js';

export interface PopWord {
  startMs: number;
  endMs: number;
  text: string;
}

export interface PopGroup {
  startMs: number;
  endMs: number;
  text: string;
}

export interface PopGroupOptions {
  /** Max words per caption group. */
  maxWords?: number;
  /** Start a new group when the gap to the previous word exceeds this. */
  maxGapMs?: number;
}

/** The default style for auto pop captions: the bold-pop preset. */
export const POP_CAPTION_STYLE: CaptionStyle = CAPTION_PRESETS['bold-pop']!;

const MIN_SUBTITLE_MS = 200;

/**
 * Group consecutive words into short caption groups, breaking on a pause
 * longer than maxGapMs, on sentence-ending punctuation (.?!), or when the
 * group already holds maxWords words.
 */
export function wordsToPopGroups(words: PopWord[], opts: PopGroupOptions = {}): PopGroup[] {
  const maxWords = opts.maxWords ?? 3;
  const maxGapMs = opts.maxGapMs ?? 700;
  const groups: PopGroup[] = [];
  let cur: PopWord[] = [];

  const flush = () => {
    if (cur.length === 0) return;
    groups.push({
      startMs: cur[0]!.startMs,
      endMs: cur[cur.length - 1]!.endMs,
      text: cur.map((x) => x.text.trim()).join(' ').trim(),
    });
    cur = [];
  };

  for (const word of words) {
    if (word.text.trim().length === 0) continue;
    const prev = cur[cur.length - 1];
    if (prev && (word.startMs - prev.endMs > maxGapMs || cur.length >= maxWords)) {
      flush();
    }
    cur.push(word);
    if (/[.?!]$/.test(word.text.trim())) flush();
  }
  flush();
  return groups;
}

/**
 * Build non-overlapping subtitle clips from pop groups, each with the given
 * styleJson baked in. Empty groups are dropped; short ones are extended to a
 * readable minimum; overlapping ends are clamped to the next group's start.
 */
export function buildPopCaptionClips(
  groups: PopGroup[],
  trackId: string,
  styleJson: string,
): Clip[] {
  const sorted = groups
    .map((g) => ({ ...g, text: g.text.trim() }))
    .filter((g) => g.text.length > 0)
    .sort((a, b) => a.startMs - b.startMs);

  const clips: Clip[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const g = sorted[i]!;
    const startMs = Math.max(0, Math.round(g.startMs));
    let endMs = Math.max(Math.round(g.endMs), startMs + MIN_SUBTITLE_MS);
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
      text: g.text,
      styleJson,
    });
  }
  return clips;
}
