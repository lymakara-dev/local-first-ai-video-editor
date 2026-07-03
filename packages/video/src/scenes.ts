import { spawn } from 'node:child_process';

export interface SceneBoundary {
  timeMs: number;
  score: number;
}

export interface SceneOptions {
  threshold?: number;
  minSceneMs?: number;
}

const DEFAULT_THRESHOLD = 0.3;
const DEFAULT_MIN_SCENE_MS = 500;

/** Parse `metadata=print:file=-` output: pts_time lines followed by lavfi.scene_score. */
export function parseSceneScores(stdout: string): SceneBoundary[] {
  const out: SceneBoundary[] = [];
  let pendingTimeMs: number | null = null;
  for (const line of stdout.split('\n')) {
    const frame = /pts_time:\s*(-?[\d.]+)/.exec(line);
    if (frame) {
      pendingTimeMs = Math.max(0, Math.round(Number(frame[1]) * 1000));
      continue;
    }
    const score = /lavfi\.scene_score=([\d.]+)/.exec(line);
    if (score && pendingTimeMs !== null) {
      out.push({ timeMs: pendingTimeMs, score: Number(score[1]) });
      pendingTimeMs = null;
    }
  }
  return out;
}

/** Keep only boundaries at least minSceneMs after the previous kept one (and after 0). */
export function filterMinGap(boundaries: SceneBoundary[], minSceneMs: number): SceneBoundary[] {
  const out: SceneBoundary[] = [];
  let lastMs = 0;
  for (const b of [...boundaries].sort((a, z) => a.timeMs - z.timeMs)) {
    if (b.timeMs - lastMs >= minSceneMs) {
      out.push(b);
      lastMs = b.timeMs;
    }
  }
  return out;
}

/** Detect scene-change boundaries with ffmpeg's scene score. */
export function detectScenes(src: string, opts: SceneOptions = {}): Promise<SceneBoundary[]> {
  const threshold = opts.threshold ?? DEFAULT_THRESHOLD;
  const minSceneMs = opts.minSceneMs ?? DEFAULT_MIN_SCENE_MS;
  const filter = `select=gt(scene\\,${threshold}),metadata=print:file=-`;
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', [
      '-nostdin',
      '-i', src,
      '-vf', filter,
      '-an',
      '-f', 'null',
      '-',
    ]);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString();
      if (stderr.length > 65536) stderr = stderr.slice(-32768);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(filterMinGap(parseSceneScores(stdout), minSceneMs));
      else reject(new Error(`ffmpeg scene detect exited with code ${code}:\n${stderr.slice(-4000)}`));
    });
  });
}
