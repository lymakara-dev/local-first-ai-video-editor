# Scene Detection

Finds hard cuts / scene changes in a video asset using ffmpeg's scene score and stores each boundary as a `scene` marker with a thumbnail of the new scene.

## How it works

1. **Analysis** — `detectScenes(src, { threshold=0.3, minSceneMs=500 })` (`@lfve/video`) runs `ffmpeg -vf select=gt(scene\,t),metadata=print:file=- -an -f null -`, parses `pts_time` + `lavfi.scene_score` pairs with the pure `parseSceneScores`, then drops boundaries closer than `minSceneMs` to the previous kept one (`filterMinGap`).
2. **Persistence** — the `scenes` job replaces all `scene` markers for the asset. Markers are **boundary points** (`startMs = endMs = boundary`, asset-relative) with `data_json = {score, thumbnailPath}`. A 320px thumbnail is grabbed 50ms after each cut.
3. **Editing** — scenes are the segments between boundaries. Deleting a boundary merges two scenes; creating a marker (split at playhead) adds one.

## API

- `POST /projects/:id/analyze/scenes` `{assetId, threshold?, minSceneMs?}` → `{jobId}` (video assets only)
- `POST /projects/:id/markers` — create a marker (manual split)
- `GET /markers/:id/thumbnail` — scene thumbnail PNG
- markers list/patch/delete and job history/retry are shared with silence detection

## UI

Scenes panel under the media library (appears once a video asset exists): Detect / Re-detect button, per-scene rows with thumbnail + time, click seeks the timeline to where the scene plays, double-click renames (PATCH label), ✕ merges with the previous scene, "Split scene at playhead" adds a boundary at the playhead's asset-relative position. Timeline clips show amber boundary ticks.

## Limitations / tech debt

- Scene list is a plain scrollable list, not virtualized — fine for typical local footage counts.
- Boundary thumbnails are regenerated on every re-detect; stale PNGs from previous runs are not garbage-collected.
