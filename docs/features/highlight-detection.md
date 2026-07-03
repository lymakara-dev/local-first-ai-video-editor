# Highlight Detection

Scores fixed windows of an asset by combining loudness, scene-cut density, speech coverage and a motion proxy, then keeps the top-N windows as `highlight` markers with human-readable reasons.

## How it works

1. **Signals** — `measureAudioRms(src, 1000)` (`@lfve/video`) yields windowed RMS dB via ffmpeg `astats`; scene markers from Feature 2 provide cut times + scores; subtitle clips on the timeline (from Whisper transcription) provide speech ranges, projected into asset time with `timelineRangesToAssetRanges`.
2. **Scoring** — pure `scoreHighlights` (`@lfve/ai`): windows of `windowMs` (default 3s); features normalized 0..1 across windows; weights loudness 0.4, cuts 0.25, speech 0.25, motion (scene score mass) 0.1. Reasons list every feature ≥ 0.5 ("loud audio", "rapid cuts", "speech", "high motion"). Top-N windows merge into contiguous regions.
3. **Persistence** — `highlights` job replaces `highlight` markers for the asset (asset-relative, `data_json = {score, reasons}`).
4. **Export highlights only** — "Keep only highlights" maps highlight ranges onto the timeline and applies `keepOnlyRanges` (ripple-deletes the complement) as one undoable command; then export normally.

## API

`POST /projects/:id/analyze/highlights` `{assetId, windowMs?, topN?}` → `{jobId}`.

## UI

Highlights panel under the Inspector: Detect / Re-score, region list (score badge, time range, reasons, click-to-jump), "Keep only highlights (then export)". Green overlays on clips, toggled by the ⭐ toolbar button.

## Limitations / tech debt

- Face presence is deferred — needs a local vision model. The scorer already accepts a `facePresence` input so it can be weighted in without an interface change.
- Highlight quality improves after running scene detection and transcription first; without them scoring falls back to loudness only.
