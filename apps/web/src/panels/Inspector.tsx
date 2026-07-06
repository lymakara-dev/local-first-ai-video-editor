import { useEffect, useState } from 'react';
import { Field, HelpPopover, Input, Panel } from '@lfve/ui';
import type { LogoRegion } from '@lfve/core';
import { parseLogoRegion } from '@lfve/core';
import { featureHelp } from '../help-content.js';
import { useEditor, usePanelCollapse } from '../store.js';
import { CaptionEditor } from './CaptionEditor.js';

export function Inspector() {
  const collapse = usePanelCollapse('inspector');
  const timeline = useEditor((s) => s.timeline);
  const selection = useEditor((s) => s.selection);
  const applyCommand = useEditor((s) => s.applyCommand);

  const clip = timeline.clips.find((c) => c.id === selection[0]);
  const [text, setText] = useState(clip?.text ?? '');

  useEffect(() => {
    setText(clip?.text ?? '');
  }, [clip?.id, clip?.text]);

  if (!clip) {
    return (
      <Panel title="Inspector" actions={<HelpPopover guide={featureHelp.captions.guide} />} {...collapse}>
        <div className="inspector__empty">Select a clip to edit its properties</div>
      </Panel>
    );
  }

  function patchClip(patch: Partial<typeof clip>) {
    const id = clip!.id;
    applyCommand('Edit clip', (t) => ({
      ...t,
      clips: t.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  }

  function numField(
    label: string,
    value: number,
    onCommit: (v: number) => void,
    min = 0,
  ) {
    return (
      <Field label={label}>
        <Input
          type="number"
          min={min}
          defaultValue={value}
          key={`${clip!.id}-${label}-${value}`}
          onBlur={(e) => {
            const v = Math.max(min, Math.round(Number(e.target.value)));
            if (Number.isFinite(v) && v !== value) onCommit(v);
          }}
        />
      </Field>
    );
  }

  return (
    <Panel title="Inspector" actions={<HelpPopover guide={featureHelp.captions.guide} />} {...collapse}>
      <div className="inspector">
        {numField('Start (ms)', clip.startMs, (v) => patchClip({ startMs: v }))}
        {numField('Duration (ms)', clip.durationMs, (v) => patchClip({ durationMs: Math.max(50, v) }), 50)}
        {clip.assetId && numField('Source offset (ms)', clip.inMs, (v) => patchClip({ inMs: v }))}
        {clip.assetId && <LogoSection assetId={clip.assetId} />}
        {clip.assetId === null && (
          <>
            <Field label="Subtitle text">
              <textarea
                className="ui-input inspector__textarea"
                value={text}
                rows={4}
                onChange={(e) => setText(e.target.value)}
                onBlur={() => {
                  if (text !== clip.text) patchClip({ text });
                }}
              />
            </Field>
            <CaptionEditor clip={clip} />
          </>
        )}
      </div>
    </Panel>
  );
}

/** Lists the selected clip's asset logo regions with method + delete controls. */
function LogoSection({ assetId }: { assetId: string }) {
  const markers = useEditor((s) => s.markers);
  const setLogoRegionMethod = useEditor((s) => s.setLogoRegionMethod);
  const deleteMarker = useEditor((s) => s.deleteMarker);
  const regions = markers.filter((m) => m.kind === 'logo' && m.assetId === assetId);
  if (regions.length === 0) return null;
  return (
    <Field label="Logo removal">
      <div className="logo-list">
        {regions.map((m, i) => {
          const region = parseLogoRegion(m.dataJson);
          if (!region) return null;
          return (
            <div key={m.id} className="logo-list__row">
              <span className="logo-list__name">Region {i + 1}</span>
              <select
                className="ui-input"
                value={region.method}
                onChange={(e) =>
                  void setLogoRegionMethod(m.id, e.target.value as LogoRegion['method'])
                }
              >
                <option value="delogo">Delogo</option>
                <option value="blur">Blur</option>
              </select>
              <button
                className="logo-list__delete"
                title="Remove region"
                onClick={() => void deleteMarker(m.id)}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </Field>
  );
}
