import { spawn } from 'node:child_process';

export interface RmsWindow {
  timeMs: number;
  rmsDb: number;
}

const SAMPLE_RATE = 16000;
/** Silence floor used when astats reports -inf for an all-zero window. */
const SILENCE_DB = -90;

/** Parse ametadata=print output: one lavfi.astats.Overall.RMS_level per window. */
export function parseRmsLevels(stdout: string, windowMs: number): RmsWindow[] {
  const out: RmsWindow[] = [];
  for (const line of stdout.split('\n')) {
    const m = /lavfi\.astats\.Overall\.RMS_level=(-?[\d.]+|-inf|inf|nan)/.exec(line);
    if (!m) continue;
    const raw = Number(m[1]);
    out.push({
      timeMs: out.length * windowMs,
      rmsDb: Number.isFinite(raw) ? raw : SILENCE_DB,
    });
  }
  return out;
}

/** Measure windowed audio RMS levels (dB) across the file's audio track. */
export function measureAudioRms(src: string, windowMs = 1000): Promise<RmsWindow[]> {
  const samples = Math.max(1, Math.round((SAMPLE_RATE * windowMs) / 1000));
  const filter =
    `aresample=${SAMPLE_RATE},asetnsamples=n=${samples}:p=0,` +
    'astats=metadata=1:reset=1,' +
    'ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-';
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', [
      '-nostdin',
      '-i', src,
      '-af', filter,
      '-vn',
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
      if (code === 0) resolve(parseRmsLevels(stdout, windowMs));
      else reject(new Error(`ffmpeg astats exited with code ${code}:\n${stderr.slice(-4000)}`));
    });
  });
}
