import { useState } from 'react';
import type { Asset } from '@lfve/core';
import { Button, Dialog, Field, HelpPopover, Input, ProgressBar, Slider } from '@lfve/ui';
import { featureHelp } from '../help-content.js';
import { useEditor } from '../store.js';

export function SilenceDialog({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const [thresholdDb, setThresholdDb] = useState(-35);
  const [minDurationMs, setMinDurationMs] = useState(400);
  const [paddingMs, setPaddingMs] = useState(100);
  const [jobId, setJobId] = useState<string | null>(null);

  const analyzeSilence = useEditor((s) => s.analyzeSilence);
  const proposeSilenceRemoval = useEditor((s) => s.proposeSilenceRemoval);
  const jobs = useEditor((s) => s.jobs);
  const markers = useEditor((s) => s.markers);

  const job = jobId ? jobs[jobId] : undefined;
  const running = job && (job.status === 'queued' || job.status === 'running');
  const silences = markers.filter((m) => m.kind === 'silence' && m.assetId === asset.id);
  const finished = job?.status === 'done';

  async function onRun() {
    const id = await analyzeSilence(asset.id, { thresholdDb, minDurationMs });
    if (id) setJobId(id);
  }

  return (
    <Dialog
      open
      title={`Detect silence — ${asset.srcPath.split('/').pop()}`}
      titleActions={<HelpPopover guide={featureHelp.silence.guide} />}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Close</Button>
          {silences.length > 0 && (
            <Button
              onClick={() => {
                proposeSilenceRemoval(asset.id, paddingMs);
                onClose();
              }}
            >
              Remove silences…
            </Button>
          )}
          <Button variant="primary" disabled={!!running} onClick={() => void onRun()}>
            {running ? 'Analyzing…' : silences.length > 0 ? 'Re-analyze' : 'Detect'}
          </Button>
        </>
      }
    >
      <Field label={`Threshold: ${thresholdDb} dB`}>
        <Slider
          min={-60}
          max={-10}
          step={1}
          value={thresholdDb}
          disabled={!!running}
          onChange={(e) => setThresholdDb(Number(e.target.value))}
        />
      </Field>
      <Field label="Minimum silence duration (ms)">
        <Input
          type="number"
          min={100}
          step={100}
          value={minDurationMs}
          disabled={!!running}
          onChange={(e) => setMinDurationMs(Math.max(100, Number(e.target.value) || 100))}
        />
      </Field>
      <Field label="Keep padding at each edge (ms)">
        <Input
          type="number"
          min={0}
          step={50}
          value={paddingMs}
          onChange={(e) => setPaddingMs(Math.max(0, Number(e.target.value) || 0))}
        />
      </Field>

      {running && (
        <div className="export__status">
          <div className="export__row">
            <span>Analyzing…</span>
            <span>{Math.round((job?.progress ?? 0) * 100)}%</span>
          </div>
          <ProgressBar value={job?.progress ?? 0} />
        </div>
      )}
      {job?.status === 'error' && <div className="export__error">{job.error}</div>}
      {finished && silences.length === 0 && (
        <div className="library__empty">No silences found — try a higher threshold</div>
      )}
      {silences.length > 0 && !running && (
        <div className="export__row">
          <span>
            {silences.length} silent region{silences.length === 1 ? '' : 's'} ·{' '}
            {(silences.reduce((s, m) => s + (m.endMs - m.startMs), 0) / 1000).toFixed(1)}s total
          </span>
        </div>
      )}
    </Dialog>
  );
}
