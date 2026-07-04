import type { Asset, Clip, ExportSettings, LogoRegion, Timeline } from '@lfve/core';
import { timelineDurationMs } from '@lfve/core';
import { logoFilters } from './delogo.js';

function sec(ms: number): string {
  return (ms / 1000).toFixed(3);
}

function escapeFilterPath(p: string): string {
  return p.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Build the complete ffmpeg argument list for exporting a timeline.
 * Pure: no filesystem access, no spawning. MVP renders the first video
 * track and first audio track; subtitles are burned in from `srtPath`.
 */
export function buildExportArgs(
  t: Timeline,
  assets: Map<string, Asset>,
  s: ExportSettings,
  srtPath: string | null,
  logoRegions?: Map<string, LogoRegion[]>,
): string[] {
  const totalMs = timelineDurationMs(t);
  if (totalMs <= 0) throw new Error('Cannot export an empty timeline');

  const videoTrack = t.tracks.find((tr) => tr.kind === 'video');
  const audioTrack = t.tracks.find((tr) => tr.kind === 'audio');
  const clipsOn = (trackId: string | undefined): Clip[] =>
    trackId
      ? t.clips
          .filter((c) => c.trackId === trackId && c.assetId !== null)
          .sort((a, b) => a.startMs - b.startMs)
      : [];

  const videoClips = clipsOn(videoTrack?.id);
  const audioClips = clipsOn(audioTrack?.id);

  // One -i per unique asset, in order of first use.
  const inputOrder: string[] = [];
  const inputIndex = new Map<string, number>();
  for (const c of [...videoClips, ...audioClips]) {
    const id = c.assetId!;
    if (!inputIndex.has(id)) {
      const a = assets.get(id);
      if (!a) throw new Error(`Unknown asset ${id}`);
      inputIndex.set(id, inputOrder.length);
      inputOrder.push(a.srcPath);
    }
  }

  const filters: string[] = [];
  const size = `${s.width}x${s.height}`;

  // Video chain
  const vLabels: string[] = [];
  let cursor = 0;
  let n = 0;
  for (const c of videoClips) {
    if (c.startMs > cursor) {
      const label = `vg${n++}`;
      filters.push(
        `color=black:s=${size}:r=${s.fps}:d=${sec(c.startMs - cursor)},format=yuv420p[${label}]`,
      );
      vLabels.push(label);
    }
    const label = `v${n++}`;
    const frame =
      s.fit === 'fill'
        ? `scale=${s.width}:${s.height}:force_original_aspect_ratio=increase,` +
          `crop=${s.width}:${s.height}`
        : `scale=${s.width}:${s.height}:force_original_aspect_ratio=decrease,` +
          `pad=${s.width}:${s.height}:(ow-iw)/2:(oh-ih)/2`;
    const trimChain =
      `[${inputIndex.get(c.assetId!)}:v]` +
      `trim=start=${sec(c.inMs)}:duration=${sec(c.durationMs)},setpts=PTS-STARTPTS`;
    const frameChain = `${frame},fps=${s.fps},format=yuv420p[${label}]`;
    const a = assets.get(c.assetId!)!;
    const regions = logoRegions?.get(c.assetId!) ?? [];
    if (regions.length > 0 && a.width && a.height) {
      // Clean logo regions on source pixels: after trim, before scaling.
      const trimLabel = `${label}t`;
      filters.push(`${trimChain}[${trimLabel}]`);
      const logo = logoFilters(trimLabel, regions, a.width, a.height, `${label}l`);
      filters.push(...logo.filters);
      filters.push(`[${logo.outLabel}]${frameChain}`);
    } else {
      filters.push(`${trimChain},${frameChain}`);
    }
    vLabels.push(label);
    cursor = c.startMs + c.durationMs;
  }
  if (cursor < totalMs) {
    const label = `vg${n++}`;
    filters.push(
      `color=black:s=${size}:r=${s.fps}:d=${sec(totalMs - cursor)},format=yuv420p[${label}]`,
    );
    vLabels.push(label);
  }
  if (vLabels.length === 0) {
    filters.push(`color=black:s=${size}:r=${s.fps}:d=${sec(totalMs)},format=yuv420p[vg0]`);
    vLabels.push('vg0');
  }
  const vOutLabel = srtPath ? 'vcat' : 'vout';
  filters.push(
    `${vLabels.map((l) => `[${l}]`).join('')}concat=n=${vLabels.length}:v=1:a=0[${vOutLabel}]`,
  );
  if (srtPath) {
    filters.push(`[vcat]subtitles=filename='${escapeFilterPath(srtPath)}'[vout]`);
  }

  // Audio chain
  const AUDIO_NORM = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo';
  if (audioClips.length === 0) {
    filters.push(`anullsrc=r=48000:cl=stereo:d=${sec(totalMs)}[aout]`);
  } else {
    const aLabels: string[] = [];
    let aCursor = 0;
    let m = 0;
    for (const c of audioClips) {
      if (c.startMs > aCursor) {
        const label = `ag${m++}`;
        filters.push(`anullsrc=r=48000:cl=stereo:d=${sec(c.startMs - aCursor)}[${label}]`);
        aLabels.push(label);
      }
      const label = `a${m++}`;
      filters.push(
        `[${inputIndex.get(c.assetId!)}:a]` +
          `atrim=start=${sec(c.inMs)}:duration=${sec(c.durationMs)},asetpts=PTS-STARTPTS,` +
          `${AUDIO_NORM}[${label}]`,
      );
      aLabels.push(label);
      aCursor = c.startMs + c.durationMs;
    }
    if (aCursor < totalMs) {
      const label = `ag${m++}`;
      filters.push(`anullsrc=r=48000:cl=stereo:d=${sec(totalMs - aCursor)}[${label}]`);
      aLabels.push(label);
    }
    filters.push(
      `${aLabels.map((l) => `[${l}]`).join('')}concat=n=${aLabels.length}:v=0:a=1[aout]`,
    );
  }

  return [
    '-y',
    ...inputOrder.flatMap((p) => ['-i', p]),
    '-filter_complex',
    filters.join(';'),
    '-map', '[vout]',
    '-map', '[aout]',
    '-c:v', 'libx264',
    '-crf', String(s.crf),
    '-preset', s.preset,
    '-c:a', 'aac',
    '-b:a', '192k',
    '-movflags', '+faststart',
    s.outputPath,
  ];
}
