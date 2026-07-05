export type Placement = 'top' | 'bottom' | 'left' | 'right';
export interface Rect { top: number; left: number; width: number; height: number }
export interface Size { width: number; height: number }
export interface Viewport { width: number; height: number }
export interface Positioned { left: number; top: number; placement: Placement }

const GAP = 8;

const opposite = (p: Placement): Placement =>
  p === 'top' ? 'bottom' : p === 'bottom' ? 'top' : p === 'left' ? 'right' : 'left';

const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, hi < lo ? lo : v));

function place(t: Rect, c: Size, p: Placement): { left: number; top: number } {
  switch (p) {
    case 'top':
      return { left: t.left + t.width / 2 - c.width / 2, top: t.top - c.height - GAP };
    case 'bottom':
      return { left: t.left + t.width / 2 - c.width / 2, top: t.top + t.height + GAP };
    case 'left':
      return { left: t.left - c.width - GAP, top: t.top + t.height / 2 - c.height / 2 };
    case 'right':
      return { left: t.left + t.width + GAP, top: t.top + t.height / 2 - c.height / 2 };
  }
}

function fits(pos: { left: number; top: number }, c: Size, vp: Viewport): boolean {
  return (
    pos.left >= GAP &&
    pos.top >= GAP &&
    pos.left + c.width <= vp.width - GAP &&
    pos.top + c.height <= vp.height - GAP
  );
}

export function computePlacement(
  trigger: Rect,
  content: Size,
  viewport: Viewport,
  preferred: Placement = 'top',
): Positioned {
  for (const p of [preferred, opposite(preferred), 'top', 'bottom', 'left', 'right'] as Placement[]) {
    const pos = place(trigger, content, p);
    // Accept a side that fits on its primary axis; clamp the cross axis.
    const primaryOk =
      p === 'top' || p === 'bottom'
        ? pos.top >= GAP && pos.top + content.height <= viewport.height - GAP
        : pos.left >= GAP && pos.left + content.width <= viewport.width - GAP;
    if (primaryOk || fits(pos, content, viewport)) {
      return {
        left: clamp(pos.left, GAP, viewport.width - content.width - GAP),
        top: clamp(pos.top, GAP, viewport.height - content.height - GAP),
        placement: p,
      };
    }
  }
  const pos = place(trigger, content, preferred);
  return {
    left: clamp(pos.left, GAP, viewport.width - content.width - GAP),
    top: clamp(pos.top, GAP, viewport.height - content.height - GAP),
    placement: preferred,
  };
}
