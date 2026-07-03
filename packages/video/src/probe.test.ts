import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { probeMedia } from './probe.js';

const run = promisify(execFile);
let dir: string;
let fixture: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'lfve-video-'));
  fixture = path.join(dir, 'fixture.mp4');
  await run('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest',
    fixture,
  ]);
}, 60000);

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('probeMedia', () => {
  it('extracts kind, duration, dimensions and fps from a real file', async () => {
    const meta = await probeMedia(fixture);
    expect(meta.kind).toBe('video');
    expect(meta.durationMs).toBeGreaterThan(1800);
    expect(meta.durationMs).toBeLessThan(2300);
    expect(meta.width).toBe(320);
    expect(meta.height).toBe(240);
    expect(meta.fps).toBeCloseTo(30, 0);
  });

  it('rejects for a missing file', async () => {
    await expect(probeMedia('/nonexistent/file.mp4')).rejects.toThrow();
  });
});
