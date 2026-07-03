export interface RmsSample {
  timeMs: number;
  rmsDb: number;
}

export interface SceneBoundarySample {
  timeMs: number;
  score: number;
}

export interface SpeechRange {
  startMs: number;
  endMs: number;
}

export interface HighlightInputs {
  durationMs: number;
  /** Scoring window; regions snap to multiples of this. */
  windowMs?: number;
  rms: RmsSample[];
  sceneBoundaries: SceneBoundarySample[];
  speech: SpeechRange[];
  topN?: number;
  /**
   * Face-presence per window (0..1). Deferred: requires a local vision model;
   * accepted here so a future scorer can weight it without an interface change.
   */
  facePresence?: number[];
}

export interface HighlightRegion {
  startMs: number;
  endMs: number;
  score: number;
  reasons: string[];
}

const WEIGHTS = { loudness: 0.4, cuts: 0.25, speech: 0.25, motion: 0.1 };
const REASON_THRESHOLD = 0.5;

/**
 * Heuristic highlight scorer: rank fixed windows by loudness, cut density,
 * speech coverage and motion proxy (scene score mass), then merge the top-N
 * windows into contiguous regions with human-readable reasons.
 */
export function scoreHighlights(inputs: HighlightInputs): HighlightRegion[] {
  const windowMs = inputs.windowMs ?? 3000;
  const topN = inputs.topN ?? 5;
  const count = Math.ceil(inputs.durationMs / windowMs);
  if (count <= 0) return [];

  // Per-window raw features
  const loud = new Array<number>(count).fill(0);
  const loudN = new Array<number>(count).fill(0);
  const cuts = new Array<number>(count).fill(0);
  const motion = new Array<number>(count).fill(0);
  const speechMs = new Array<number>(count).fill(0);

  for (const s of inputs.rms) {
    const w = Math.min(count - 1, Math.floor(s.timeMs / windowMs));
    loud[w]! += s.rmsDb;
    loudN[w]! += 1;
  }
  for (const b of inputs.sceneBoundaries) {
    const w = Math.min(count - 1, Math.floor(b.timeMs / windowMs));
    cuts[w]! += 1;
    motion[w]! += b.score;
  }
  for (const r of inputs.speech) {
    for (let w = 0; w < count; w++) {
      const w0 = w * windowMs;
      const w1 = Math.min(inputs.durationMs, w0 + windowMs);
      speechMs[w]! += Math.max(0, Math.min(r.endMs, w1) - Math.max(r.startMs, w0));
    }
  }

  // Normalize each feature to 0..1 across windows
  const avgDb = loud.map((sum, w) => (loudN[w]! ? sum / loudN[w]! : -90));
  const minDb = Math.min(...avgDb);
  const maxDb = Math.max(...avgDb);
  const nLoud = avgDb.map((db) => (maxDb > minDb ? (db - minDb) / (maxDb - minDb) : 0));
  const maxCuts = Math.max(1, ...cuts);
  const nCuts = cuts.map((c) => c / maxCuts);
  const maxMotion = Math.max(1e-6, ...motion);
  const nMotion = motion.map((m) => m / maxMotion);
  const nSpeech = speechMs.map((ms, w) => {
    const w1 = Math.min(inputs.durationMs, (w + 1) * windowMs);
    const len = w1 - w * windowMs;
    return len > 0 ? ms / len : 0;
  });

  const scored = Array.from({ length: count }, (_, w) => {
    const features: [string, number, number][] = [
      ['loud audio', nLoud[w]!, WEIGHTS.loudness],
      ['rapid cuts', nCuts[w]!, WEIGHTS.cuts],
      ['speech', nSpeech[w]!, WEIGHTS.speech],
      ['high motion', nMotion[w]!, WEIGHTS.motion],
    ];
    return {
      w,
      score: features.reduce((sum, [, v, wt]) => sum + v * wt, 0),
      reasons: features.filter(([, v]) => v >= REASON_THRESHOLD).map(([name]) => name),
    };
  });

  const top = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topN)
    .sort((a, b) => a.w - b.w);

  // Merge adjacent windows into regions
  const regions: HighlightRegion[] = [];
  for (const s of top) {
    const last = regions[regions.length - 1];
    const startMs = s.w * windowMs;
    const endMs = Math.min(inputs.durationMs, startMs + windowMs);
    if (last && startMs <= last.endMs) {
      last.endMs = endMs;
      last.score = Math.max(last.score, s.score);
      last.reasons = [...new Set([...last.reasons, ...s.reasons])];
    } else {
      regions.push({ startMs, endMs, score: s.score, reasons: [...s.reasons] });
    }
  }
  return regions;
}
