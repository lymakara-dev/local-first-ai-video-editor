import { useMemo, useState } from 'react';
import type { Marker } from '@lfve/core';
import { featureHelp } from '../help-content.js';
import { Button, HelpPopover, IconButton, Input, Panel, Select } from '@lfve/ui';
import { markerThumbnailUrl } from '../api.js';
import { useEditor, usePanelCollapse } from '../store.js';

function fmtMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function ScenesPanel() {
  const collapse = usePanelCollapse('scenes');
  const assets = useEditor((s) => s.assets);
  const markers = useEditor((s) => s.markers);
  const timeline = useEditor((s) => s.timeline);
  const setPlayhead = useEditor((s) => s.setPlayhead);
  const analyzeScenes = useEditor((s) => s.analyzeScenes);
  const renameMarker = useEditor((s) => s.renameMarker);
  const deleteMarker = useEditor((s) => s.deleteMarker);
  const splitSceneAtPlayhead = useEditor((s) => s.splitSceneAtPlayhead);
  const toast = useEditor((s) => s.toast);
  const jobs = useEditor((s) => s.jobs);

  const videoAssets = useMemo(() => assets.filter((a) => a.kind === 'video'), [assets]);
  const [assetId, setAssetId] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const selected = videoAssets.find((a) => a.id === assetId) ?? videoAssets[0];
  const boundaries = useMemo(
    () =>
      markers
        .filter((m) => m.kind === 'scene' && m.assetId === selected?.id)
        .sort((a, b) => a.startMs - b.startMs),
    [markers, selected],
  );
  const running = Object.values(jobs).some(
    (j) => j.type === 'scenes' && (j.status === 'running' || j.status === 'queued'),
  );

  /** Seek the timeline to where this asset time plays (first matching clip). */
  function jumpTo(m: Marker) {
    const clip = timeline.clips.find(
      (c) =>
        c.assetId === m.assetId &&
        m.startMs >= c.inMs &&
        m.startMs < c.inMs + c.durationMs,
    );
    if (!clip) {
      toast('info', 'This scene is not on the timeline');
      return;
    }
    setPlayhead(clip.startMs + (m.startMs - clip.inMs));
  }

  if (videoAssets.length === 0) return null;

  return (
    <Panel
      {...collapse}
      title="Scenes"
      actions={
        <>
          <Button
            variant="ghost"
            disabled={!selected || running}
            onClick={() => selected && void analyzeScenes(selected.id)}
          >
            {running ? 'Detecting…' : boundaries.length ? 'Re-detect' : 'Detect'}
          </Button>
          <HelpPopover guide={featureHelp.scenes.guide} />
        </>
      }
    >
      <div className="scenes">
        {videoAssets.length > 1 && (
          <Select value={selected?.id ?? ''} onChange={(e) => setAssetId(e.target.value)}>
            {videoAssets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.srcPath.split('/').pop()}
              </option>
            ))}
          </Select>
        )}
        {boundaries.length === 0 && (
          <div className="library__empty">No scenes detected yet</div>
        )}
        {boundaries.map((m, i) => (
          <div key={m.id} className="scenes__item" onClick={() => jumpTo(m)}>
            <img className="scenes__thumb" src={markerThumbnailUrl(m.id)} alt="" />
            <div className="scenes__meta">
              {editing === m.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void renameMarker(m.id, draft);
                    setEditing(null);
                  }}
                >
                  <Input
                    autoFocus
                    value={draft}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => {
                      void renameMarker(m.id, draft);
                      setEditing(null);
                    }}
                  />
                </form>
              ) : (
                <div
                  className="scenes__name"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditing(m.id);
                    setDraft(m.label ?? `Scene ${i + 2}`);
                  }}
                >
                  {m.label ?? `Scene ${i + 2}`}
                </div>
              )}
              <div className="library__sub">{fmtMs(m.startMs)}</div>
            </div>
            <IconButton
              label="Merge with previous scene (delete boundary)"
              onClick={(e) => {
                e.stopPropagation();
                void deleteMarker(m.id);
              }}
            >
              ✕
            </IconButton>
          </div>
        ))}
        {selected && (
          <Button variant="ghost" onClick={() => void splitSceneAtPlayhead(selected.id)}>
            ✂ Split scene at playhead
          </Button>
        )}
      </div>
    </Panel>
  );
}
