import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { detectScenes, filterMinGap, parseSceneScores } from './scenes.js';

const run = promisify(execFile);

const FIXTURE_STDOUT = `
frame:0    pts:51200  pts_time:2
lavfi.scene_score=0.980000
frame:1    pts:128000 pts_time:5
lavfi.scene_score=0.412000
`;

describe('parseSceneScores', () => {
  it('parses pts_time/scene_score pairs into ms boundaries', () => {
    const scenes = parseSceneScores(FIXTURE_STDOUT);
    expect(scenes).toEqual([
      { timeMs: 2000, score: 0.98 },
      { timeMs: 5000, score: 0.412 },
    ]);
  });

  it('returns empty for output without scene scores', () => {
    expect(parseSceneScores('frame:0 pts:1 pts_time:0.04\n')).toEqual([]);
  });
});

describe('detectScenes (real ffmpeg)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lfve-scenes-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('finds the hard cut in a red|blue video', async () => {
    const mp4 = path.join(dir, 'cut.mp4');
    await run('ffmpeg', [
      '-y',
      '-f', 'lavfi', '-i', 'color=red:d=2:s=320x240:r=25',
      '-f', 'lavfi', '-i', 'color=blue:d=2:s=320x240:r=25',
      '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[out]',
      '-map', '[out]',
      '-pix_fmt', 'yuv420p',
      mp4,
    ]);
    const scenes = await detectScenes(mp4);
    expect(scenes).toHaveLength(1);
    expect(scenes[0]!.timeMs).toBeGreaterThan(1800);
    expect(scenes[0]!.timeMs).toBeLessThan(2200);
    expect(scenes[0]!.score).toBeGreaterThan(0.3);
  }, 30000);

});

describe('filterMinGap', () => {
  it('drops boundaries closer than minSceneMs to the previous kept one', () => {
    const boundaries = [
      { timeMs: 1000, score: 0.9 },
      { timeMs: 1200, score: 0.5 },
      { timeMs: 2500, score: 0.7 },
      { timeMs: 2600, score: 0.4 },
    ];
    expect(filterMinGap(boundaries, 1000)).toEqual([
      { timeMs: 1000, score: 0.9 },
      { timeMs: 2500, score: 0.7 },
    ]);
  });

  it('also enforces the gap from time zero', () => {
    expect(filterMinGap([{ timeMs: 200, score: 1 }], 500)).toEqual([]);
  });
});
