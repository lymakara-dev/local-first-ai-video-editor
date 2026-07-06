import { useMemo, useState } from 'react';
import { featureHelp } from '../help-content.js';
import { Button, HelpPopover, IconButton, Input, Panel } from '@lfve/ui';
import { chaptersExportUrl } from '../api.js';
import { useEditor, usePanelCollapse } from '../store.js';

function fmtMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function ChaptersPanel() {
  const collapse = usePanelCollapse('chapters');
  const project = useEditor((s) => s.project);
  const markers = useEditor((s) => s.markers);
  const setPlayhead = useEditor((s) => s.setPlayhead);
  const analyzeChapters = useEditor((s) => s.analyzeChapters);
  const addChapterAtPlayhead = useEditor((s) => s.addChapterAtPlayhead);
  const renameMarker = useEditor((s) => s.renameMarker);
  const deleteMarker = useEditor((s) => s.deleteMarker);
  const jobs = useEditor((s) => s.jobs);

  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const chapters = useMemo(
    () =>
      markers.filter((m) => m.kind === 'chapter').sort((a, b) => a.startMs - b.startMs),
    [markers],
  );
  const running = Object.values(jobs).some(
    (j) => j.type === 'chapters' && (j.status === 'running' || j.status === 'queued'),
  );

  return (
    <Panel
      {...collapse}
      title="Chapters"
      actions={
        <>
          {chapters.length > 0 && project && (
            <>
              <a className="transcript__export" href={chaptersExportUrl(project.id, 'txt')} download>
                txt
              </a>
              <a className="transcript__export" href={chaptersExportUrl(project.id, 'json')} download>
                json
              </a>
            </>
          )}
          <Button variant="ghost" disabled={running} onClick={() => void analyzeChapters()}>
            {running ? 'Generating…' : chapters.length ? 'Regenerate' : 'Generate'}
          </Button>
          <HelpPopover guide={featureHelp.chapters.guide} />
        </>
      }
    >
      <div className="scenes">
        {chapters.length === 0 && (
          <div className="library__empty">
            No chapters yet — generation uses scenes and transcript pauses
          </div>
        )}
        {chapters.map((m) => (
          <div key={m.id} className="scenes__item" onClick={() => setPlayhead(m.startMs)}>
            <span className="transcript__time">{fmtMs(m.startMs)}</span>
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
                    setDraft(m.label ?? '');
                  }}
                >
                  {m.label ?? 'Chapter'}
                </div>
              )}
            </div>
            <IconButton
              label="Delete chapter"
              onClick={(e) => {
                e.stopPropagation();
                void deleteMarker(m.id);
              }}
            >
              ✕
            </IconButton>
          </div>
        ))}
        <Button variant="ghost" onClick={() => void addChapterAtPlayhead()}>
          + Add chapter at playhead
        </Button>
      </div>
    </Panel>
  );
}
