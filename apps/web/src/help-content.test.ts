import { describe, expect, it } from 'vitest';
import { featureHelp, controlTips, type FeatureKey } from './help-content.js';

const KEYS: FeatureKey[] = [
  'media',
  'scenes',
  'chapters',
  'highlights',
  'metadata',
  'transcript',
  'captions',
  'silence',
  'logo',
  'export',
  'preview',
];

describe('featureHelp', () => {
  it('has complete, non-empty content for every feature', () => {
    for (const key of KEYS) {
      const f = featureHelp[key];
      expect(f, key).toBeDefined();
      expect(f.tip.trim().length, `${key}.tip`).toBeGreaterThan(0);
      expect(f.guide.title.trim().length, `${key}.title`).toBeGreaterThan(0);
      expect(f.guide.steps.length, `${key}.steps`).toBeGreaterThan(0);
      expect(f.guide.scenarios.length, `${key}.scenarios`).toBeGreaterThan(0);
      for (const s of f.guide.steps) expect(s.trim().length, `${key} step`).toBeGreaterThan(0);
      for (const sc of f.guide.scenarios) {
        expect(sc.name.trim().length, `${key} scenario name`).toBeGreaterThan(0);
        expect(sc.how.trim().length, `${key} scenario how`).toBeGreaterThan(0);
      }
    }
  });

  it('exposes exactly the expected feature keys', () => {
    expect(Object.keys(featureHelp).sort()).toEqual([...KEYS].sort());
  });
});

describe('controlTips', () => {
  it('has non-empty text for every control and includes the core toolbar controls', () => {
    for (const [k, v] of Object.entries(controlTips)) {
      expect(v.trim().length, k).toBeGreaterThan(0);
    }
    for (const k of ['undo', 'redo', 'play', 'export', 'cc', 'popCaptions', 'markLogo']) {
      expect(controlTips[k], k).toBeDefined();
    }
  });
});
