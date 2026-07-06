import { useEffect, useState } from 'react';
import { deleteClip, splitClip } from '@lfve/core';
import { Button, IconButton, Toasts, Tooltip } from '@lfve/ui';
import { controlTips } from './help-content.js';
import { useEditor } from './store.js';
import { connectJobs } from './ws.js';
import { ProjectPicker } from './panels/ProjectPicker.js';
import { MediaLibrary } from './panels/MediaLibrary.js';
import { ScenesPanel } from './panels/ScenesPanel.js';
import { TranscriptPanel } from './panels/TranscriptPanel.js';
import { ChaptersPanel } from './panels/ChaptersPanel.js';
import { MetadataPanel } from './panels/MetadataPanel.js';
import { PreviewPlayer } from './panels/PreviewPlayer.js';
import { Inspector } from './panels/Inspector.js';
import { HighlightsPanel } from './panels/HighlightsPanel.js';
import { ExportDialog } from './panels/ExportDialog.js';
import { TimelineCanvas } from './timeline/TimelineCanvas.js';

function fmtTime(ms: number): string {
  const t = Math.max(0, Math.floor(ms));
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const cs = Math.floor((t % 1000) / 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function App() {
  const project = useEditor((s) => s.project);
  const toasts = useEditor((s) => s.toasts);
  const onJob = useEditor((s) => s.onJob);

  useEffect(() => connectJobs(onJob), [onJob]);

  return (
    <>
      {project ? <Editor /> : <ProjectPicker />}
      <Toasts items={toasts} />
    </>
  );
}

function Editor() {
  const project = useEditor((s) => s.project)!;
  const closeProject = useEditor((s) => s.closeProject);
  const playing = useEditor((s) => s.playing);
  const setPlaying = useEditor((s) => s.setPlaying);
  const playheadMs = useEditor((s) => s.playheadMs);
  const snap = useEditor((s) => s.snap);
  const toggleSnap = useEditor((s) => s.toggleSnap);
  const undo = useEditor((s) => s.undo);
  const redo = useEditor((s) => s.redo);
  const canUndo = useEditor((s) => s.canUndo);
  const canRedo = useEditor((s) => s.canRedo);
  const showSilence = useEditor((s) => s.showSilence);
  const toggleShowSilence = useEditor((s) => s.toggleShowSilence);
  const showHighlights = useEditor((s) => s.showHighlights);
  const toggleShowHighlights = useEditor((s) => s.toggleShowHighlights);
  const silenceRemoval = useEditor((s) => s.silenceRemoval);
  const acceptSilenceRemoval = useEditor((s) => s.acceptSilenceRemoval);
  const cancelSilenceRemoval = useEditor((s) => s.cancelSilenceRemoval);
  const narrow = useEditor((s) => s.narrow);
  const leftOpen = useEditor((s) => s.leftOpen);
  const rightOpen = useEditor((s) => s.rightOpen);
  const narrowLeft = useEditor((s) => s.narrowLeft);
  const narrowRight = useEditor((s) => s.narrowRight);
  const toggleLeft = useEditor((s) => s.toggleLeft);
  const toggleRight = useEditor((s) => s.toggleRight);
  const [exportOpen, setExportOpen] = useState(false);

  const leftVisible = narrow ? narrowLeft : leftOpen;
  const rightVisible = narrow ? narrowRight : rightOpen;

  // Track the responsive breakpoint; below it, side columns become overlays.
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1100px)');
    const apply = () => useEditor.getState().setNarrow(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const st = useEditor.getState();
      if (e.code === 'Space') {
        e.preventDefault();
        st.setPlaying(!st.playing);
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        st.undo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
      ) {
        e.preventDefault();
        st.redo();
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        // Split the selected clip (or any clip under the playhead) at the playhead.
        const t = st.timeline;
        const at = st.playheadMs;
        const candidates = t.clips.filter(
          (c) => at > c.startMs && at < c.startMs + c.durationMs,
        );
        const clip =
          candidates.find((c) => st.selection.includes(c.id)) ?? candidates[0];
        if (clip) st.applyCommand('Split clip', (tl) => splitClip(tl, clip.id, at));
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        const ids = st.selection;
        if (ids.length) {
          st.applyCommand('Delete clip', (tl) =>
            ids.reduce((acc, id) => deleteClip(acc, id), tl),
          );
          st.setSelection([]);
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="editor">
      <header className="toolbar">
        <div className="toolbar__group">
          <Button variant="ghost" onClick={closeProject}>
            ← Projects
          </Button>
          <span className="toolbar__project">{project.name}</span>
        </div>
        <div className="toolbar__group">
          <Tooltip content={controlTips.undo} placement="bottom">
            <IconButton label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
              ↩
            </IconButton>
          </Tooltip>
          <Tooltip content={controlTips.redo} placement="bottom">
            <IconButton label="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}>
              ↪
            </IconButton>
          </Tooltip>
          <Tooltip content={controlTips.snapping} placement="bottom">
            <IconButton label="Toggle snapping" active={snap} onClick={toggleSnap}>
              🧲
            </IconButton>
          </Tooltip>
          <Tooltip content={controlTips.silenceOverlays} placement="bottom">
            <IconButton
              label="Toggle silence overlays"
              active={showSilence}
              onClick={toggleShowSilence}
            >
              🔇
            </IconButton>
          </Tooltip>
          <Tooltip content={controlTips.highlightOverlays} placement="bottom">
            <IconButton
              label="Toggle highlight overlays"
              active={showHighlights}
              onClick={toggleShowHighlights}
            >
              ⭐
            </IconButton>
          </Tooltip>
          <Tooltip content={controlTips.play} placement="bottom">
            <IconButton
              label={playing ? 'Pause (Space)' : 'Play (Space)'}
              onClick={() => setPlaying(!playing)}
            >
              {playing ? '⏸' : '▶'}
            </IconButton>
          </Tooltip>
          <span className="toolbar__time">{fmtTime(playheadMs)}</span>
        </div>
        <div className="toolbar__group">
          <span className="toolbar__hint">S split · Del delete · Ctrl+wheel zoom</span>
          <Tooltip content={controlTips.toggleLeft} placement="bottom">
            <IconButton label="Toggle left panels" active={leftVisible} onClick={toggleLeft}>
              ◧
            </IconButton>
          </Tooltip>
          <Tooltip content={controlTips.toggleRight} placement="bottom">
            <IconButton label="Toggle right panels" active={rightVisible} onClick={toggleRight}>
              ◨
            </IconButton>
          </Tooltip>
          <Tooltip content={controlTips.export} placement="bottom">
            <Button variant="primary" onClick={() => setExportOpen(true)}>
              Export
            </Button>
          </Tooltip>
        </div>
      </header>

      <div
        className={[
          'editor__main',
          narrow ? 'editor__main--narrow' : '',
          !narrow && !leftVisible ? 'editor__main--no-left' : '',
          !narrow && !rightVisible ? 'editor__main--no-right' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {leftVisible && (
          <div className={`editor__left${narrow ? ' editor__left--overlay' : ''}`}>
            <MediaLibrary />
            <ScenesPanel />
            <ChaptersPanel />
            <MetadataPanel />
          </div>
        )}
        <PreviewPlayer />
        {rightVisible && (
          <div
            className={`editor__left${narrow ? ' editor__left--overlay editor__left--right' : ''}`}
          >
            <Inspector />
            <HighlightsPanel />
            <TranscriptPanel />
          </div>
        )}
      </div>

      {silenceRemoval && (
        <div className="silence-banner">
          <span>
            Remove {silenceRemoval.ranges.length} silent region
            {silenceRemoval.ranges.length === 1 ? '' : 's'} (
            {(silenceRemoval.totalMs / 1000).toFixed(1)}s) from the timeline?
          </span>
          <Button variant="primary" onClick={acceptSilenceRemoval}>
            Accept
          </Button>
          <Button variant="ghost" onClick={cancelSilenceRemoval}>
            Cancel
          </Button>
        </div>
      )}

      <div className="editor__timeline">
        <TimelineCanvas />
      </div>

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  );
}
