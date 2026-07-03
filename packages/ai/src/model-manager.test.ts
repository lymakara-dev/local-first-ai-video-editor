import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ModelManager } from './model-manager.js';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'lfve-models-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('ModelManager', () => {
  it('reports a model as cached when its config exists in the cache dir', () => {
    const mm = new ModelManager(dir);
    expect(mm.isCached('onnx-community/whisper-base')).toBe(false);
    const modelDir = path.join(dir, 'onnx-community', 'whisper-base');
    mkdirSync(modelDir, { recursive: true });
    writeFileSync(path.join(modelDir, 'config.json'), '{}');
    expect(mm.isCached('onnx-community/whisper-base')).toBe(true);
  });
});
