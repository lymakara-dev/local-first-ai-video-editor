import { describe, expect, it } from 'vitest';
import { LogoRegionSchema, MarkerKindSchema, parseLogoRegion } from './schemas.js';

describe('MarkerKindSchema', () => {
  it('includes the logo kind', () => {
    expect(MarkerKindSchema.parse('logo')).toBe('logo');
  });
});

describe('LogoRegionSchema', () => {
  it('accepts a normalized region and defaults method to delogo', () => {
    const r = LogoRegionSchema.parse({ x: 0.8, y: 0.05, w: 0.15, h: 0.1 });
    expect(r.method).toBe('delogo');
  });

  it('rejects out-of-range coordinates', () => {
    expect(() => LogoRegionSchema.parse({ x: 1.2, y: 0, w: 0.1, h: 0.1 })).toThrow();
    expect(() => LogoRegionSchema.parse({ x: 0, y: 0, w: -0.1, h: 0.1 })).toThrow();
  });
});

describe('parseLogoRegion', () => {
  it('round-trips a JSON-encoded region', () => {
    const json = JSON.stringify({ x: 0.1, y: 0.2, w: 0.3, h: 0.4, method: 'blur' });
    expect(parseLogoRegion(json)).toEqual({ x: 0.1, y: 0.2, w: 0.3, h: 0.4, method: 'blur' });
  });

  it('returns null for invalid or missing JSON', () => {
    expect(parseLogoRegion('not json')).toBeNull();
    expect(parseLogoRegion('{"x":5}')).toBeNull();
    expect(parseLogoRegion(null)).toBeNull();
    expect(parseLogoRegion(undefined)).toBeNull();
  });
});
