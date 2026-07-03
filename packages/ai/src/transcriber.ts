import { Worker } from 'node:worker_threads';
import type { TranscriptSegment, TranscriptWord } from './segments.js';
import type { WorkerMessage } from './whisper-worker.js';

export interface TranscriptionResult {
  segments: TranscriptSegment[];
  words: TranscriptWord[];
}

/**
 * Transcribe a 16 kHz mono WAV file with Whisper in a worker thread.
 * Progress runs 0..1 (model load then inference).
 */
export function transcribeWav(
  wavPath: string,
  modelsDir: string,
  modelId: string,
  onProgress: (progress: number) => void,
  signal: AbortSignal,
): Promise<TranscriptionResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./whisper-worker.js', import.meta.url), {
      workerData: { wavPath, modelsDir, modelId },
    });

    const onAbort = () => {
      void worker.terminate();
      const err = new Error('transcription aborted');
      err.name = 'AbortError';
      reject(err);
    };
    if (signal.aborted) return onAbort();
    signal.addEventListener('abort', onAbort, { once: true });

    const cleanup = () => signal.removeEventListener('abort', onAbort);

    worker.on('message', (m: WorkerMessage) => {
      if (m.type === 'progress') onProgress(m.progress);
      else if (m.type === 'done') {
        cleanup();
        void worker.terminate();
        resolve({ segments: m.segments, words: m.words });
      } else {
        cleanup();
        void worker.terminate();
        reject(new Error(m.message));
      }
    });
    worker.on('error', (err) => {
      cleanup();
      reject(err);
    });
  });
}
