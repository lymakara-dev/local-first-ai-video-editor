import { describe, expect, it } from 'vitest';
import { exportDimensions, PLATFORMS, QUALITIES } from './export-presets.js';

describe('exportDimensions', () => {
  it('maps 16:9 (YouTube) to standard resolutions', () => {
    expect(exportDimensions('16:9', '720p')).toEqual({ width: 1280, height: 720 });
    expect(exportDimensions('16:9', '1080p')).toEqual({ width: 1920, height: 1080 });
    expect(exportDimensions('16:9', '4k')).toEqual({ width: 3840, height: 2160 });
  });

  it('maps 9:16 (TikTok) to vertical resolutions', () => {
    expect(exportDimensions('9:16', '1080p')).toEqual({ width: 1080, height: 1920 });
    expect(exportDimensions('9:16', '4k')).toEqual({ width: 2160, height: 3840 });
  });

  it('maps 1:1 (Facebook) to square resolutions', () => {
    expect(exportDimensions('1:1', '720p')).toEqual({ width: 720, height: 720 });
    expect(exportDimensions('1:1', '4k')).toEqual({ width: 2160, height: 2160 });
  });

  it('produces even dimensions for every platform × quality combination', () => {
    for (const p of PLATFORMS) {
      for (const q of QUALITIES) {
        const { width, height } = exportDimensions(p.aspect, q.value);
        expect(width % 2, `${p.aspect} ${q.value} width`).toBe(0);
        expect(height % 2, `${p.aspect} ${q.value} height`).toBe(0);
      }
    }
  });
});
