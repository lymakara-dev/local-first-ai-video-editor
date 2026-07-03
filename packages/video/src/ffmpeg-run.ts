import { spawn } from 'node:child_process';

/** Parse one line of `ffmpeg -progress pipe:1` output into milliseconds. */
export function parseProgressLine(line: string): number | null {
  const m = /^out_time_us=(\d+)$/.exec(line.trim());
  if (!m) return null;
  return Number(m[1]) / 1000;
}

/**
 * Run ffmpeg with the given args, reporting output timestamps as they are
 * written. Rejects on non-zero exit; rejects with name 'AbortError' when
 * cancelled through the signal.
 */
export function runFfmpeg(
  args: string[],
  onProgressMs: (outTimeMs: number) => void,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-nostdin', '-progress', 'pipe:1', '-nostats', ...args]);
    let stderr = '';
    let aborted = false;

    const onAbort = () => {
      aborted = true;
      child.kill('SIGKILL');
    };
    if (signal.aborted) onAbort();
    signal.addEventListener('abort', onAbort, { once: true });

    let buf = '';
    child.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const ms = parseProgressLine(line);
        if (ms !== null) onProgressMs(ms);
      }
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString();
      if (stderr.length > 65536) stderr = stderr.slice(-32768);
    });
    child.on('error', (err) => {
      signal.removeEventListener('abort', onAbort);
      reject(err);
    });
    child.on('close', (code) => {
      signal.removeEventListener('abort', onAbort);
      if (aborted) {
        const err = new Error('ffmpeg aborted');
        err.name = 'AbortError';
        reject(err);
      } else if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited with code ${code}:\n${stderr.slice(-4000)}`));
      }
    });
  });
}
