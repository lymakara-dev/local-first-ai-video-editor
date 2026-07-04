import { useState } from 'react';
import type { LogoRegion, Marker } from '@lfve/core';
import { parseLogoRegion } from '@lfve/core';
import { useEditor } from '../store.js';

interface DragRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function rectOf(d: DragRect): { x: number; y: number; w: number; h: number } {
  return {
    x: Math.min(d.x0, d.x1),
    y: Math.min(d.y0, d.y1),
    w: Math.abs(d.x1 - d.x0),
    h: Math.abs(d.y1 - d.y0),
  };
}

function pctBox(r: { x: number; y: number; w: number; h: number }): React.CSSProperties {
  return {
    left: `${r.x * 100}%`,
    top: `${r.y * 100}%`,
    width: `${r.w * 100}%`,
    height: `${r.h * 100}%`,
  };
}

/**
 * Overlays the preview frame with the asset's logo regions (live blur
 * approximation) and, while `marking`, lets the user drag out a new one.
 */
export function LogoOverlay({
  assetId,
  marking,
  onDone,
}: {
  assetId: string;
  marking: boolean;
  onDone(): void;
}) {
  const markers = useEditor((s) => s.markers);
  const addLogoRegion = useEditor((s) => s.addLogoRegion);
  const deleteMarker = useEditor((s) => s.deleteMarker);
  const [drag, setDrag] = useState<DragRect | null>(null);

  const regions = markers
    .filter((m) => m.kind === 'logo' && m.assetId === assetId)
    .map((m) => ({ marker: m, region: parseLogoRegion(m.dataJson) }))
    .filter((r): r is { marker: Marker; region: LogoRegion } => r.region !== null);

  function norm(e: React.PointerEvent<HTMLDivElement>): { x: number; y: number } {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: clamp01((e.clientX - rect.left) / rect.width),
      y: clamp01((e.clientY - rect.top) / rect.height),
    };
  }

  return (
    <div
      className={`logo-overlay ${marking ? 'logo-overlay--marking' : ''}`}
      onPointerDown={(e) => {
        if (!marking) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = norm(e);
        setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      }}
      onPointerMove={(e) => {
        if (!drag) return;
        const p = norm(e);
        setDrag({ ...drag, x1: p.x, y1: p.y });
      }}
      onPointerUp={() => {
        if (!drag) return;
        const r = rectOf(drag);
        setDrag(null);
        onDone();
        if (r.w > 0.01 && r.h > 0.01) {
          void addLogoRegion(assetId, { ...r, method: 'delogo' });
        }
      }}
    >
      {regions.map(({ marker, region }) => (
        <div
          key={marker.id}
          className={`logo-region ${region.method === 'delogo' ? 'logo-region--delogo' : ''}`}
          style={pctBox(region)}
          title={`Logo region (${region.method})`}
        >
          <button
            className="logo-region__delete"
            title="Remove region"
            onClick={() => void deleteMarker(marker.id)}
          >
            ×
          </button>
        </div>
      ))}
      {drag && <div className="logo-region logo-region--draft" style={pctBox(rectOf(drag))} />}
    </div>
  );
}
