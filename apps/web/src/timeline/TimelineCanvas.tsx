import { useEffect, useRef, useState } from 'react';
import type { Clip, Timeline } from '@lfve/core';
import { addClip, moveClip, snapCandidates, snapTo, trimClip } from '@lfve/core';
import { useEditor } from '../store.js';

export const RULER_H = 28;
export const TRACK_H = 64;
export const HEADER_W = 110;
const EDGE_PX = 6;
const SNAP_PX = 8;

type DragState =
  | { type: 'seek' }
  | {
      type: 'move' | 'trim-start' | 'trim-end';
      clipId: string;
      before: Timeline;
      startX: number;
      startY: number;
      origStartMs: number;
      moved: boolean;
    }
  | null;

interface Hit {
  kind: 'ruler' | 'clip' | 'clip-edge-start' | 'clip-edge-end' | 'empty';
  clip?: Clip;
  trackIndex: number;
  timeMs: number;
}

export function TimelineCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 300 });
  const [scrollLeft, setScrollLeft] = useState(0);
  const dragRef = useRef<DragState>(null);

  const timeline = useEditor((s) => s.timeline);
  const assets = useEditor((s) => s.assets);
  const selection = useEditor((s) => s.selection);
  const playheadMs = useEditor((s) => s.playheadMs);
  const zoom = useEditor((s) => s.zoom);
  const snap = useEditor((s) => s.snap);
  const markers = useEditor((s) => s.markers);
  const showSilence = useEditor((s) => s.showSilence);
  const showHighlights = useEditor((s) => s.showHighlights);
  const silenceRemoval = useEditor((s) => s.silenceRemoval);

  const msToPx = (ms: number) => (ms / 1000) * zoom;
  const pxToMs = (px: number) => (px / zoom) * 1000;

  // Track container size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  function hitTest(x: number, y: number): Hit {
    const timeMs = Math.max(0, pxToMs(x - HEADER_W + scrollLeft));
    if (y < RULER_H) return { kind: 'ruler', trackIndex: -1, timeMs };
    const trackIndex = Math.floor((y - RULER_H) / TRACK_H);
    const track = timeline.tracks[trackIndex];
    if (!track || x < HEADER_W) return { kind: 'empty', trackIndex, timeMs };
    for (const clip of timeline.clips) {
      if (clip.trackId !== track.id) continue;
      const cx0 = HEADER_W + msToPx(clip.startMs) - scrollLeft;
      const cx1 = HEADER_W + msToPx(clip.startMs + clip.durationMs) - scrollLeft;
      if (x >= cx0 - EDGE_PX && x <= cx1 + EDGE_PX) {
        if (Math.abs(x - cx0) <= EDGE_PX) {
          return { kind: 'clip-edge-start', clip, trackIndex, timeMs };
        }
        if (Math.abs(x - cx1) <= EDGE_PX) {
          return { kind: 'clip-edge-end', clip, trackIndex, timeMs };
        }
        if (x >= cx0 && x <= cx1) return { kind: 'clip', clip, trackIndex, timeMs };
      }
    }
    return { kind: 'empty', trackIndex, timeMs };
  }

  function onPointerDown(e: React.PointerEvent) {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const st = useEditor.getState();
    const hit = hitTest(x, y);

    if (hit.kind === 'ruler' || hit.kind === 'empty') {
      if (hit.kind === 'ruler') {
        st.setPlaying(false);
        st.setPlayhead(hit.timeMs);
        dragRef.current = { type: 'seek' };
      } else {
        st.setSelection([]);
      }
    } else if (hit.clip) {
      st.setSelection([hit.clip.id]);
      dragRef.current = {
        type:
          hit.kind === 'clip'
            ? 'move'
            : hit.kind === 'clip-edge-start'
              ? 'trim-start'
              : 'trim-end',
        clipId: hit.clip.id,
        before: st.timeline,
        startX: x,
        startY: y,
        origStartMs: hit.clip.startMs,
        moved: false,
      };
    }
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    const drag = dragRef.current;
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const st = useEditor.getState();

    if (!drag) {
      const hit = hitTest(x, y);
      const el = canvasRef.current!;
      el.style.cursor =
        hit.kind === 'clip-edge-start' || hit.kind === 'clip-edge-end'
          ? 'ew-resize'
          : hit.kind === 'clip'
            ? 'grab'
            : 'default';
      return;
    }

    if (drag.type === 'seek') {
      st.setPlayhead(Math.max(0, pxToMs(x - HEADER_W + scrollLeft)));
      return;
    }

    const dxMs = pxToMs(x - drag.startX);
    if (Math.abs(x - drag.startX) + Math.abs(y - drag.startY) > 3) drag.moved = true;
    if (!drag.moved) return;

    if (drag.type === 'move') {
      const clip = drag.before.clips.find((c) => c.id === drag.clipId)!;
      let desired = drag.origStartMs + dxMs;
      if (snap) {
        const cands = [...snapCandidates(drag.before, drag.clipId), st.playheadMs, 0];
        const threshold = pxToMs(SNAP_PX);
        const snappedStart = snapTo(desired, cands, threshold);
        const snappedEnd = snapTo(desired + clip.durationMs, cands, threshold);
        desired =
          snappedStart !== desired
            ? snappedStart
            : snappedEnd !== desired + clip.durationMs
              ? snappedEnd - clip.durationMs
              : desired;
      }
      // Allow vertical move only across tracks of the same kind.
      const trackIndex = Math.max(0, Math.floor((y - RULER_H) / TRACK_H));
      const origTrack = drag.before.tracks.find((t) => t.id === clip.trackId)!;
      const target = timeline.tracks[trackIndex];
      const targetTrackId =
        target && target.kind === origTrack.kind ? target.id : clip.trackId;
      st.previewTimeline(moveClip(drag.before, drag.clipId, targetTrackId, desired));
    } else {
      const edge = drag.type === 'trim-start' ? 'start' : 'end';
      st.previewTimeline(trimClip(drag.before, drag.clipId, edge, dxMs));
    }
  }

  function onPointerUp() {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.type === 'seek') return;
    const st = useEditor.getState();
    if (!drag.moved) return;
    const after = st.timeline;
    const label =
      drag.type === 'move'
        ? 'Move clip'
        : drag.type === 'trim-start'
          ? 'Trim clip start'
          : 'Trim clip end';
    // The preview already computed the final state; commit it against `before`.
    st.commitDrag(label, drag.before, () => after);
  }

  function onWheel(e: React.WheelEvent) {
    if (e.ctrlKey || e.metaKey) {
      const st = useEditor.getState();
      st.setZoom(zoom * (e.deltaY > 0 ? 0.85 : 1.18));
    } else {
      setScrollLeft((s) => Math.max(0, s + (e.deltaX || e.deltaY)));
    }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    const assetId = e.dataTransfer.getData('lfve/asset');
    if (!assetId) return;
    const asset = assets.find((a) => a.id === assetId);
    if (!asset) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const st = useEditor.getState();
    const track = st.timeline.tracks.find((t) => t.kind === asset.kind);
    if (!track) return;
    let at = Math.max(0, pxToMs(x - HEADER_W + scrollLeft));
    if (snap) {
      at = snapTo(at, [...snapCandidates(st.timeline, null), st.playheadMs, 0], pxToMs(SNAP_PX));
    }
    const clip: Clip = {
      id: crypto.randomUUID(),
      trackId: track.id,
      assetId: asset.id,
      startMs: Math.round(at),
      durationMs: asset.durationMs,
      inMs: 0,
      text: null,
    };
    st.applyCommand('Add clip', (t) => addClip(t, clip));
  }

  // Draw
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    const css = (name: string) =>
      getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const colors = {
      bg: css('--bg-0') || '#0f1115',
      lane: css('--bg-1') || '#161922',
      laneAlt: css('--bg-2') || '#1e2230',
      border: css('--border') || '#2c3245',
      text: css('--text-1') || '#b8bfce',
      textDim: css('--text-2') || '#7c869c',
      accent: css('--accent') || '#6c8cff',
      danger: css('--danger') || '#ff5c6c',
    };

    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, size.w, size.h);

    // Ruler
    ctx.fillStyle = colors.lane;
    ctx.fillRect(0, 0, size.w, RULER_H);
    const stepOptions = [100, 250, 500, 1000, 2000, 5000, 10000, 30000, 60000];
    const stepMs = stepOptions.find((s) => msToPx(s) >= 70) ?? 60000;
    const firstTick = Math.floor(pxToMs(scrollLeft) / stepMs) * stepMs;
    ctx.font = '10px sans-serif';
    for (let t = firstTick; ; t += stepMs) {
      const x = HEADER_W + msToPx(t) - scrollLeft;
      if (x > size.w) break;
      if (x < HEADER_W) continue;
      ctx.strokeStyle = colors.border;
      ctx.beginPath();
      ctx.moveTo(x, RULER_H - 8);
      ctx.lineTo(x, RULER_H);
      ctx.stroke();
      ctx.fillStyle = colors.textDim;
      const total = Math.floor(t / 1000);
      const label = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
      ctx.fillText(label, x + 4, RULER_H - 10);
    }

    // Track lanes + clips
    timeline.tracks.forEach((track, i) => {
      const y = RULER_H + i * TRACK_H;
      ctx.fillStyle = i % 2 === 0 ? colors.lane : colors.laneAlt;
      ctx.fillRect(HEADER_W, y, size.w - HEADER_W, TRACK_H - 2);

      for (const clip of timeline.clips) {
        if (clip.trackId !== track.id) continue;
        const x0 = HEADER_W + msToPx(clip.startMs) - scrollLeft;
        const w = Math.max(2, msToPx(clip.durationMs));
        if (x0 + w < HEADER_W || x0 > size.w) continue;
        const selected = selection.includes(clip.id);
        const hue =
          track.kind === 'video' ? '#3d5afe33' : track.kind === 'audio' ? '#26c6da2e' : '#ffb74d2e';
        const edge =
          track.kind === 'video' ? '#5c7cfa' : track.kind === 'audio' ? '#26c6da' : '#ffb74d';
        ctx.fillStyle = hue;
        ctx.strokeStyle = selected ? colors.accent : edge;
        ctx.lineWidth = selected ? 2 : 1;
        const ry = y + 6;
        const rh = TRACK_H - 14;
        ctx.beginPath();
        ctx.roundRect(x0, ry, w, rh, 5);
        ctx.fill();
        ctx.stroke();

        // Silence overlays: map asset-relative silence markers into this clip's window.
        if (showSilence && clip.assetId) {
          for (const m of markers) {
            if (m.kind !== 'silence' || m.assetId !== clip.assetId) continue;
            const s0 = Math.max(m.startMs, clip.inMs);
            const s1 = Math.min(m.endMs, clip.inMs + clip.durationMs);
            if (s1 <= s0) continue;
            const sx = HEADER_W + msToPx(clip.startMs + (s0 - clip.inMs)) - scrollLeft;
            const sw = Math.max(1, msToPx(s1 - s0));
            ctx.fillStyle = '#ff5c6c2e';
            ctx.fillRect(sx, ry + 1, sw, rh - 2);
            ctx.strokeStyle = '#ff5c6c66';
            ctx.lineWidth = 1;
            ctx.strokeRect(sx + 0.5, ry + 1.5, sw - 1, rh - 3);
          }
        }

        // Highlight overlays (green) mirror the silence mapping.
        if (showHighlights && clip.assetId) {
          for (const m of markers) {
            if (m.kind !== 'highlight' || m.assetId !== clip.assetId) continue;
            const s0 = Math.max(m.startMs, clip.inMs);
            const s1 = Math.min(m.endMs, clip.inMs + clip.durationMs);
            if (s1 <= s0) continue;
            const sx = HEADER_W + msToPx(clip.startMs + (s0 - clip.inMs)) - scrollLeft;
            const sw = Math.max(1, msToPx(s1 - s0));
            ctx.fillStyle = '#4caf5026';
            ctx.fillRect(sx, ry + 1, sw, rh - 2);
            ctx.strokeStyle = '#4caf5066';
            ctx.lineWidth = 1;
            ctx.strokeRect(sx + 0.5, ry + 1.5, sw - 1, rh - 3);
          }
        }

        // Scene boundary ticks (amber triangles at the top edge of the clip).
        if (clip.assetId) {
          for (const m of markers) {
            if (m.kind !== 'scene' || m.assetId !== clip.assetId) continue;
            if (m.startMs < clip.inMs || m.startMs >= clip.inMs + clip.durationMs) continue;
            const tx = HEADER_W + msToPx(clip.startMs + (m.startMs - clip.inMs)) - scrollLeft;
            if (tx < HEADER_W || tx > size.w) continue;
            ctx.fillStyle = '#ffb74d';
            ctx.beginPath();
            ctx.moveTo(tx - 4, ry);
            ctx.lineTo(tx + 4, ry);
            ctx.lineTo(tx, ry + 6);
            ctx.closePath();
            ctx.fill();
          }
        }

        const asset = clip.assetId ? assets.find((a) => a.id === clip.assetId) : null;
        const label = clip.text ?? asset?.srcPath.split('/').pop() ?? 'clip';
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0 + 4, ry, Math.max(0, w - 8), rh);
        ctx.clip();
        ctx.fillStyle = colors.text;
        ctx.font = '11px sans-serif';
        ctx.fillText(label, x0 + 8, ry + rh / 2 + 4);
        ctx.restore();
      }

      // Track header
      ctx.fillStyle = colors.laneAlt;
      ctx.fillRect(0, y, HEADER_W, TRACK_H - 2);
      ctx.strokeStyle = colors.border;
      ctx.strokeRect(0.5, y + 0.5, HEADER_W - 1, TRACK_H - 3);
      ctx.fillStyle = colors.text;
      ctx.font = '11px sans-serif';
      ctx.fillText(track.name, 10, y + 20);
      ctx.fillStyle = colors.textDim;
      ctx.fillText(track.kind, 10, y + 36);
    });

    // Chapter flags on the ruler (timeline-relative markers).
    for (const m of markers) {
      if (m.kind !== 'chapter') continue;
      const cx = HEADER_W + msToPx(m.startMs) - scrollLeft;
      if (cx < HEADER_W || cx > size.w) continue;
      ctx.fillStyle = colors.accent;
      ctx.fillRect(cx, 0, 1.5, RULER_H);
      ctx.beginPath();
      ctx.moveTo(cx, 2);
      ctx.lineTo(cx + 9, 6);
      ctx.lineTo(cx, 10);
      ctx.closePath();
      ctx.fill();
      if (m.label) {
        ctx.fillStyle = colors.textDim;
        ctx.font = '9px sans-serif';
        ctx.fillText(m.label.slice(0, 18), cx + 11, 9);
      }
    }

    // Pending silence-removal ranges span all tracks as hatched columns.
    if (silenceRemoval) {
      for (const r of silenceRemoval.ranges) {
        const x0 = HEADER_W + msToPx(r.startMs) - scrollLeft;
        const w = Math.max(1, msToPx(r.endMs - r.startMs));
        if (x0 + w < HEADER_W || x0 > size.w) continue;
        ctx.fillStyle = '#ff5c6c40';
        ctx.fillRect(x0, RULER_H, w, size.h - RULER_H);
      }
    }

    // Playhead
    const px = HEADER_W + msToPx(playheadMs) - scrollLeft;
    if (px >= HEADER_W) {
      ctx.strokeStyle = colors.danger;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, size.h);
      ctx.stroke();
      ctx.fillStyle = colors.danger;
      ctx.beginPath();
      ctx.moveTo(px - 5, 0);
      ctx.lineTo(px + 5, 0);
      ctx.lineTo(px, 8);
      ctx.closePath();
      ctx.fill();
    }
  }, [timeline, assets, selection, playheadMs, zoom, snap, scrollLeft, size, markers, showSilence, showHighlights, silenceRemoval]);

  return (
    <div
      ref={containerRef}
      className="timeline-container"
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h, display: 'block' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
      />
    </div>
  );
}
