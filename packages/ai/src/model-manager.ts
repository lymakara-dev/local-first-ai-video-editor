import { existsSync } from 'node:fs';
import path from 'node:path';

export const DEFAULT_WHISPER_MODEL = 'onnx-community/whisper-base';

/**
 * Manages the on-disk cache of AI models. transformers.js lays models out
 * as `<cacheDir>/<org>/<name>/...`; a model with its config present is
 * considered cached and usable offline.
 */
export class ModelManager {
  constructor(readonly modelsDir: string) {}

  isCached(modelId: string): boolean {
    return existsSync(path.join(this.modelsDir, ...modelId.split('/'), 'config.json'));
  }
}
