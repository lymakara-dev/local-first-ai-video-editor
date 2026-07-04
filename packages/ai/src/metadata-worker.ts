import { parentPort, workerData } from 'node:worker_threads';
import { env, pipeline } from '@huggingface/transformers';

interface WorkerInput {
  modelsDir: string;
  modelId: string;
  prompts: Record<string, string>;
}

async function main(): Promise<void> {
  const { modelsDir, modelId, prompts } = workerData as WorkerInput;
  env.cacheDir = modelsDir;

  const generate = await pipeline('text2text-generation', modelId, { dtype: 'q8' });
  const outputs: Record<string, string> = {};
  for (const [field, prompt] of Object.entries(prompts)) {
    const res = (await generate(prompt, { max_new_tokens: 96 })) as {
      generated_text: string;
    }[];
    outputs[field] = res[0]?.generated_text ?? '';
  }
  parentPort!.postMessage({ type: 'done', outputs });
}

main().catch((err: unknown) => {
  parentPort!.postMessage({
    type: 'error',
    message: err instanceof Error ? err.message : String(err),
  });
});
