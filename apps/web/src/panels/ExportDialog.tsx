import { useState } from 'react';
import { Button, Dialog, Field, ProgressBar, Select } from '@lfve/ui';
import { useEditor } from '../store.js';

const PRESETS = {
  '1080p': { width: 1920, height: 1080 },
  '720p': { width: 1280, height: 720 },
} as const;

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [preset, setPreset] = useState<keyof typeof PRESETS>('1080p');
  const exportVideo = useEditor((s) => s.exportVideo);
  const cancelJob = useEditor((s) => s.cancelJob);
  const lastExport = useEditor((s) => s.lastExport);
  const jobs = useEditor((s) => s.jobs);

  const job = lastExport ? jobs[lastExport.jobId] : undefined;
  const running = job && (job.status === 'queued' || job.status === 'running');

  return (
    <Dialog
      open={open}
      title="Export video"
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Close</Button>
          {running ? (
            <Button variant="danger" onClick={() => lastExport && void cancelJob(lastExport.jobId)}>
              Cancel export
            </Button>
          ) : (
            <Button
              variant="primary"
              onClick={() => void exportVideo({ ...PRESETS[preset], fps: 30 })}
            >
              Start export
            </Button>
          )}
        </>
      }
    >
      <Field label="Resolution">
        <Select
          value={preset}
          disabled={!!running}
          onChange={(e) => setPreset(e.target.value as keyof typeof PRESETS)}
        >
          {Object.keys(PRESETS).map((p) => (
            <option key={p} value={p}>
              {p} (H.264/AAC MP4)
            </option>
          ))}
        </Select>
      </Field>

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
