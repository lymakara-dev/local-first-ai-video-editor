import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PATHS = 'PATHS';

export interface DataPaths {
  root: string;
  dbFile: string;
  assetsDir: string;
  modelsDir: string;
  exportsDir: string;
  tmpDir: string;
}

export function resolveDataPaths(): DataPaths {
  const root =
    process.env.LFVE_DATA_DIR ?? path.join(os.homedir(), '.local', 'share', 'lfve');
  const p: DataPaths = {
    root,
    dbFile: path.join(root, 'projects.db'),
    assetsDir: path.join(root, 'assets'),
    modelsDir: path.join(root, 'models'),
    exportsDir: path.join(root, 'exports'),
    tmpDir: path.join(root, 'tmp'),
  };
  for (const d of [p.root, p.assetsDir, p.modelsDir, p.exportsDir, p.tmpDir]) {
    mkdirSync(d, { recursive: true });
  }
  return p;
}
