import { useMemo, useState } from 'react';
import { featureHelp } from '../help-content.js';
import { Button, HelpPopover, IconButton, Input, Panel } from '@lfve/ui';
import type { MetadataField, ProjectMetadata } from '../api.js';
import { useEditor, usePanelCollapse } from '../store.js';

const FIELDS: { key: MetadataField; label: string; multiline?: boolean }[] = [
  { key: 'title', label: 'Title' },
  { key: 'summary', label: 'Summary', multiline: true },
  { key: 'hook', label: 'Hook', multiline: true },
  { key: 'cta', label: 'Call to action', multiline: true },
];

export function MetadataPanel() {
  const collapse = usePanelCollapse('metadata');
  const project = useEditor((s) => s.project);
  const jobs = useEditor((s) => s.jobs);
  const analyzeMetadata = useEditor((s) => s.analyzeMetadata);
  const saveMetadata = useEditor((s) => s.saveMetadata);

  const [editing, setEditing] = useState<MetadataField | null>(null);
  const [draft, setDraft] = useState('');

  const metadata = useMemo<ProjectMetadata | null>(() => {
    if (!project) return null;
    try {
      const settings = JSON.parse(project.settingsJson) as { metadata?: ProjectMetadata };
      return settings.metadata ?? null;
    } catch {
      return null;
    }
  }, [project]);

  const running = Object.values(jobs).some(
    (j) => j.type === 'metadata' && (j.status === 'running' || j.status === 'queued'),
  );

  function startEdit(field: MetadataField) {
    setEditing(field);
    setDraft(metadata?.[field] ?? '');
  }

  function commit(field: MetadataField) {
    if ((metadata?.[field] ?? '') !== draft) void saveMetadata({ [field]: draft });
    setEditing(null);
  }

  return (
    <Panel
      {...collapse}
      title="Metadata"
      actions={
        <>
          <Button variant="ghost" disabled={running} onClick={() => void analyzeMetadata()}>
            {running ? 'Generating…' : metadata ? 'Regenerate all' : 'Generate'}
          </Button>
          <HelpPopover guide={featureHelp.metadata.guide} />
        </>
      }
    >
      {!metadata ? (
        <div className="library__empty">
          No metadata yet — transcribe an asset, then generate
        </div>
      ) : (
        <div className="metadata">
          {FIELDS.map(({ key, label, multiline }) => (
            <div key={key} className="metadata__field">
              <div className="metadata__head">
                <span className="metadata__label">{label}</span>
                <IconButton
                  label={`Regenerate ${label.toLowerCase()}`}
                  disabled={running}
                  onClick={() => void analyzeMetadata([key])}
                >
                  ↻
                </IconButton>
              </div>
              {editing === key ? (
                multiline ? (
                  <textarea
                    className="inspector__textarea"
                    autoFocus
                    rows={3}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => commit(key)}
                  />
                ) : (
                  <Input
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => commit(key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commit(key);
                    }}
                  />
                )
              ) : (
                <div className="metadata__value" onClick={() => startEdit(key)}>
                  {metadata[key] || <span className="metadata__placeholder">Click to edit</span>}
                </div>
              )}
            </div>
          ))}
          {(metadata.keywords?.length ?? 0) > 0 && (
            <div className="metadata__field">
              <span className="metadata__label">Keywords</span>
              <div className="metadata__chips">
                {metadata.keywords!.map((k) => (
                  <span key={k} className="metadata__chip">
                    {k}
                  </span>
                ))}
              </div>
            </div>
          )}
          {metadata.source && (
            <div className="metadata__source">
              {metadata.source === 'llm' ? 'Local LLM' : 'Heuristic (no local LLM cached)'}
              {metadata.generatedAt
                ? ` · ${new Date(metadata.generatedAt).toLocaleString()}`
                : ''}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
