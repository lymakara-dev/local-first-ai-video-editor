import type { Job } from '@lfve/core';
import { WS_URL } from './api.js';

/** Subscribe to job updates; reconnects until the returned cleanup runs. */
export function connectJobs(onJob: (job: Job) => void): () => void {
  let ws: WebSocket | null = null;
  let closed = false;

  const connect = () => {
    if (closed) return;
    ws = new WebSocket(WS_URL);
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data as string) as { type: string; job?: Job };
        if (msg.type === 'job' && msg.job) onJob(msg.job);
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onclose = () => {
      if (!closed) setTimeout(connect, 1500);
    };
  };
  connect();

  return () => {
    closed = true;
    ws?.close();
  };
}
