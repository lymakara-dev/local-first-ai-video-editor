import { describe, expect, it } from 'vitest';
import { computePlacement } from './placement.js';

const vp = { width: 1000, height: 800 };

describe('computePlacement', () => {
  it('places above the trigger when preferred=top has room', () => {
    const trigger = { top: 400, left: 400, width: 40, height: 20 };
    const p = computePlacement(trigger, { width: 200, height: 100 }, vp, 'top');
    expect(p.placement).toBe('top');
    // bottom of card sits GAP(8) above the trigger top
    expect(p.top).toBe(400 - 100 - 8);
  });

  it('flips to bottom when there is no room above', () => {
    const trigger = { top: 10, left: 400, width: 40, height: 20 };
    const p = computePlacement(trigger, { width: 200, height: 100 }, vp, 'top');
    expect(p.placement).toBe('bottom');
    expect(p.top).toBe(10 + 20 + 8);
  });

  it('clamps horizontally so the card stays in the viewport', () => {
    const trigger = { top: 400, left: 980, width: 40, height: 20 };
    const p = computePlacement(trigger, { width: 200, height: 100 }, vp, 'top');
    expect(p.left).toBeGreaterThanOrEqual(8);
    expect(p.left).toBeLessThanOrEqual(vp.width - 200 - 8);
  });
});
