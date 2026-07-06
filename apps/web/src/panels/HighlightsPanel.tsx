import { useMemo, useState } from 'react';
import type { Marker } from '@lfve/core';
import { featureHelp } from '../help-content.js';
import { Button, HelpPopover, Panel, Select } from '@lfve/ui';
import { useEditor, usePanelCollapse } from '../store.js';

function fmtMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function HighlightsPanel() {
  const collapse = usePanelCollapse('highlights');
  const assets = useEditor((s) => s.assets);
  const markers = useEditor((s) => s.markers);
  const timeline = useEditor((s) => s.timeline);
  const setPlayhead = useEditor((s) => s.setPlayhead);
  const analyzeHighlights = useEditor((s) => s.analyzeHighlights);
  const keepOnlyHighlights = useEditor((s) => s.keepOnlyHighlights);
  const toast = useEditor((s) => s.toast);
  const jobs = useEditor((s) => s.jobs);

  const [assetId, setAssetId] = useState('');
  const selected = assets.find((a) => a.id === assetId) ?? assets[0];
  const highlights = useMemo(
    () =>
      markers
        .filter((m) => m.kind === 'highlight' && m.assetId === selected?.id)
        .sort((a, b) => a.startMs - b.startMs),
    [markers, selected],
  );
  const running = Object.values(jobs).some(
    (j) => j.type === 'highlights' && (j.status === 'running' || j.status === 'queued'),
  );

  function jumpTo(m: Marker) {
    const clip = timeline.clips.find(
      (c) =>
        c.assetId === m.assetId && m.startMs >= c.inMs && m.startMs < c.inMs + c.durationMs,
    );
    if (!clip) {
      toast('info', 'This highlight is not on the timeline');
      return;
    }
    setPlayhead(clip.startMs + (m.startMs - clip.inMs));
  }

  if (assets.length === 0) return null;

  return (
    <Panel
      {...collapse}
      title="Highlights"
      actions={
        <>
          <Button
            variant="ghost"
            disabled={!selected || running}
            onClick={() => selected && void analyzeHighlights(selected.id)}
          >
            {running ? 'Scoring…' : highlights.length ? 'Re-score' : 'Detect'}
          </Button>
          <HelpPopover guide={featureHelp.highlights.guide} />
        </>
      }
    >
      <div className="scenes">
        {assets.length > 1 && (
          <Select value={selected?.id ?? ''} onChange={(e) => setAssetId(e.target.value)}>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.srcPath.split('/').pop()}
              </option>
            ))}
          </Select>
        )}
        {highlights.length === 0 && (
          <div className="library__empty">
            No highlights yet — detection uses loudness, cuts and speech
          </div>
        )}
        {highlights.map((m) => {
          const data = JSON.parse(m.dataJson) as { score?: number; reasons?: string[] };
          return (
            <div key={m.id} className="scenes__item" onClick={() => jumpTo(m)}>
              <div className="highlight__score">
                {Math.round((data.score ?? 0) * 100)}
              </div>
              <div className="scenes__meta">
                <div className="scenes__name">
                  {fmtMs(m.startMs)}–{fmtMs(m.endMs)}
                </div>
                <div className="library__sub">
                  {(data.reasons ?? []).join(' · ') || 'scored region'}
                </div>
              </div>
            </div>
          );
        })}
        {highlights.length > 0 && selected && (
          <Button variant="ghost" onClick={() => keepOnlyHighlights(selected.id)}>
            ✂ Keep only highlights (then export)
          </Button>
        )}
      </div>
    </Panel>
  );
}
