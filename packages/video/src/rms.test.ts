import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { measureAudioRms, parseRmsLevels } from './rms.js';

const run = promisify(execFile);

const FIXTURE = `
frame:0    pts:0      pts_time:0
lavfi.astats.Overall.RMS_level=-20.5
frame:1    pts:16000  pts_time:1
lavfi.astats.Overall.RMS_level=-inf
frame:2    pts:32000  pts_time:2
lavfi.astats.Overall.RMS_level=-19.8
`;

describe('parseRmsLevels', () => {
  it('parses one level per window with cumulative times, mapping -inf to the floor', () => {
    expect(parseRmsLevels(FIXTURE, 1000)).toEqual([
      { timeMs: 0, rmsDb: -20.5 },
      { timeMs: 1000, rmsDb: -90 },
      { timeMs: 2000, rmsDb: -19.8 },
    ]);
  });
});

describe('measureAudioRms (real ffmpeg)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lfve-rms-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('reports loud windows for tone and quiet windows for silence', async () => {
    const wav = path.join(dir, 'mix.wav');
    await run('ffmpeg', [
      '-y',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=2',
      '-filter_complex', '[0:a][1:a]concat=n=2:v=0:a=1[out]',
      '-map', '[out]',
      wav,
    ]);
    const windows = await measureAudioRms(wav, 1000);
    expect(windows.length).toBeGreaterThanOrEqual(4);
    // first two seconds: tone, loud; last two: silence, near the floor
    expect(windows[0]!.rmsDb).toBeGreaterThan(-30);
    expect(windows[1]!.rmsDb).toBeGreaterThan(-30);
    expect(windows[2]!.rmsDb).toBeLessThan(-60);
    expect(windows[3]!.rmsDb).toBeLessThan(-60);
  }, 30000);
});
