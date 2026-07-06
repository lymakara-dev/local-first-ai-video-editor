import { useState } from 'react';
import { Button, Dialog, Field, HelpPopover, Input, ProgressBar, Segmented } from '@lfve/ui';
import { featureHelp } from '../help-content.js';
import { useEditor } from '../store.js';
import {
  exportDimensions,
  PLATFORMS,
  QUALITIES,
  type Quality,
} from '../export-presets.js';

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [platform, setPlatform] = useState('youtube');
  const [quality, setQuality] = useState<Quality>('1080p');
  const [fit, setFit] = useState<'fill' | 'fit'>('fill');
  const [outputPath, setOutputPath] = useState('');
  const exportVideo = useEditor((s) => s.exportVideo);
  const cancelJob = useEditor((s) => s.cancelJob);
  const lastExport = useEditor((s) => s.lastExport);
  const jobs = useEditor((s) => s.jobs);

  const job = lastExport ? jobs[lastExport.jobId] : undefined;
  const running = job && (job.status === 'queued' || job.status === 'running');

  const aspect = PLATFORMS.find((p) => p.value === platform)!.aspect;
  const { width, height } = exportDimensions(aspect, quality);

  async function browse() {
    const picked = await window.lfve!.saveFileDialog(outputPath || `export-${width}x${height}.mp4`);
    if (picked) setOutputPath(picked);
  }

  function start() {
    void exportVideo({
      width,
      height,
      fps: 30,
      fit,
      ...(outputPath.trim() ? { outputPath: outputPath.trim() } : {}),
    });
  }

  return (
    <Dialog
      open={open}
      title="Export video"
      titleActions={<HelpPopover guide={featureHelp.export.guide} />}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Close</Button>
          {running ? (
            <Button variant="danger" onClick={() => lastExport && void cancelJob(lastExport.jobId)}>
              Cancel export
            </Button>
          ) : (
            <Button variant="primary" onClick={start}>
              Start export
            </Button>
          )}
        </>
      }
    >
      <Field label="Platform">
        <Segmented
          options={PLATFORMS.map((p) => ({
            value: p.value,
            label: `${p.label} ${p.aspect}`,
            hint: p.hint,
          }))}
          value={platform}
          onChange={setPlatform}
          disabled={!!running}
        />
      </Field>
      <Field label="Quality">
        <Segmented
          options={QUALITIES.map((q) => ({ value: q.value, label: q.label, hint: q.hint }))}
          value={quality}
          onChange={setQuality}
          disabled={!!running}
        />
      </Field>
      <Field label="Framing">
        <Segmented
          options={[
            { value: 'fill' as const, label: 'Fill', hint: 'Center-crop, no bars' },
            { value: 'fit' as const, label: 'Fit', hint: 'Letterbox, keeps everything visible' },
          ]}
          value={fit}
          onChange={setFit}
          disabled={!!running}
        />
      </Field>
      <Field label="Save to">
        <div className="export__path">
          <Input
            value={outputPath}
            placeholder="Default exports folder…"
            disabled={!!running}
            onChange={(e) => setOutputPath(e.target.value)}
          />
          {window.lfve && (
            <Button disabled={!!running} onClick={() => void browse()}>
              Browse…
            </Button>
          )}
        </div>
      </Field>
      <div className="export__summary">
        {width}×{height} · H.264/AAC MP4 · 30 fps
      </div>

      {job && (
        <div className="export__status">
          <div className="export__row">
            <span>Status: {job.status}</span>
            <span>{Math.round(job.progress * 100)}%</span>
          </div>
          <ProgressBar value={job.progress} />
          {job.status === 'done' && lastExport && (
            <div className="export__done">
              Saved to <code>{lastExport.outputPath}</code>{' '}
              {window.lfve && (
                <Button
                  variant="ghost"
                  onClick={() => window.lfve!.showItemInFolder(lastExport.outputPath)}
                >
                  Reveal
                </Button>
              )}
            </div>
          )}
          {job.status === 'error' && <div className="export__error">{job.error}</div>}
        </div>
      )}
    </Dialog>
  );
}
