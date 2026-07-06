import { useEffect, useMemo, useState } from 'react';
import { Button, HelpPopover, Input, Panel, Select, Tooltip } from '@lfve/ui';
import { transcriptExportUrl, type TranscriptSegmentDto } from '../api.js';
import { controlTips, featureHelp } from '../help-content.js';
import { useEditor, usePanelCollapse } from '../store.js';

function fmtMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function TranscriptPanel() {
  const collapse = usePanelCollapse('transcript');
  const project = useEditor((s) => s.project);
  const assets = useEditor((s) => s.assets);
  const timeline = useEditor((s) => s.timeline);
  const transcripts = useEditor((s) => s.transcripts);
  const loadTranscript = useEditor((s) => s.loadTranscript);
  const editTranscriptSegment = useEditor((s) => s.editTranscriptSegment);
  const replaceInTranscript = useEditor((s) => s.replaceInTranscript);
  const autoPopCaptions = useEditor((s) => s.autoPopCaptions);
  const setPlayhead = useEditor((s) => s.setPlayhead);
  const toast = useEditor((s) => s.toast);

  const [assetId, setAssetId] = useState('');
  const [find, setFind] = useState('');
  const [replace, setReplace] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState('');

  const selected = assets.find((a) => a.id === assetId) ?? assets[0];

  useEffect(() => {
    if (selected) void loadTranscript(selected.id);
  }, [selected, loadTranscript]);

  const transcript = selected ? transcripts[selected.id] : undefined;
  const segments = useMemo(
    () => (transcript ? (JSON.parse(transcript.segmentsJson) as TranscriptSegmentDto[]) : []),
    [transcript],
  );
  const words = useMemo(
    () => (transcript ? (JSON.parse(transcript.wordsJson) as TranscriptSegmentDto[]) : []),
    [transcript],
  );

  /** Transcript times are asset-relative; seek where the asset plays on the timeline. */
  function seekTo(assetMs: number) {
    if (!selected) return;
    const clip = timeline.clips.find(
      (c) =>
        c.assetId === selected.id && assetMs >= c.inMs && assetMs < c.inMs + c.durationMs,
    );
    if (clip) setPlayhead(clip.startMs + (assetMs - clip.inMs));
    else toast('info', 'That part of the asset is not on the timeline');
  }

  if (assets.length === 0) return null;

  return (
    <Panel
      {...collapse}
      title="Transcript"
      actions={
        <>
          {transcript &&
            (['srt', 'vtt', 'txt'] as const).map((f) => (
              <a
                key={f}
                className="transcript__export"
                href={project ? transcriptExportUrl(project.id, selected!.id, f) : '#'}
                download
              >
                {f}
              </a>
            ))}
          <HelpPopover guide={featureHelp.transcript.guide} />
        </>
      }
    >
      <div className="transcript">
        {assets.length > 1 && (
          <Select value={selected?.id ?? ''} onChange={(e) => setAssetId(e.target.value)}>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.srcPath.split('/').pop()}
              </option>
            ))}
          </Select>
        )}
        {!transcript && (
          <div className="library__empty">
            No transcript — run CC (transcribe) on this asset first
          </div>
        )}
        {transcript && words.length > 0 && (
          <Tooltip content={controlTips.popCaptions}>
            <Button
              variant="ghost"
              onClick={() => selected && autoPopCaptions(selected.id)}
            >
              ✨ Pop captions
            </Button>
          </Tooltip>
        )}
        {transcript && (
          <form
            className="transcript__search"
            onSubmit={(e) => {
              e.preventDefault();
              if (selected && find) void replaceInTranscript(selected.id, find, replace);
            }}
          >
            <Input placeholder="Find…" value={find} onChange={(e) => setFind(e.target.value)} />
            <Input
              placeholder="Replace with…"
              value={replace}
              onChange={(e) => setReplace(e.target.value)}
            />
            <Button type="submit" variant="ghost" disabled={!find}>
              Replace all
            </Button>
          </form>
        )}
        {segments.map((seg, i) => {
          const segWords = words.filter(
            (w) => w.startMs >= seg.startMs && w.startMs < seg.endMs,
          );
          return (
            <div key={`${seg.startMs}-${i}`} className="transcript__segment">
              <button className="transcript__time" onClick={() => seekTo(seg.startMs)}>
                {fmtMs(seg.startMs)}
              </button>
              {editing === i ? (
                <form
                  className="transcript__editform"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (selected) void editTranscriptSegment(selected.id, i, draft);
                    setEditing(null);
                  }}
                >
                  <Input
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => {
                      if (selected) void editTranscriptSegment(selected.id, i, draft);
                      setEditing(null);
                    }}
                  />
                </form>
              ) : (
                <div
                  className="transcript__text"
                  onDoubleClick={() => {
                    setEditing(i);
                    setDraft(seg.text);
                  }}
                >
                  {segWords.length > 0
                    ? segWords.map((w, wi) => (
                        <span
                          key={wi}
                          className="transcript__word"
                          onClick={() => seekTo(w.startMs)}
                        >
                          {w.text}{' '}
                        </span>
                      ))
                    : seg.text}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
