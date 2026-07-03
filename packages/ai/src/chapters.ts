export interface ChapterSegment {
  startMs: number;
  endMs: number;
  text: string;
}

export interface ChapterInputs {
  durationMs: number;
  /** Timeline-relative scene boundary times. */
  sceneBoundaries: number[];
  /** Transcript segments (timeline-relative in the MVP placement). */
  segments: ChapterSegment[];
  minChapterMs?: number;
  maxChapters?: number;
  /** Gap before a segment start that qualifies it as a chapter candidate. */
  pauseMs?: number;
}

export interface Chapter {
  startMs: number;
  title: string;
}

const SCENE_ALIGN_MS = 500;
const TITLE_MAX_WORDS = 6;
const TITLE_MAX_CHARS = 40;

function titleFrom(segments: ChapterSegment[], atMs: number, fallback: string): string {
  const seg = segments.find((s) => s.startMs >= atMs - SCENE_ALIGN_MS);
  if (!seg) return fallback;
  const words = seg.text.trim().replace(/[.?!,;:]+/g, '').split(/\s+/).filter(Boolean);
  let title = '';
  for (const w of words.slice(0, TITLE_MAX_WORDS)) {
    const next = title ? `${title} ${w}` : w;
    if (next.length > TITLE_MAX_CHARS) break;
    title = next;
  }
  return title || fallback;
}

/**
 * Heuristic chapter generation: a chapter at 0, then transcript sentence
 * starts after long pauses or aligned with scene changes, spaced at least
 * minChapterMs apart. Titles are the leading words of the sentence there.
 */
export function generateChapters(inputs: ChapterInputs): Chapter[] {
  const minChapterMs = inputs.minChapterMs ?? 30000;
  const maxChapters = inputs.maxChapters ?? 20;
  const pauseMs = inputs.pauseMs ?? 1500;
  if (inputs.durationMs <= 0) return [];

  const sorted = [...inputs.segments].sort((a, b) => a.startMs - b.startMs);
  const candidates = new Set<number>([0]);

  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i]!.startMs - sorted[i - 1]!.endMs;
    if (gap >= pauseMs) candidates.add(sorted[i]!.startMs);
  }
  for (const b of inputs.sceneBoundaries) {
    // Snap to a sentence start near the boundary when there is one.
    const near = sorted.find((s) => Math.abs(s.startMs - b) <= SCENE_ALIGN_MS);
    if (sorted.length === 0) candidates.add(b);
    else if (near) candidates.add(near.startMs);
  }

  const times = [...candidates].sort((a, b) => a - b);
  const chapters: Chapter[] = [];
  let last = -Infinity;
  for (const t of times) {
    if (chapters.length >= maxChapters) break;
    if (t !== 0 && t - last < minChapterMs) continue;
    if (inputs.durationMs - t < 1000 && t !== 0) continue;
    chapters.push({
      startMs: t,
      title: titleFrom(sorted, t, `Chapter ${chapters.length + 1}`),
    });
    last = t;
  }
  return chapters;
}
