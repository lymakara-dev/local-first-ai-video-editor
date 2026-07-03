import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { detectSilence, parseSilenceDetect } from './silence.js';

const run = promisify(execFile);

const FIXTURE_STDERR = `
Input #0, wav, from 'clip.wav':
  Duration: 00:00:06.00, bitrate: 256 kb/s
[silencedetect @ 0x5595a] silence_start: 2.021
[silencedetect @ 0x5595a] silence_end: 4.021 | silence_duration: 2
[silencedetect @ 0x5595a] silence_start: 5.5
[silencedetect @ 0x5595a] silence_end: 5.9 | silence_duration: 0.4
size=N/A time=00:00:06.00 bitrate=N/A speed= 500x
`;

describe('parseSilenceDetect', () => {
  it('parses start/end pairs into ms ranges with confidence', () => {
    const ranges = parseSilenceDetect(FIXTURE_STDERR);
    expect(ranges).toHaveLength(2);
    expect(ranges[0]).toEqual({
      startMs: 2021,
      endMs: 4021,
      durationMs: 2000,
      confidence: 1,
    });
    expect(ranges[1]!.startMs).toBe(5500);
    expect(ranges[1]!.endMs).toBe(5900);
    expect(ranges[1]!.durationMs).toBe(400);
    expect(ranges[1]!.confidence).toBeCloseTo(0.25, 5);
  });

  it('drops an unterminated silence_start (still silent at EOF)', () => {
    const ranges = parseSilenceDetect('[silencedetect @ 0x1] silence_start: 1.0\n');
    expect(ranges).toEqual([]);
  });

  it('returns empty for stderr without silencedetect lines', () => {
    expect(parseSilenceDetect('frame=  100 fps=0.0 q=-1.0\n')).toEqual([]);
  });
});

describe('detectSilence (real ffmpeg)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lfve-silence-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('finds the silent middle of a tone-silence-tone wav', async () => {
    const wav = path.join(dir, 'tst.wav');
    // 2s tone + 2s silence + 2s tone
    await run('ffmpeg', [
      '-y',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-filter_complex', '[0:a][1:a][2:a]concat=n=3:v=0:a=1[out]',
      '-map', '[out]',
      wav,
    ]);
    const ranges = await detectSilence(wav);
    expect(ranges).toHaveLength(1);
    expect(ranges[0]!.startMs).toBeGreaterThan(1500);
    expect(ranges[0]!.startMs).toBeLessThan(2500);
    expect(ranges[0]!.endMs).toBeGreaterThan(3500);
    expect(ranges[0]!.endMs).toBeLessThan(4500);
  }, 30000);

  it('respects minDurationMs so short gaps are ignored', async () => {
    const wav = path.join(dir, 'short.wav');
    // 1s tone + 0.5s silence + 1s tone; min duration 800ms should skip it
    await run('ffmpeg', [
      '-y',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
      '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=0.5',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
      '-filter_complex', '[0:a][1:a][2:a]concat=n=3:v=0:a=1[out]',
      '-map', '[out]',
      wav,
    ]);
    const ranges = await detectSilence(wav, { minDurationMs: 800 });
    expect(ranges).toEqual([]);
  }, 30000);
});
