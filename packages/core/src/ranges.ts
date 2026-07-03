import type { Clip, Timeline } from './schemas.js';

export interface MsRange {
  startMs: number;
  endMs: number;
}

/** Sort and merge overlapping/touching ranges; drop empty ones. */
export function normalizeRanges(ranges: MsRange[]): MsRange[] {
  const sorted = ranges
    .map((r) => ({ startMs: Math.max(0, Math.round(r.startMs)), endMs: Math.round(r.endMs) }))
    .filter((r) => r.endMs > r.startMs)
    .sort((a, b) => a.startMs - b.startMs);
  const out: MsRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, r.endMs);
    } else {
      out.push({ ...r });
    }
  }
  return out;
}

/**
 * Map asset-relative ranges (e.g. silence analysis results) into timeline
 * ranges by projecting them through every clip that plays that asset.
 */
export function assetRangesToTimelineRanges(
  t: Timeline,
  assetId: string,
  ranges: MsRange[],
): MsRange[] {
  const mapped: MsRange[] = [];
  for (const clip of t.clips) {
    if (clip.assetId !== assetId) continue;
    const winStart = clip.inMs;
    const winEnd = clip.inMs + clip.durationMs;
    for (const r of ranges) {
      const s = Math.max(r.startMs, winStart);
      const e = Math.min(r.endMs, winEnd);
      if (e <= s) continue;
      mapped.push({
        startMs: clip.startMs + (s - winStart),
        endMs: clip.startMs + (e - winStart),
      });
    }
  }
  return normalizeRanges(mapped);
}

/** Gaps between the given ranges within [0, totalMs). */
export function invertRanges(ranges: MsRange[], totalMs: number): MsRange[] {
  const merged = normalizeRanges(ranges);
  const out: MsRange[] = [];
  let cursor = 0;
  for (const r of merged) {
    if (r.startMs > cursor) out.push({ startMs: cursor, endMs: Math.min(r.startMs, totalMs) });
    cursor = Math.max(cursor, r.endMs);
    if (cursor >= totalMs) break;
  }
  if (cursor < totalMs) out.push({ startMs: cursor, endMs: totalMs });
  return out.filter((r) => r.endMs > r.startMs);
}

/**
 * Inverse of assetRangesToTimelineRanges: project timeline ranges into the
 * asset's own time through every clip playing that asset.
 */
export function timelineRangesToAssetRanges(
  t: Timeline,
  assetId: string,
  ranges: MsRange[],
): MsRange[] {
  const mapped: MsRange[] = [];
  for (const clip of t.clips) {
    if (clip.assetId !== assetId) continue;
    const clipEnd = clip.startMs + clip.durationMs;
    for (const r of ranges) {
      const s = Math.max(r.startMs, clip.startMs);
      const e = Math.min(r.endMs, clipEnd);
      if (e <= s) continue;
      mapped.push({
        startMs: clip.inMs + (s - clip.startMs),
        endMs: clip.inMs + (e - clip.startMs),
      });
    }
  }
  return normalizeRanges(mapped);
}

/**
 * Ripple-delete: cut the given timeline ranges out of every track (splitting
 * clips as needed) and shift everything after each cut left so no gaps are
 * introduced. Pure; the first surviving piece of a clip keeps its id so
 * selection stays stable.
 */
export function rippleDeleteRanges(t: Timeline, ranges: MsRange[]): Timeline {
  const cuts = normalizeRanges(ranges);
  if (cuts.length === 0) return t;

  // Total cut length before a timeline position (positions are never inside a cut).
  const removedBefore = (x: number) =>
    cuts.reduce((sum, r) => sum + Math.max(0, Math.min(r.endMs, x) - r.startMs), 0);

  const nextClips: Clip[] = [];
  for (const clip of t.clips) {
    const s = clip.startMs;
    const e = clip.startMs + clip.durationMs;
    // Compute kept sub-intervals of [s, e) not covered by any cut.
    const kept: MsRange[] = [];
    let cursor = s;
    for (const r of cuts) {
      if (r.endMs <= cursor || r.startMs >= e) continue;
      if (r.startMs > cursor) kept.push({ startMs: cursor, endMs: Math.min(r.startMs, e) });
      cursor = Math.max(cursor, r.endMs);
      if (cursor >= e) break;
    }
    if (cursor < e) kept.push({ startMs: cursor, endMs: e });

    kept.forEach((piece, i) => {
      nextClips.push({
        ...clip,
        id: i === 0 ? clip.id : crypto.randomUUID(),
        startMs: piece.startMs - removedBefore(piece.startMs),
        durationMs: piece.endMs - piece.startMs,
        inMs: clip.assetId ? clip.inMs + (piece.startMs - s) : clip.inMs,
      });
    });
  }
  return { ...t, clips: nextClips };
}

/** Keep only the given timeline ranges (e.g. highlights), ripple-deleting the rest. */
export function keepOnlyRanges(t: Timeline, ranges: MsRange[]): Timeline {
  const totalMs = t.clips.reduce((max, c) => Math.max(max, c.startMs + c.durationMs), 0);
  return rippleDeleteRanges(t, invertRanges(ranges, totalMs));
}
