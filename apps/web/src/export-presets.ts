/** Social export presets: platform aspect ratios × quality (long edge). */

export type Aspect = '16:9' | '9:16' | '1:1';
export type Quality = '720p' | '1080p' | '4k';

export const PLATFORMS: { value: string; label: string; aspect: Aspect; hint: string }[] = [
  { value: 'youtube', label: 'YouTube', aspect: '16:9', hint: 'Widescreen 16:9' },
  { value: 'tiktok', label: 'TikTok', aspect: '9:16', hint: 'Vertical 9:16 (also Reels/Shorts)' },
  { value: 'facebook', label: 'Facebook', aspect: '1:1', hint: 'Square 1:1 feed' },
];

export const QUALITIES: { value: Quality; label: string; hint: string }[] = [
  { value: '720p', label: '720p', hint: 'Short edge 720' },
  { value: '1080p', label: '1080p', hint: 'Short edge 1080' },
  { value: '4k', label: '4K', hint: 'Short edge 2160' },
];

/** Quality names the short edge (720p → 720); the long edge follows the aspect. */
const SHORT_EDGE: Record<Quality, number> = { '720p': 720, '1080p': 1080, '4k': 2160 };

function even(n: number): number {
  return 2 * Math.round(n / 2);
}

export function exportDimensions(
  aspect: Aspect,
  quality: Quality,
): { width: number; height: number } {
  const short = SHORT_EDGE[quality];
  const [w, h] = aspect.split(':').map(Number) as [number, number];
  if (w >= h) return { width: even((short * w) / h), height: short };
  return { width: short, height: even((short * h) / w) };
}
