import type { LogoRegion } from '@lfve/core';

interface PxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * Clamp a pixel rect fully inside the frame with a `border` px margin on
 * every side (delogo requires >=1px; crop/overlay allow 0). Returns null
 * for rects that are, or collapse below, 2x2 px.
 */
function clampRect(p: PxRect, srcW: number, srcH: number, border: number): PxRect | null {
  if (p.w < 2 || p.h < 2) return null;
  const x = clamp(p.x, border, Math.max(border, srcW - border - 2));
  const y = clamp(p.y, border, Math.max(border, srcH - border - 2));
  const w = Math.min(p.w, srcW - border - x);
  const h = Math.min(p.h, srcH - border - y);
  if (w < 2 || h < 2) return null;
  return { x, y, w, h };
}

/**
 * Build filtergraph statements that clean logo regions off a clip's video.
 * Pure string building; statements are joinable with ';'. delogo regions
 * chain in a single statement; each blur region adds split/crop/overlay
 * statements. When every region is dropped the input label passes through.
 */
export function logoFilters(
  inLabel: string,
  regions: LogoRegion[],
  srcW: number,
  srcH: number,
  prefix: string,
): { filters: string[]; outLabel: string } {
  const delogos: PxRect[] = [];
  const blurs: PxRect[] = [];
  for (const r of regions) {
    const px: PxRect = {
      x: Math.round(r.x * srcW),
      y: Math.round(r.y * srcH),
      w: Math.round(r.w * srcW),
      h: Math.round(r.h * srcH),
    };
    const clamped = clampRect(px, srcW, srcH, r.method === 'delogo' ? 1 : 0);
    if (!clamped) continue;
    (r.method === 'delogo' ? delogos : blurs).push(clamped);
  }

  const filters: string[] = [];
  let cur = inLabel;
  if (delogos.length > 0) {
    const out = `${prefix}d`;
    const chain = delogos.map((p) => `delogo=x=${p.x}:y=${p.y}:w=${p.w}:h=${p.h}`).join(',');
    filters.push(`[${cur}]${chain}[${out}]`);
    cur = out;
  }
  blurs.forEach((p, i) => {
    // boxblur requires radius <= min(w,h)/2; quarter-size blurs hide most logos.
    const radius = Math.min(10, Math.max(1, Math.floor(Math.min(p.w, p.h) / 4)));
    const a = `${prefix}b${i}a`;
    const b = `${prefix}b${i}b`;
    const c = `${prefix}b${i}c`;
    const out = `${prefix}b${i}`;
    filters.push(`[${cur}]split[${a}][${b}]`);
    filters.push(
      `[${b}]crop=${p.w}:${p.h}:${p.x}:${p.y},` +
        `boxblur=luma_radius=${radius}:luma_power=2:chroma_radius=${radius}:chroma_power=2[${c}]`,
    );
    filters.push(`[${a}][${c}]overlay=${p.x}:${p.y}[${out}]`);
    cur = out;
  });
  return { filters, outLabel: cur };
}
