import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export interface MediaInfo {
  kind: 'video' | 'audio';
  durationMs: number;
  width: number | null;
  height: number | null;
  fps: number | null;
  codecJson: string;
}

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
}

function parseFps(rate: string | undefined): number | null {
  if (!rate) return null;
  const [num, den] = rate.split('/').map(Number);
  if (!num || !den) return null;
  return num / den;
}

export async function probeMedia(filePath: string): Promise<MediaInfo> {
  const { stdout } = await run('ffprobe', [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);
  const data = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: FfprobeStream[];
  };
  const streams = data.streams ?? [];
  const video = streams.find((s) => s.codec_type === 'video');
  const audio = streams.find((s) => s.codec_type === 'audio');
  if (!video && !audio) throw new Error(`No decodable streams in ${filePath}`);

  return {
    kind: video ? 'video' : 'audio',
    durationMs: Math.round(Number(data.format?.duration ?? 0) * 1000),
    width: video?.width ?? null,
    height: video?.height ?? null,
    fps: video ? parseFps(video.avg_frame_rate) : null,
    codecJson: JSON.stringify(
      streams.map((s) => ({ type: s.codec_type, codec: s.codec_name })),
    ),
  };
}
