import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export async function generateThumbnail(
  src: string,
  outPng: string,
  atMs = 0,
): Promise<void> {
  await run('ffmpeg', [
    '-y',
    '-ss', (atMs / 1000).toFixed(3),
    '-i', src,
    '-frames:v', '1',
    '-vf', 'scale=320:-2',
    outPng,
  ]);
}
