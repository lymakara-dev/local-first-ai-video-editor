import { useEffect, useMemo, useRef, useState } from 'react';
import type { CaptionStyle, Clip } from '@lfve/core';
import { parseCaptionStyle, timelineDurationMs } from '@lfve/core';
import { HelpPopover, Tooltip } from '@lfve/ui';
import { mediaUrl, type TranscriptSegmentDto } from '../api.js';
import { controlTips, featureHelp } from '../help-content.js';
import { useEditor } from '../store.js';
import { LogoOverlay } from './LogoOverlay.js';

/** Inline styles for the caption overlay derived from a CaptionStyle. */
function captionCss(s: CaptionStyle): React.CSSProperties {
  const stroke =
    s.strokeWidth > 0
      ? `${'-1px -1px 0 C, 1px -1px 0 C, -1px 1px 0 C, 1px 1px 0 C'.replaceAll('C', s.strokeColor)}${s.shadow ? ', 2px 2px 4px #000000cc' : ''}`
      : s.shadow
        ? '2px 2px 4px #000000cc'
        : undefined;
  return {
    fontSize: `${s.fontSizePct}cqh`,
    color: s.color,
    fontWeight: s.bold ? 700 : 400,
    fontFamily: s.fontFamily,
    textAlign: s.align,
    textShadow: stroke,
    background: s.background ?? undefined,
    top: s.position === 'top' ? `${s.safeAreaPct}%` : s.position === 'middle' ? '50%' : undefined,
    bottom: s.position === 'bottom' ? `${s.safeAreaPct}%` : undefined,
    transform: s.position === 'middle' ? 'translateY(-50%)' : undefined,
  };
}

function CaptionOverlay({ clip, playheadMs }: { clip: Clip; playheadMs: number }) {
  const transcripts = useEditor((s) => s.transcripts);
  const style = parseCaptionStyle(clip.styleJson);
  const endMs = clip.startMs + clip.durationMs;

  const words = useMemo(() => {
    if (!['karaoke', 'word'].includes(style.animation)) return null;
    const all = Object.values(transcripts).flatMap(
      (t) => JSON.parse(t.wordsJson) as TranscriptSegmentDto[],
    );
    const inRange = all.filter((w) => w.startMs >= clip.startMs && w.startMs < endMs);
    return inRange.length > 0 ? inRange : null;
  }, [transcripts, style.animation, clip.startMs, endMs]);

  const animClass =
    style.animation === 'fade' || style.animation === 'line'
      ? 'caption--fade'
      : style.animation === 'pop'
        ? 'caption--pop'
        : style.animation === 'scale'
          ? 'caption--scale'
          : '';

  return (
    <div key={clip.id} className={`preview__subtitle ${animClass}`} style={captionCss(style)}>
      {words
        ? words.map((w, i) => {
            const active = playheadMs >= w.startMs;
            if (style.animation === 'word' && !active) return null;
            return (
              <span key={i} className={active && style.animation === 'karaoke' ? 'caption__word--active' : undefined}>
                {w.text}{' '}
              </span>
            );
          })
        : clip.text}
    </div>
  );
}

/**
 * Plays the source media of the clip under the playhead, seeked to the
 * correct offset (MVP preview: one clip at a time, no compositing).
 */
export function PreviewPlayer() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const timeline = useEditor((s) => s.timeline);
  const playheadMs = useEditor((s) => s.playheadMs);
  const playing = useEditor((s) => s.playing);
  const assets = useEditor((s) => s.assets);
  const [markLogo, setMarkLogo] = useState(false);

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

  const activeAsset = activeClip ? (assets.find((a) => a.id === activeClip.assetId) ?? null) : null;
  const canMarkLogo = !!activeAsset?.width && !!activeAsset?.height;

  const subtitleClip = useMemo(() => {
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
      ) ?? null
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
        <div className="preview__help">
          <HelpPopover guide={featureHelp.preview.guide} />
          <HelpPopover guide={featureHelp.logo.guide} />
        </div>
        <div className="preview__frame">
          <video ref={videoRef} className="preview__video" muted={false} playsInline />
          {activeAsset && (
            <LogoOverlay
              assetId={activeAsset.id}
              marking={markLogo && canMarkLogo}
              onDone={() => setMarkLogo(false)}
            />
          )}
        </div>
        {!activeClip && <div className="preview__empty">No clip at playhead</div>}
        {subtitleClip && <CaptionOverlay clip={subtitleClip} playheadMs={playheadMs} />}
        <Tooltip content={controlTips.markLogo} placement="left">
          <button
            className={`preview__markbtn ${markLogo ? 'preview__markbtn--active' : ''}`}
            disabled={!canMarkLogo}
            onClick={() => setMarkLogo((v) => !v)}
          >
            Mark logo
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
