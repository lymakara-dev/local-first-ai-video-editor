import path from 'node:path';
import { defineConfig } from 'vitest/config';

const r = (p: string) => path.resolve(import.meta.dirname, p);

export default defineConfig({
  resolve: {
    alias: {
      '@lfve/core': r('packages/core/src/index.ts'),
      '@lfve/db': r('packages/db/src/index.ts'),
      '@lfve/video': r('packages/video/src/index.ts'),
      '@lfve/ai': r('packages/ai/src/index.ts'),
    },
  },
  test: {
    include: [
      'packages/*/src/**/*.test.ts',
      'apps/server/src/**/*.test.ts',
      'apps/server/test/**/*.test.ts',
      'apps/web/src/**/*.test.ts',
    ],
    environment: 'node',
    passWithNoTests: true,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
