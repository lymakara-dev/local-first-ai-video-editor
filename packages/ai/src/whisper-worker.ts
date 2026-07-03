import { readFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { env, pipeline } from '@huggingface/transformers';
import { parseWavToFloat32 } from './wav.js';
import { wordsToSegments } from './segments.js';
import type { TranscriptSegment, TranscriptWord } from './segments.js';

interface WorkerInput {
  wavPath: string;
  modelsDir: string;
  modelId: string;
}

export type WorkerMessage =
  | { type: 'progress'; progress: number }
  | { type: 'done'; segments: TranscriptSegment[]; words: TranscriptWord[] }
  | { type: 'error'; message: string };

const post = (m: WorkerMessage) => parentPort!.postMessage(m);

async function main(): Promise<void> {
  const { wavPath, modelsDir, modelId } = workerData as WorkerInput;
  env.cacheDir = modelsDir;

  const { audio } = parseWavToFloat32(readFileSync(wavPath));
  const durationMs = (audio.length / 16000) * 1000;

  // Model load/download: 0 -> 0.4 of overall progress.
  const seen = new Map<string, number>();
  const asr = await pipeline('automatic-speech-recognition', modelId, {
    dtype: 'q8',
    progress_callback: (info: { status?: string; file?: string; progress?: number }) => {
      if (info.status === 'progress' && info.file && typeof info.progress === 'number') {
        seen.set(info.file, info.progress);
        const avg = [...seen.values()].reduce((a, b) => a + b, 0) / seen.size;
        post({ type: 'progress', progress: (avg / 100) * 0.4 });
      }
    },
  });
  post({ type: 'progress', progress: 0.5 });

  const result = (await asr(audio, {
    chunk_length_s: 30,
    stride_length_s: 5,
    return_timestamps: 'word',
    task: 'transcribe',
  })) as { chunks?: { timestamp: [number, number | null]; text: string }[] };

  const words: TranscriptWord[] = (result.chunks ?? [])
    .filter((c) => c.text.trim().length > 0)
    .map((c) => ({
      startMs: Math.round(c.timestamp[0] * 1000),
      endMs: Math.round((c.timestamp[1] ?? c.timestamp[0]) * 1000),
      text: c.text.trim(),
    }));
  let segments = wordsToSegments(words);
  if (segments.length === 0 && (result.chunks?.length ?? 0) > 0) {
    // Model produced chunk-level timestamps only; use them as segments.
    segments = (result.chunks ?? []).map((c) => ({
      startMs: Math.round(c.timestamp[0] * 1000),
      endMs: Math.round((c.timestamp[1] ?? durationMs / 1000) * 1000),
      text: c.text,
    }));
  }
  post({ type: 'done', segments, words });
}

main().catch((err: unknown) => {
  post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
});
