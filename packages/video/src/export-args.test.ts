import { describe, expect, it } from 'vitest';
import type { Asset, Clip, ExportSettings, Timeline, Track } from '@lfve/core';
import { buildExportArgs } from './export-args.js';
import { parseProgressLine } from './ffmpeg-run.js';

const settings: ExportSettings = {
  width: 1280,
  height: 720,
  fps: 30,
  crf: 20,
  preset: 'medium',
  fit: 'fit',
  outputPath: '/tmp/out.mp4',
};

function asset(id: string): Asset {
  return {
    id, projectId: 'p', kind: 'video', srcPath: `/media/${id}.mp4`,
    durationMs: 60000, width: 1920, height: 1080, fps: 30,
    codecJson: '{}', thumbnailPath: null, createdAt: 0,
  };
}

function track(id: string, kind: Track['kind']): Track {
  return { id, projectId: 'p', kind, name: id, sortOrder: 0, muted: false, locked: false };
}

function clip(id: string, trackId: string, assetId: string, startMs: number, durationMs: number, inMs = 0): Clip {
  return { id, trackId, assetId, startMs, durationMs, inMs, text: null };
}

function graphOf(args: string[]): string {
  const i = args.indexOf('-filter_complex');
  expect(i).toBeGreaterThan(-1);
  return args[i + 1]!;
}

describe('buildExportArgs', () => {
  it('builds a single-clip graph with trim, scale and encoder flags', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video'), track('a1', 'audio')],
      clips: [clip('c1', 'v1', 'A', 0, 2000, 500)],
    };
    const args = buildExportArgs(t, new Map([['A', asset('A')]]), settings, null);
    expect(args).toContain('/media/A.mp4');
    const g = graphOf(args);
    expect(g).toContain('trim=start=0.500:duration=2.000');
    expect(g).toContain('scale=1280:720:force_original_aspect_ratio=decrease');
    expect(g).toContain('concat=n=1:v=1:a=0[vout]');
    expect(args).toContain('libx264');
    expect(args).toContain('/tmp/out.mp4');
    expect(args.indexOf('-crf')).toBeGreaterThan(-1);
    expect(args[args.indexOf('-crf') + 1]).toBe('20');
  });

  it('fills gaps between clips with black video and silence', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video'), track('a1', 'audio')],
      clips: [clip('c1', 'v1', 'A', 0, 1000), clip('c2', 'v1', 'A', 2500, 1000)],
    };
    const args = buildExportArgs(t, new Map([['A', asset('A')]]), settings, null);
    const g = graphOf(args);
    expect(g).toContain('color=black:s=1280x720:r=30:d=1.500');
    expect(g).toContain('concat=n=3:v=1:a=0[vout]');
    // audio has no clips -> full-duration silence
    expect(g).toContain('anullsrc');
    expect(g).toContain('[aout]');
  });

  it('reuses one input per unique asset', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video')],
      clips: [clip('c1', 'v1', 'A', 0, 1000), clip('c2', 'v1', 'A', 1000, 1000, 5000)],
    };
    const args = buildExportArgs(t, new Map([['A', asset('A')]]), settings, null);
    expect(args.filter((a) => a === '-i')).toHaveLength(1);
    const g = graphOf(args);
    expect(g).toContain('trim=start=5.000:duration=1.000');
  });

  it('letterboxes with scale+pad in fit mode', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video')],
      clips: [clip('c1', 'v1', 'A', 0, 1000)],
    };
    const args = buildExportArgs(t, new Map([['A', asset('A')]]), settings, null);
    const g = graphOf(args);
    expect(g).toContain('scale=1280:720:force_original_aspect_ratio=decrease');
    expect(g).toContain('pad=1280:720:(ow-iw)/2:(oh-ih)/2');
    expect(g).not.toContain('crop=');
  });

  it('center-crops in fill mode (vertical social export)', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video')],
      clips: [clip('c1', 'v1', 'A', 0, 1000)],
    };
    const vertical: ExportSettings = { ...settings, width: 1080, height: 1920, fit: 'fill' };
    const args = buildExportArgs(t, new Map([['A', asset('A')]]), vertical, null);
    const g = graphOf(args);
    expect(g).toContain('scale=1080:1920:force_original_aspect_ratio=increase');
    expect(g).toContain('crop=1080:1920');
    expect(g).not.toContain('pad=');
  });

  it('burns in subtitles when an srt path is given', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video')],
      clips: [clip('c1', 'v1', 'A', 0, 1000)],
    };
    const args = buildExportArgs(t, new Map([['A', asset('A')]]), settings, '/tmp/subs.srt');
    const g = graphOf(args);
    expect(g).toContain("subtitles=filename='/tmp/subs.srt'[vout]");
  });

  it('escapes single quotes in the srt path', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video')],
      clips: [clip('c1', 'v1', 'A', 0, 1000)],
    };
    const args = buildExportArgs(t, new Map([['A', asset('A')]]), settings, "/tmp/it's.srt");
    expect(graphOf(args)).toContain("subtitles=filename='/tmp/it\\'s.srt'[vout]");
  });

  it('injects delogo filters after trim and before scaling', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video'), track('a1', 'audio')],
      clips: [clip('c1', 'v1', 'A', 0, 2000)],
    };
    const regions = new Map([
      ['A', [{ x: 0.8, y: 0.05, w: 0.1, h: 0.1, method: 'delogo' as const }]],
    ]);
    const args = buildExportArgs(t, new Map([['A', asset('A')]]), settings, null, regions);
    const g = graphOf(args);
    expect(g).toContain('delogo=x=1536:y=54:w=192:h=108');
    expect(g.indexOf('trim=')).toBeLessThan(g.indexOf('delogo='));
    expect(g.indexOf('delogo=')).toBeLessThan(g.indexOf('scale='));
    expect(g).toContain('concat=n=1:v=1:a=0[vout]');
  });

  it('applies regions to every clip of the marked asset but not others', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video'), track('a1', 'audio')],
      clips: [clip('c1', 'v1', 'A', 0, 1000), clip('c2', 'v1', 'B', 1000, 1000)],
    };
    const regions = new Map([
      ['A', [{ x: 0.8, y: 0.05, w: 0.1, h: 0.1, method: 'delogo' as const }]],
    ]);
    const args = buildExportArgs(
      t,
      new Map([
        ['A', asset('A')],
        ['B', asset('B')],
      ]),
      settings,
      null,
      regions,
    );
    const g = graphOf(args);
    expect(g.match(/delogo=/g)).toHaveLength(1);
  });

  it('skips logo filters for assets without probed dimensions', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video'), track('a1', 'audio')],
      clips: [clip('c1', 'v1', 'A', 0, 1000)],
    };
    const a = { ...asset('A'), width: null, height: null };
    const regions = new Map([
      ['A', [{ x: 0.8, y: 0.05, w: 0.1, h: 0.1, method: 'delogo' as const }]],
    ]);
    const args = buildExportArgs(t, new Map([['A', a]]), settings, null, regions);
    expect(graphOf(args)).not.toContain('delogo=');
  });
});

describe('parseProgressLine', () => {
  it('parses out_time_us into milliseconds', () => {
    expect(parseProgressLine('out_time_us=1500000')).toBe(1500);
    expect(parseProgressLine('frame=42')).toBeNull();
    expect(parseProgressLine('out_time_us=N/A')).toBeNull();
  });
});
