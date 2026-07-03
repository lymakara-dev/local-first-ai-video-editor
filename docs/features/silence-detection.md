# Silence Detection

Detects silent ranges in an imported asset with ffmpeg's `silencedetect` filter and stores them as `silence` markers. Markers render as red overlays on timeline clips and can be ripple-deleted from the whole timeline in one undoable step.

## How it works

1. **Analysis** — `detectSilence(src, { thresholdDb=-35, minDurationMs=400 })` (`@lfve/video`) runs `ffmpeg -af silencedetect=noise=<t>dB:d=<d> -f null -` and parses stderr with the pure `parseSilenceDetect`. Each range gets `confidence = min(1, durationMs / 1600)`.
2. **Persistence** — the `silence` job (`JobsService.startSilence`) replaces all previous silence markers for that asset (`markers` table, asset-relative times, `data_json = {"confidence": n}`).
3. **Editing** — "Remove silences" maps asset ranges onto the timeline via `assetRangesToTimelineRanges` (projects through every clip playing the asset, honoring trim/`inMs`), shrinks each range by the padding, then `rippleDeleteRanges` cuts across **all** tracks (subtitles included), splitting clips as needed and closing the gaps. One undoable command.

## API

| Endpoint | Purpose |
| --- | --- |
| `POST /projects/:id/analyze/silence` `{assetId, thresholdDb?, minDurationMs?}` | start a `silence` job → `{jobId}` |
| `GET /projects/:id/markers?kind=&assetId=` | list markers |
| `PATCH /markers/:id` `{label?, startMs?, endMs?}` / `DELETE /markers/:id` | edit / remove one marker |
| `GET /projects/:id/jobs` | job history |
| `POST /jobs/:id/retry` | re-run a finished job with the same payload |

Swagger for all endpoints at `/docs`.

## UI flow

Media library row → 🔇 → dialog (threshold slider −60..−10 dB, min duration, edge padding) → Detect. Overlays toggle with the toolbar 🔇 button. "Remove silences…" shows a banner (n regions / total seconds, ranges tinted across the timeline) with Accept / Cancel; Accept is undoable with Ctrl+Z.

## Limitations / tech debt

- A running silence job is not abortable mid-ffmpeg (it's fast; cancel takes effect before start). Job pause is deferred entirely — ffmpeg could be SIGSTOPped, the Whisper worker cannot.
- Progress is coarse (jumps to 90% after analysis) since silencedetect gives no incremental progress on `-f null`.
