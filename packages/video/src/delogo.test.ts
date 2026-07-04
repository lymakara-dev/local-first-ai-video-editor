import { describe, expect, it } from 'vitest';
import type { LogoRegion } from '@lfve/core';
import { logoFilters } from './delogo.js';

function region(over: Partial<LogoRegion> = {}): LogoRegion {
  return { x: 0.8, y: 0.05, w: 0.1, h: 0.1, method: 'delogo', ...over };
}

describe('logoFilters', () => {
  it('emits one chained delogo statement for delogo regions', () => {
    const { filters, outLabel } = logoFilters(
      'vt0',
      [region(), region({ x: 0.1, y: 0.1 })],
      1920,
      1080,
      'l0',
    );
    expect(filters).toHaveLength(1);
    expect(outLabel).toBe('l0d');
    expect(filters[0]).toBe(
      '[vt0]delogo=x=1536:y=54:w=192:h=108,delogo=x=192:y=108:w=192:h=108[l0d]',
    );
  });

  it('clamps delogo regions at least 1px inside the frame', () => {
    const { filters } = logoFilters('vt0', [region({ x: 0, y: 0 })], 1920, 1080, 'l0');
    expect(filters[0]).toContain('delogo=x=1:y=1:w=192:h=108');
  });

  it('emits split/crop/boxblur/overlay statements for blur regions', () => {
    const { filters, outLabel } = logoFilters('vt0', [region({ method: 'blur' })], 1920, 1080, 'l0');
    expect(filters).toEqual([
      '[vt0]split[l0b0a][l0b0b]',
      '[l0b0b]crop=192:108:1536:54,boxblur=luma_radius=10:luma_power=2:chroma_radius=10:chroma_power=2[l0b0c]',
      '[l0b0a][l0b0c]overlay=1536:54[l0b0]',
    ]);
    expect(outLabel).toBe('l0b0');
  });

  it('chains delogo output into blur regions', () => {
    const { filters, outLabel } = logoFilters(
      'vt0',
      [region(), region({ x: 0.1, method: 'blur' })],
      1920,
      1080,
      'l0',
    );
    expect(filters[0]).toContain('[vt0]delogo=');
    expect(filters[1]).toContain('[l0d]split');
    expect(outLabel).toBe('l0b0');
  });

  it('drops sub-2px regions and passes through when nothing remains', () => {
    const { filters, outLabel } = logoFilters(
      'vt0',
      [region({ w: 0.0001, h: 0.0001 })],
      1920,
      1080,
      'l0',
    );
    expect(filters).toEqual([]);
    expect(outLabel).toBe('vt0');
  });

  it('keeps the boxblur radius within half the region size', () => {
    // 12x12 px region: radius must be <= 6; we use floor(12/4)=3.
    const { filters } = logoFilters(
      'vt0',
      [region({ x: 0.5, y: 0.5, w: 12 / 1920, h: 12 / 1080, method: 'blur' })],
      1920,
      1080,
      'l0',
    );
    expect(filters[1]).toContain('boxblur=luma_radius=3');
  });
});
