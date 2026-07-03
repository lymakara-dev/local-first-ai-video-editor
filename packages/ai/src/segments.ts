import type { Clip } from '@lfve/core';

export interface TranscriptSegment {
  startMs: number;
  endMs: number;
  text: string;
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
