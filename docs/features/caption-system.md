# Caption System

Per-clip caption styling with animated preview and styled export: subtitle clips carry a `CaptionStyle` (JSON in `clips.style_json`, migration 004) that drives both the preview overlay and an ASS subtitle build burned into exports.

## CaptionStyle

`CaptionStyleSchema` (`@lfve/core`): fontFamily, fontSizePct (% of video height), color, strokeColor/strokeWidth, shadow, background (nullable, hex with alpha), align (left/center/right), position (top/middle/bottom), safeAreaPct, bold, animation (`none | fade | pop | scale | karaoke | word | line`). Presets in `CAPTION_PRESETS`: default, bold-pop, karaoke, minimal, banner. `parseCaptionStyle` falls back to the default on missing/invalid JSON.

## Preview

`CaptionOverlay` in the preview player renders the active subtitle clip with inline styles (cqh units keep font size proportional to the stage). fade/pop/scale run CSS keyframes keyed by clip id; karaoke highlights words with `startMs ≤ playhead`; word reveals words progressively — both use transcript word timings.

## Export

Export now always writes an **.ass** file (`buildAss` in `@lfve/video`) instead of SRT — the existing `subtitles=` filter burns it natively. One ASS `Style` per distinct clip style; alignment maps to the ASS numpad (position×align); css `#rrggbbaa` colors convert to `&HAABBGGRR`. Karaoke events emit `{\k<cs>}` per word from the transcript words overlapping the clip.

## UI

Selecting a subtitle clip shows the Caption editor in the Inspector: preset picker, animation/position/align, size slider, text/stroke colors, background, bold/shadow. Every change is one undoable command.

## Limitations / tech debt

- `word`/`line` animations approximate in preview; export renders them as plain (line) or karaoke-style timing is only emitted for `karaoke`.
- Karaoke word lookup assumes subtitle clip times align with transcript times (true for MVP auto-placement; re-timed clips lose word sync).
