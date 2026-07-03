import { spawn } from 'node:child_process';

export interface SilenceRange {
  startMs: number;
  endMs: number;
  durationMs: number;
  /** min(1, durationMs / 1600): longer silences are more certainly intentional. */
  confidence: number;
}

export interface SilenceOptions {
  thresholdDb?: number;
  minDurationMs?: number;
}

const DEFAULT_THRESHOLD_DB = -35;
const DEFAULT_MIN_DURATION_MS = 400;
const FULL_CONFIDENCE_MS = 1600;

/** Parse ffmpeg silencedetect stderr into ranges. Unpaired starts are dropped. */
export function parseSilenceDetect(stderr: string): SilenceRange[] {
  const out: SilenceRange[] = [];
  let pendingStartMs: number | null = null;
  for (const line of stderr.split('\n')) {
    const start = /silence_start:\s*(-?[\d.]+)/.exec(line);
    if (start) {
      pendingStartMs = Math.max(0, Math.round(Number(start[1]) * 1000));
      continue;
    }
    const end = /silence_end:\s*(-?[\d.]+)/.exec(line);
    if (end && pendingStartMs !== null) {
      const endMs = Math.round(Number(end[1]) * 1000);
      const durationMs = endMs - pendingStartMs;
      if (durationMs > 0) {
        out.push({
          startMs: pendingStartMs,
          endMs,
          durationMs,
          confidence: Math.min(1, durationMs / FULL_CONFIDENCE_MS),
        });
      }
      pendingStartMs = null;
    }
  }
  return out;
}

/** Run ffmpeg silencedetect over the file's audio and return silent ranges. */
export function detectSilence(
  src: string,
  opts: SilenceOptions = {},
): Promise<SilenceRange[]> {
  const thresholdDb = opts.thresholdDb ?? DEFAULT_THRESHOLD_DB;
  const minDurationMs = opts.minDurationMs ?? DEFAULT_MIN_DURATION_MS;
  const filter = `silencedetect=noise=${thresholdDb}dB:d=${minDurationMs / 1000}`;
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', [
      '-nostdin',
      '-i', src,
      '-af', filter,
      '-f', 'null',
      '-',
    ]);
    let stderr = '';
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(parseSilenceDetect(stderr));
      else reject(new Error(`ffmpeg silencedetect exited with code ${code}:\n${stderr.slice(-4000)}`));
    });
  });
}
