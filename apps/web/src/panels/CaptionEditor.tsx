import type { CaptionStyle, Clip } from '@lfve/core';
import { CAPTION_PRESETS, parseCaptionStyle } from '@lfve/core';
import { Field, Input, Select } from '@lfve/ui';
import { useEditor } from '../store.js';

/** Style controls for a subtitle clip; writes clip.styleJson as one undo step per change. */
export function CaptionEditor({ clip }: { clip: Clip }) {
  const applyCommand = useEditor((s) => s.applyCommand);
  const style = parseCaptionStyle(clip.styleJson);

  function patch(patch: Partial<CaptionStyle>) {
    const styleJson = JSON.stringify({ ...style, ...patch });
    applyCommand('Edit caption style', (t) => ({
      ...t,
      clips: t.clips.map((c) => (c.id === clip.id ? { ...c, styleJson } : c)),
    }));
  }

  const presetName =
    Object.entries(CAPTION_PRESETS).find(
      ([, p]) => JSON.stringify(p) === JSON.stringify(style),
    )?.[0] ?? 'custom';

  return (
    <>
      <Field label="Caption preset">
        <Select
          value={presetName}
          onChange={(e) => {
            const preset = CAPTION_PRESETS[e.target.value];
            if (preset) patch(preset);
          }}
        >
          {presetName === 'custom' && <option value="custom">custom</option>}
          {Object.keys(CAPTION_PRESETS).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Animation">
        <Select
          value={style.animation}
          onChange={(e) => patch({ animation: e.target.value as CaptionStyle['animation'] })}
        >
          {(['none', 'fade', 'pop', 'scale', 'karaoke', 'word', 'line'] as const).map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Position">
        <Select
          value={style.position}
          onChange={(e) => patch({ position: e.target.value as CaptionStyle['position'] })}
        >
          {(['top', 'middle', 'bottom'] as const).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Align">
        <Select
          value={style.align}
          onChange={(e) => patch({ align: e.target.value as CaptionStyle['align'] })}
        >
          {(['left', 'center', 'right'] as const).map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={`Size: ${style.fontSizePct}% of height`}>
        <Input
          type="range"
          min={1}
          max={15}
          step={0.5}
          value={style.fontSizePct}
          onChange={(e) => patch({ fontSizePct: Number(e.target.value) })}
        />
      </Field>
      <Field label="Text color">
        <Input
          type="color"
          value={style.color}
          onChange={(e) => patch({ color: e.target.value })}
        />
      </Field>
      <Field label="Stroke color / width">
        <div className="caption__row">
          <Input
            type="color"
            value={style.strokeColor}
            onChange={(e) => patch({ strokeColor: e.target.value })}
          />
          <Input
            type="number"
            min={0}
            max={10}
            value={style.strokeWidth}
            onChange={(e) => patch({ strokeWidth: Math.max(0, Number(e.target.value) || 0) })}
          />
        </div>
      </Field>
      <Field label="Background (empty = none)">
        <Input
          placeholder="#000000a0"
          defaultValue={style.background ?? ''}
          key={`${clip.id}-bg-${style.background}`}
          onBlur={(e) => {
            const v = e.target.value.trim();
            patch({ background: v.length ? v : null });
          }}
        />
      </Field>
      <label className="caption__check">
        <input
          type="checkbox"
          checked={style.bold}
          onChange={(e) => patch({ bold: e.target.checked })}
        />
        Bold
      </label>
      <label className="caption__check">
        <input
          type="checkbox"
          checked={style.shadow}
          onChange={(e) => patch({ shadow: e.target.checked })}
        />
        Shadow
      </label>
    </>
  );
}
