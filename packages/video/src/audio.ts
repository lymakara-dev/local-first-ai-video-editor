import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Extract mono 16 kHz PCM WAV — the input format Whisper expects. */
export async function extractWav16kMono(src: string, outWav: string): Promise<void> {
  await run('ffmpeg', [
    '-y',
    '-i', src,
    '-vn',
    '-ac', '1',
    '-ar', '16000',
    '-c:a', 'pcm_s16le',
    outWav,
  ]);
}
