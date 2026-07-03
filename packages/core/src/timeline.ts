import type { Clip, Timeline } from './schemas.js';

export const MIN_CLIP_DURATION_MS = 50;

function clipEnd(c: Clip): number {
  return c.startMs + c.durationMs;
}

function trackClips(t: Timeline, trackId: string, excludeClipId?: string): Clip[] {
  return t.clips
    .filter((c) => c.trackId === trackId && c.id !== excludeClipId)
    .sort((a, b) => a.startMs - b.startMs);
}

function overlaps(startMs: number, durationMs: number, other: Clip): boolean {
  return startMs < clipEnd(other) && other.startMs < startMs + durationMs;
}

/** True when no two clips on the track overlap. */
export function trackIsValid(t: Timeline, trackId: string): boolean {
  const clips = trackClips(t, trackId);
  for (let i = 1; i < clips.length; i++) {
    if (clips[i]!.startMs < clipEnd(clips[i - 1]!)) return false;
  }
  return true;
}

export function timelineIsValid(t: Timeline): boolean {
  return t.tracks.every((tr) => trackIsValid(t, tr.id));
}

/**
 * Find the legal position closest to `desiredStartMs` for a clip of
 * `durationMs` on a track, never overlapping `neighbours` and never < 0.
 */
function resolvePosition(desiredStartMs: number, durationMs: number, neighbours: Clip[]): number {
  const isFree = (s: number) => s >= 0 && !neighbours.some((n) => overlaps(s, durationMs, n));
  const desired = Math.max(0, Math.round(desiredStartMs));
  if (isFree(desired)) return desired;

  // Candidate positions: flush before or after every neighbour.
  const candidates: number[] = [];
  for (const n of neighbours) {
    candidates.push(n.startMs - durationMs);
    candidates.push(clipEnd(n));
  }
  const legal = candidates.filter(isFree);
  if (legal.length === 0) {
    // Fallback: after the last neighbour (always free).
    return neighbours.length ? Math.max(...neighbours.map(clipEnd)) : 0;
  }
  return legal.reduce((best, s) =>
    Math.abs(s - desired) < Math.abs(best - desired) ? s : best,
  );
}

function replaceClip(t: Timeline, next: Clip): Timeline {
  return { ...t, clips: t.clips.map((c) => (c.id === next.id ? next : c)) };
}

export function addClip(t: Timeline, clip: Clip): Timeline {
  const startMs = resolvePosition(clip.startMs, clip.durationMs, trackClips(t, clip.trackId));
  return { ...t, clips: [...t.clips, { ...clip, startMs }] };
}

export function moveClip(
  t: Timeline,
  clipId: string,
  newTrackId: string,
  newStartMs: number,
): Timeline {
  const clip = t.clips.find((c) => c.id === clipId);
  if (!clip) return t;
  const neighbours = trackClips(t, newTrackId, clipId);
  const startMs = resolvePosition(newStartMs, clip.durationMs, neighbours);
  return replaceClip(t, { ...clip, trackId: newTrackId, startMs });
}

export function trimClip(
  t: Timeline,
  clipId: string,
  edge: 'start' | 'end',
  deltaMs: number,
): Timeline {
  const clip = t.clips.find((c) => c.id === clipId);
  if (!clip) return t;
  const neighbours = trackClips(t, clip.trackId, clipId);
  let delta = Math.round(deltaMs);

  if (edge === 'start') {
    // Positive delta trims material from the head; negative extends leftwards.
    delta = Math.min(delta, clip.durationMs - MIN_CLIP_DURATION_MS);
    delta = Math.max(delta, -clip.inMs, -clip.startMs);
    const prevEnd = neighbours
      .filter((n) => clipEnd(n) <= clip.startMs)
      .reduce((m, n) => Math.max(m, clipEnd(n)), 0);
    delta = Math.max(delta, prevEnd - clip.startMs);
    return replaceClip(t, {
      ...clip,
      startMs: clip.startMs + delta,
      inMs: clip.inMs + delta,
      durationMs: clip.durationMs - delta,
    });
  }

  // edge === 'end': positive delta extends, negative shortens.
  delta = Math.max(delta, MIN_CLIP_DURATION_MS - clip.durationMs);
  const nextStart = neighbours
    .filter((n) => n.startMs >= clipEnd(clip))
    .reduce((m, n) => Math.min(m, n.startMs), Infinity);
  if (Number.isFinite(nextStart)) {
    delta = Math.min(delta, nextStart - clipEnd(clip));
  }
  return replaceClip(t, { ...clip, durationMs: clip.durationMs + delta });
}

export function splitClip(t: Timeline, clipId: string, atMs: number): Timeline {
  const clip = t.clips.find((c) => c.id === clipId);
  if (!clip) return t;
  const offset = Math.round(atMs) - clip.startMs;
  if (offset < MIN_CLIP_DURATION_MS || offset > clip.durationMs - MIN_CLIP_DURATION_MS) {
    return t;
  }
  const isAssetClip = clip.assetId !== null;
  const first: Clip = { ...clip, durationMs: offset };
  const second: Clip = {
    ...clip,
    id: crypto.randomUUID(),
    startMs: clip.startMs + offset,
    durationMs: clip.durationMs - offset,
    inMs: isAssetClip ? clip.inMs + offset : clip.inMs,
  };
  return {
    ...t,
    clips: t.clips.flatMap((c) => (c.id === clipId ? [first, second] : [c])),
  };
}

export function deleteClip(t: Timeline, clipId: string): Timeline {
  return { ...t, clips: t.clips.filter((c) => c.id !== clipId) };
}

/** Sorted unique clip edges (starts and ends), excluding one clip. */
export function snapCandidates(t: Timeline, excludeClipId: string | null): number[] {
  const edges = new Set<number>();
  for (const c of t.clips) {
    if (c.id === excludeClipId) continue;
    edges.add(c.startMs);
    edges.add(clipEnd(c));
  }
  return [...edges].sort((a, b) => a - b);
}

export function snapTo(valueMs: number, candidates: number[], thresholdMs: number): number {
  let best = valueMs;
  let bestDist = thresholdMs + 1;
  for (const c of candidates) {
    const d = Math.abs(c - valueMs);
    if (d < bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return bestDist <= thresholdMs ? best : valueMs;
}

export function timelineDurationMs(t: Timeline): number {
  return t.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
}
