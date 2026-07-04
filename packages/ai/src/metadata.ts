import { Worker } from 'node:worker_threads';
import { ModelManager } from './model-manager.js';
import type { TranscriptSegment } from './segments.js';

export const DEFAULT_METADATA_MODEL = 'Xenova/flan-t5-small';

export interface VideoMetadata {
  title: string;
  summary: string;
  hook: string;
  cta: string;
  keywords: string[];
  source: 'llm' | 'heuristic';
  generatedAt: number;
}

export type MetadataField = 'title' | 'summary' | 'hook' | 'cta';
export const METADATA_FIELDS: MetadataField[] = ['title', 'summary', 'hook', 'cta'];

const STOPWORDS = new Set(
  (
    'a an and are as at be but by for from has have i if in into is it its of on or so ' +
    'that the their them then there these they this to was we were what when where which ' +
    'who will with you your not can just do does did done our out up down over under ' +
    'about after before again more most some such no nor only own same than too very'
  ).split(' '),
);

/** Term-frequency keyword extraction with stopword and short-token filtering. */
export function extractKeywords(text: string, topN = 10): string[] {
  const counts = new Map<string, number>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9']+/)) {
    const token = raw.replace(/^'+|'+$/g, '');
    if (token.length < 3 || STOPWORDS.has(token) || /^\d+$/.test(token)) continue;
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, topN)
    .map(([w]) => w);
}

function sentenceCase(s: string): string {
  return s.length ? s[0]!.toUpperCase() + s.slice(1) : s;
}

/** Deterministic metadata from transcript structure; used when no LLM is cached. */
export function heuristicMetadata(
  segments: TranscriptSegment[],
  keywords: string[],
): Pick<VideoMetadata, MetadataField> {
  const first = segments[0]?.text.trim() ?? '';
  if (!first) {
    return { title: 'Untitled video', summary: '', hook: '', cta: '' };
  }
  const words = first.replace(/[.?!]+$/g, '').split(/\s+/);
  const lead = words.slice(0, 8).join(' ');
  const topic = keywords[0] ? sentenceCase(keywords[0]) : '';
  const title = topic && !lead.toLowerCase().includes(keywords[0]!) ? `${lead} — ${topic}` : lead;

  // Summary: opening sentence plus the sentence densest in keywords.
  const kw = new Set(keywords.slice(0, 5));
  let peak = '';
  let peakScore = 0;
  for (const s of segments.slice(1)) {
    const score = s.text
      .toLowerCase()
      .split(/[^a-z0-9']+/)
      .filter((t) => kw.has(t)).length;
    if (score > peakScore) {
      peakScore = score;
      peak = s.text.trim();
    }
  }
  const summary = peak && peak !== first ? `${first} ${peak}` : first;

  const cta = keywords.length
    ? `If you enjoyed this deep dive into ${keywords.slice(0, 2).join(' and ')}, subscribe for more.`
    : 'Subscribe for more videos like this.';

  return { title, summary, hook: first, cta };
}

interface LlmWorkerResult {
  type: 'done' | 'error';
  outputs?: Record<string, string>;
  message?: string;
}

function llmPrompts(transcriptHead: string): Record<MetadataField, string> {
  return {
    title: `Write a concise video title for this transcript:\n${transcriptHead}`,
    summary: `Summarize this video transcript in 2 sentences:\n${transcriptHead}`,
    hook: `Write one attention-grabbing opening line for a video about:\n${transcriptHead}`,
    cta: `Write a one-sentence call to action for viewers of this video:\n${transcriptHead}`,
  };
}

function runLlmWorker(
  modelsDir: string,
  modelId: string,
  prompts: Record<string, string>,
): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./metadata-worker.js', import.meta.url), {
      workerData: { modelsDir, modelId, prompts },
    });
    worker.on('message', (m: LlmWorkerResult) => {
      void worker.terminate();
      if (m.type === 'done' && m.outputs) resolve(m.outputs);
      else reject(new Error(m.message ?? 'metadata worker failed'));
    });
    worker.on('error', (err) => reject(err));
  });
}

/**
 * Generate metadata for a transcript. Uses the local flan-t5 model only when
 * it is already cached (never downloads inside a job); otherwise, or on any
 * LLM failure, falls back to the deterministic heuristic.
 */
export async function generateMetadata(
  segments: TranscriptSegment[],
  modelsDir: string,
  opts: { fields?: MetadataField[]; modelId?: string } = {},
): Promise<VideoMetadata> {
  const fields = opts.fields ?? METADATA_FIELDS;
  const modelId = opts.modelId ?? DEFAULT_METADATA_MODEL;
  const text = segments.map((s) => s.text).join(' ');
  const keywords = extractKeywords(text, 10);
  const base = heuristicMetadata(segments, keywords);

  let source: VideoMetadata['source'] = 'heuristic';
  const result: Pick<VideoMetadata, MetadataField> = { ...base };

  if (text.trim() && new ModelManager(modelsDir).isCached(modelId)) {
    try {
      const prompts = llmPrompts(text.slice(0, 2000));
      const wanted = Object.fromEntries(fields.map((f) => [f, prompts[f]]));
      const outputs = await runLlmWorker(modelsDir, modelId, wanted);
      for (const f of fields) {
        const out = outputs[f]?.trim();
        if (out) result[f] = out;
      }
      source = 'llm';
    } catch {
      // Model failed to load or generate; heuristic values stay in place.
    }
  }

  return { ...result, keywords, source, generatedAt: Date.now() };
}
