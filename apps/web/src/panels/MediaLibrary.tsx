import { useState } from 'react';
import type { Asset } from '@lfve/core';
import { Button, HelpPopover, Input, Panel, Tooltip } from '@lfve/ui';
import { thumbnailUrl } from '../api.js';
import { controlTips, featureHelp } from '../help-content.js';
import { useEditor, usePanelCollapse } from '../store.js';
import { SilenceDialog } from './SilenceDialog.js';

function fmtDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function MediaLibrary() {
  const collapse = usePanelCollapse('media');
  const assets = useEditor((s) => s.assets);
  const importFiles = useEditor((s) => s.importFiles);
  const transcribe = useEditor((s) => s.transcribe);
  const jobs = useEditor((s) => s.jobs);
  const [manualPath, setManualPath] = useState('');
  const [silenceAsset, setSilenceAsset] = useState<Asset | null>(null);

  async function onImport() {
    if (window.lfve) {
      const paths = await window.lfve.openFileDialog();
      if (paths.length) await importFiles(paths);
    }
  }

  const activeTranscribe = Object.values(jobs).find(
    (j) => j.type === 'transcribe' && (j.status === 'running' || j.status === 'queued'),
  );

  return (
    <Panel
      {...collapse}
      title="Media"
      actions={
        <>
          {window.lfve && (
            <Button variant="ghost" onClick={() => void onImport()}>
              + Import
            </Button>
          )}
          <HelpPopover guide={featureHelp.media.guide} />
        </>
      }
    >
      {!window.lfve && (
        <form
          className="library__manual"
          onSubmit={(e) => {
            e.preventDefault();
            if (manualPath.trim()) {
              void importFiles([manualPath.trim()]);
              setManualPath('');
            }
          }}
        >
          <Input
            placeholder="Absolute path to a media file…"
            value={manualPath}
            onChange={(e) => setManualPath(e.target.value)}
          />
        </form>
      )}
      <div className="library">
        {assets.length === 0 && (
          <div className="library__empty">Import video or audio to get started</div>
        )}
        {assets.map((a) => (
          <div
            key={a.id}
            className="library__item"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('lfve/asset', a.id);
              e.dataTransfer.effectAllowed = 'copy';
            }}
          >
            {a.kind === 'video' ? (
              <img className="library__thumb" src={thumbnailUrl(a.id)} alt="" />
            ) : (
              <div className="library__thumb library__thumb--audio">♪</div>
            )}
            <div className="library__meta">
              <div className="library__name" title={a.srcPath}>
                {a.srcPath.split('/').pop()}
              </div>
              <div className="library__sub">
                {fmtDuration(a.durationMs)}
                {a.width ? ` · ${a.width}×${a.height}` : ''}
              </div>
            </div>
            <Tooltip content={controlTips.cc}>
              <Button
                variant="ghost"
                disabled={!!activeTranscribe}
                onClick={() => void transcribe(a.id)}
              >
                CC
              </Button>
            </Tooltip>
            <Tooltip content={controlTips.detectSilence}>
              <Button variant="ghost" onClick={() => setSilenceAsset(a)}>
                🔇
              </Button>
            </Tooltip>
          </div>
        ))}
        {activeTranscribe && (
          <div className="library__job">
            Transcribing… {Math.round(activeTranscribe.progress * 100)}%
          </div>
        )}
      </div>
      {silenceAsset && (
        <SilenceDialog asset={silenceAsset} onClose={() => setSilenceAsset(null)} />
      )}
    </Panel>
  );
}
