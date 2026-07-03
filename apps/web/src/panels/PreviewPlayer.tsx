import { useEffect, useMemo, useRef } from 'react';
import { timelineDurationMs } from '@lfve/core';
import { mediaUrl } from '../api.js';
import { useEditor } from '../store.js';

/**
 * Plays the source media of the clip under the playhead, seeked to the
 * correct offset (MVP preview: one clip at a time, no compositing).
 */
export function PreviewPlayer() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const timeline = useEditor((s) => s.timeline);
  const playheadMs = useEditor((s) => s.playheadMs);
  const playing = useEditor((s) => s.playing);

  const videoTrack = timeline.tracks.find((t) => t.kind === 'video');
  const activeClip = useMemo(() => {
    if (!videoTrack) return null;
    return (
      timeline.clips.find(
        (c) =>
          c.trackId === videoTrack.id &&
          c.assetId &&
          playheadMs >= c.startMs &&
          playheadMs < c.startMs + c.durationMs,
      ) ?? null
    );
  }, [timeline, videoTrack, playheadMs]);

  const subtitleText = useMemo(() => {
    const subIds = new Set(
      timeline.tracks.filter((t) => t.kind === 'subtitle' && !t.muted).map((t) => t.id),
    );
    return (
      timeline.clips.find(
        (c) =>
          subIds.has(c.trackId) &&
          c.text &&
          playheadMs >= c.startMs &&
          playheadMs < c.startMs + c.durationMs,
      )?.text ?? null
    );
  }, [timeline, playheadMs]);

  // Keep the <video> element in sync with the playhead & active clip.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!activeClip) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      return;
    }
    const src = mediaUrl(activeClip.assetId!);
    if (!video.src.endsWith(src)) video.src = src;
    const desired = (playheadMs - activeClip.startMs + activeClip.inMs) / 1000;
    if (Math.abs(video.currentTime - desired) > 0.3) {
      video.currentTime = desired;
    }
    if (playing && video.paused) void video.play().catch(() => undefined);
    if (!playing && !video.paused) video.pause();
  }, [activeClip, playing, playheadMs]);

  // Playback loop: advance the playhead each frame.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const st = useEditor.getState();
      const dt = now - last;
      last = now;
      const total = timelineDurationMs(st.timeline);
      const video = videoRef.current;
      let next: number;
      if (activeClip && video && !video.paused && video.readyState >= 2) {
        next = activeClip.startMs + video.currentTime * 1000 - activeClip.inMs;
        // If the media stalled at clip end, keep marching forward.
        if (next <= st.playheadMs) next = st.playheadMs + dt;
      } else {
        next = st.playheadMs + dt;
      }
      if (next >= total) {
        st.setPlayhead(total);
        st.setPlaying(false);
        return;
      }
      st.setPlayhead(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, activeClip]);

  return (
    <div className="preview">
      <div className="preview__stage">
        <video ref={videoRef} className="preview__video" muted={false} playsInline />
        {!activeClip && <div className="preview__empty">No clip at playhead</div>}
        {subtitleText && <div className="preview__subtitle">{subtitleText}</div>}
      </div>
    </div>
  );
}
