import type { CaptionStyle } from '@lfve/core';
import { DEFAULT_CAPTION_STYLE } from '@lfve/core';

export interface AssWord {
  startMs: number;
  endMs: number;
  text: string;
}

export interface AssEvent {
  startMs: number;
  endMs: number;
  text: string;
  style?: CaptionStyle;
  /** Word timings for karaoke rendering; used when style.animation === 'karaoke'. */
  words?: AssWord[];
}

export interface AssOptions {
  playResX: number;
  playResY: number;
}

/** h:mm:ss.cc (centiseconds), the ASS timestamp format. */
function ts(ms: number): string {
  const cs = Math.round(ms / 10);
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${h}:${pad(m)}:${pad(s)}.${pad(c)}`;
}

/** css #rrggbb or #rrggbbaa → ASS &HAABBGGRR (ASS alpha 00 = opaque). */
function assColor(css: string): string {
  const hex = css.replace('#', '');
  const r = hex.slice(0, 2);
  const g = hex.slice(2, 4);
  const b = hex.slice(4, 6);
  const cssAlpha = hex.length >= 8 ? parseInt(hex.slice(6, 8), 16) : 255;
  const assAlpha = (255 - cssAlpha).toString(16).padStart(2, '0');
  return `&H${assAlpha}${b}${g}${r}`.toUpperCase();
}

const ALIGNMENT: Record<CaptionStyle['position'], Record<CaptionStyle['align'], number>> = {
  bottom: { left: 1, center: 2, right: 3 },
  middle: { left: 4, center: 5, right: 6 },
  top: { left: 7, center: 8, right: 9 },
};

function escapeText(text: string): string {
  return text.replace(/\r?\n/g, '\\N').replace(/\{/g, '(').replace(/\}/g, ')');
}

function styleLine(name: string, s: CaptionStyle, opts: AssOptions): string {
  const fontSize = Math.round((s.fontSizePct / 100) * opts.playResY);
  const marginV = Math.round((s.safeAreaPct / 100) * opts.playResY);
  const marginH = Math.round(0.04 * opts.playResX);
  const borderStyle = s.background ? 3 : 1;
  const backColour = s.background ? assColor(s.background) : '&H00000000';
  return (
    `Style: ${name},${s.fontFamily},${fontSize},` +
    `${assColor(s.color)},&H00FFFF00,${assColor(s.strokeColor)},${backColour},` +
    `${s.bold ? -1 : 0},0,0,0,100,100,0,0,` +
    `${borderStyle},${s.strokeWidth},${s.shadow ? 1 : 0},` +
    `${ALIGNMENT[s.position][s.align]},${marginH},${marginH},${marginV},1`
  );
}

function eventText(e: AssEvent, style: CaptionStyle): string {
  if (style.animation === 'karaoke' && e.words && e.words.length > 0) {
    return e.words
      .map((w) => `{\\k${Math.max(1, Math.round((w.endMs - w.startMs) / 10))}}${escapeText(w.text)}`)
      .join(' ');
  }
  const base = escapeText(e.text);
  if (style.animation === 'pop') {
    // Spring scale-in: overshoot to 110% then settle to 100%, approximating
    // the preview's cubic-bezier(0.34, 1.56, 0.64, 1).
    return (
      `{\\fad(120,80)\\fscx55\\fscy55` +
      `\\t(0,110,\\fscx110\\fscy110)\\t(110,190,\\fscx100\\fscy100)}${base}`
    );
  }
  if (style.animation === 'fade' || style.animation === 'scale') {
    return `{\\fad(150,100)}${base}`;
  }
  return base;
}

/** Build a complete .ass subtitle document with one Style per distinct caption style. */
export function buildAss(events: AssEvent[], opts: AssOptions): string {
  const styleNames = new Map<string, string>();
  const styles: string[] = [];
  const resolve = (s: CaptionStyle): string => {
    const key = JSON.stringify(s);
    let name = styleNames.get(key);
    if (!name) {
      name = `S${styleNames.size}`;
      styleNames.set(key, name);
      styles.push(styleLine(name, s, opts));
    }
    return name;
  };

  const dialogues = [...events]
    .sort((a, b) => a.startMs - b.startMs)
    .map((e) => {
      const style = e.style ?? DEFAULT_CAPTION_STYLE;
      const name = resolve(style);
      return `Dialogue: 0,${ts(e.startMs)},${ts(e.endMs)},${name},,0,0,0,,${eventText(e, style)}`;
    });

  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${opts.playResX}`,
    `PlayResY: ${opts.playResY}`,
    'WrapStyle: 0',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...styles,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...dialogues,
    '',
  ].join('\n');
}
