# Auto Smooth Pop Subtitle — Design

**Date:** 2026-07-04
**Status:** Approved

## Purpose

One button turns an asset's transcript into short, punchy caption clips
(2–4 words each) pre-styled with a smooth spring "pop" animation, and the pop
renders in the exported MP4 — not only in the live preview. Non-destructive:
it rebuilds the subtitle track in a single undoable edit.

## Decisions

- **Chunking:** small word groups (2–4 words, configurable), each popping in as
  a whole — the classic short-form "phrase pop" look.
- **Real pop in export:** the existing `pop` animation currently degrades to a
  plain fade in ASS export; this feature makes it a real spring scale-in. That
  upgrade applies to every `pop` caption, which is intended.
- **Trigger:** an explicit "Pop captions" button that rebuilds the subtitle
  track (replaces existing subtitle clips), undoable via Ctrl+Z.
- **Style:** reuse the existing `bold-pop` preset as the baked-in style; no new
  animation enum value.

## 1. Chunking + clip building (`packages/core`)

New pure module `packages/core/src/pop-captions.ts` (no runtime deps, so the web
store can import it directly, the way it already uses `ranges.ts`):

```ts
export interface PopWord {
  startMs: number;
  endMs: number;
  text: string;
}

export interface PopGroup {
  startMs: number;
  endMs: number;
  text: string;
}

export interface PopGroupOptions {
  /** Max words per caption group. */
  maxWords?: number;   // default 3
  /** Start a new group when the gap to the previous word exceeds this. */
  maxGapMs?: number;   // default 700
}

/** Group consecutive words into short caption groups, breaking on a long
 *  pause, sentence-ending punctuation (.?!), or maxWords. */
export function wordsToPopGroups(words: PopWord[], opts?: PopGroupOptions): PopGroup[];

/** Build non-overlapping subtitle clips from pop groups, each with the given
 *  styleJson baked in. Mirrors the min-duration / clamp-to-next-start logic
 *  used by segmentsToSubtitleClips in @lfve/ai. */
export function buildPopCaptionClips(
  groups: PopGroup[],
  trackId: string,
  styleJson: string,
): Clip[];
```

Also export a `POP_CAPTION_STYLE: CaptionStyle` equal to
`CAPTION_PRESETS['bold-pop']` (larger font, thick stroke, `animation: 'pop'`),
so the store has a single source for the default pop look.

Rules:
- Skip empty/whitespace words.
- Break to a new group when: the gap from the previous word's end to this
  word's start exceeds `maxGapMs`, OR the current group already holds `maxWords`
  words, OR the previous word ended with `.?!` (punctuation ends a group).
- `buildPopCaptionClips`: `startMs = round(group.startMs)`,
  `endMs = max(round(group.endMs), startMs + MIN_SUBTITLE_MS)` clamped to the
  next group's start; drop groups under 50 ms; `assetId: null`, `text` set,
  `styleJson` set.

## 2. Store action + button (`apps/web`)

- Store action `autoPopCaptions(assetId: string): void`:
  - Read `transcripts[assetId]` from the store; parse `wordsJson`.
  - If there are no word timings, `toast('error', 'No word timings — run transcription first')` and return.
  - `wordsToPopGroups(words)` → `buildPopCaptionClips(groups, subtitleTrackId, JSON.stringify(POP_CAPTION_STYLE))`.
  - Find the subtitle track; if none, toast an error.
  - `applyCommand('Pop captions', (t) => ...)` replacing that track's clips with
    the new ones (keeps clips on other tracks). One undo step.
  - `toast('success', 'Replaced N captions with pop style — Ctrl+Z to revert')`.
- UI: a "✨ Pop captions" button in `TranscriptPanel`, enabled only when the
  selected/loaded asset has a transcript with words. Follows the existing panel
  button patterns.

## 3. Real pop in export (`packages/video/src/ass.ts`)

In `eventText`, replace the `pop` handling. Currently all of fade/pop/scale emit
`{\\fad(150,100)}`. Give `pop` its own branch emitting a two-stage spring scale
that overshoots then settles, approximating the preview's
`cubic-bezier(0.34, 1.56, 0.64, 1)`:

```
{\fad(120,80)\fscx55\fscy55\t(0,110,\fscx110\fscy110)\t(110,190,\fscx100\fscy100)}
```

`fade`/`scale` keep the existing `\fad` behavior. `karaoke`/`word`/`line`/`none`
unchanged. The transform tags prefix the (escaped) event text.

## Error handling

- No transcript or empty `wordsJson` → error toast, no timeline change.
- No subtitle track → error toast.
- Groups shorter than 50 ms are dropped (same as `segmentsToSubtitleClips`).
- Coordinates/counters are integers; text is ASS-escaped as today.

## Testing

- `packages/core`: `wordsToPopGroups` (maxWords split, gap split, punctuation
  split, empty-word skip) and `buildPopCaptionClips` (non-overlap clamp, min
  duration, styleJson baked in).
- `packages/video`: `ass.ts` — a `pop` event now emits `\\t(` scale-transform
  tags (not just `\\fad`); `fade`/`scale`/`karaoke` outputs unchanged.
- End-to-end (verify skill): seed a transcript with word timings, click
  "Pop captions", confirm the subtitle track becomes many short pop clips,
  export, and confirm the generated ASS contains the scale-transform tags.

## Out of scope

- Per-word highlight/reveal inside a group (the existing `word`/`karaoke`
  animations already cover that).
- Auto-running pop captioning as part of the transcribe job (this is a separate
  explicit button).
- A configurable words-per-group UI control — ships with the default (3);
  the parameter exists in core for a later cycle.
