# AI-Assisted Editing Milestone — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Features are built strictly in order; each is completed and verified before the next begins. Feature 1 is fully detailed below; Features 2–7 are planned at task level and get detailed the same way when their turn comes (one plan doc, updated per feature).

**Goal:** Extend the existing MVP into an AI-assisted editing pipeline: import → analyze (silence/scenes/highlights) → transcript → captions → chapters → metadata → timeline → export, all offline.

**Architecture (extension, not rewrite):** New analysis functions live in `@lfve/video` / `@lfve/ai`; results persist as **markers** (new table) via `@lfve/db`; long-running work goes through the existing `JobsService` runner + WS gateway; edits reach the timeline as pure ops in `@lfve/core` applied through the existing renderer command/undo system.

**Conventions carried over:** ms integers, UUID strings, Zod at boundaries, snake_case DB / camelCase TS, repos as classes, controllers thin + services, canvas timeline, `pnpm check` green per feature, conventional commits.

## Global decisions

- **Markers table (migration 002)** is shared by silence/scene/highlight/chapter features: `markers(id, project_id FK cascade, asset_id FK cascade nullable, kind CHECK in (silence,scene,highlight,chapter), start_ms, end_ms, label, data_json, created_at, updated_at)` + indexes on (project_id, kind) and (asset_id). Convention: markers **with** `asset_id` store asset-relative times (analysis results); markers **without** store timeline-relative times (chapters).
- **Jobs table** rebuilt in migration 002 to drop the type CHECK (new types: silence, scenes, highlights, chapters, metadata). Zod enum is the validator. Job runner gains `GET /projects/:id/jobs` history and `POST /jobs/:id/retry`. Pause is deferred (ffmpeg SIGSTOP is feasible; Whisper worker pause is not) — documented limitation.
- **Swagger** added once (`@nestjs/swagger`, served at `/docs`) and annotated per feature.
- Silence/scene analysis = ffmpeg only (no Python dep, keeps local-first install simple).

---

## FEATURE 1 — Silence Detection Engine (detailed)

**Files:**
- Create: `packages/video/src/silence.ts` (+ test), `packages/core/src/ranges.ts` (+ test), `apps/server/src/markers/markers.controller.ts`, `apps/server/src/analysis/analysis.controller.ts`, `apps/web/src/panels/SilenceDialog.tsx`
- Modify: `packages/core/src/schemas.ts` (MarkerSchema, job type enum), `packages/db/src/migrations.ts` (append 002), `packages/db/src/repositories.ts` (MarkerRepo), `apps/server/src/jobs/jobs.service.ts` (startSilence, retry), `apps/server/src/jobs/jobs.controller.ts` (jobs list, retry), `apps/server/src/app.module.ts`, `apps/server/src/main.ts` (swagger), `apps/web/src/store.ts` (markers state), `apps/web/src/api.ts`, `apps/web/src/timeline/TimelineCanvas.tsx` (silence overlays), `apps/web/src/panels/MediaLibrary.tsx` (detect button), `apps/web/src/App.tsx` (toggle + removal banner)
- Test: `packages/video/src/silence.test.ts`, `packages/core/src/ranges.test.ts`, extend `packages/db/src/repositories.test.ts`, `apps/server/test/analysis.e2e.test.ts`
- Docs: `docs/features/silence-detection.md`

**Interfaces:**

```ts
// @lfve/video
export interface SilenceRange { startMs: number; endMs: number; durationMs: number; confidence: number }
export interface SilenceOptions { thresholdDb?: number /* default -35 */; minDurationMs?: number /* default 400 */ }
export function parseSilenceDetect(stderr: string): SilenceRange[]; // pure, confidence = min(1, duration/1600ms)
export async function detectSilence(src: string, opts?: SilenceOptions): Promise<SilenceRange[]>; // ffmpeg -af silencedetect=noise=<t>dB:d=<d> -f null -

// @lfve/core
export const MarkerSchema: z.ZodObject<...>; // as table above
export interface MsRange { startMs: number; endMs: number }
export function assetRangesToTimelineRanges(t: Timeline, assetId: string, ranges: MsRange[]): MsRange[]; // maps through video+audio clips via inMs
export function rippleDeleteRanges(t: Timeline, ranges: MsRange[]): Timeline; // cuts ranges out of ALL tracks, splits clips as needed, shifts later clips left; pure + undoable via command system

// server
POST /projects/:id/analyze/silence {assetId, thresholdDb?, minDurationMs?} -> {jobId}   // job type 'silence'
GET  /projects/:id/markers?kind=&assetId= -> Marker[]
PATCH /markers/:id {label?, startMs?, endMs?} ; DELETE /markers/:id
GET  /projects/:id/jobs -> Job[] ; POST /jobs/:id/retry -> {jobId}
// silence job: probe asset -> detectSilence -> replace markers(kind=silence, asset) -> done
```

**Frontend flow:** Library row gains a 🔇 "Detect silence" button → SilenceDialog (threshold dB slider −60..−10, min duration input, run button, live job progress, error state, "no silences found" empty state). Timeline draws silence markers as red translucent overlays inside clips of that asset (toggleable via toolbar 🔇 icon). "Remove silences" enters preview mode (banner: n regions / total seconds, Accept / Cancel); Accept = one undoable command `rippleDeleteRanges(assetRangesToTimelineRanges(...paddingMs shrink))`.

**Steps (TDD):**
1. [ ] Write `ranges.test.ts` (mapping through trimmed clips; ripple across tracks; clip split at range boundary; subtitle clips shift too) → fail → implement `ranges.ts` → pass.
2. [ ] Write `silence.test.ts` (parse fixture stderr text; real ffmpeg run on generated tone-silence-tone wav asserts ~1 region at ~2s) → fail → implement → pass.
3. [ ] Migration 002 + MarkerRepo + repo tests (insertMany/list/patch/delete/cascade; migration upgrades a v1 DB) → pass.
4. [ ] Server: markers + analysis controllers, jobs list/retry, swagger bootstrap; `analysis.e2e.test.ts` drives a real silence job on a fixture and asserts markers → pass.
5. [ ] Frontend: api/store/canvas/dialog/banner wiring; manual verify via dev stack.
6. [ ] Docs + `pnpm check` + commit.

---

## FEATURE 2 — Scene Detection (detailed)

**Files:** Create `packages/video/src/scenes.ts` (+test), `apps/web/src/panels/ScenesPanel.tsx`. Modify: jobs.service (startScenes + retry case), analysis.controller (`POST /analyze/scenes {assetId, threshold?, minSceneMs?}`), markers.controller (`POST /projects/:id/markers` create — needed for split — and `GET /markers/:id/thumbnail`), web api/store/App/TimelineCanvas. Docs: `docs/features/scene-detection.md`.

**Interfaces:**
```ts
// @lfve/video
export interface SceneBoundary { timeMs: number; score: number }
export function parseSceneScores(stdout: string): SceneBoundary[]; // parses metadata=print:file=- pairs (pts_time + lavfi.scene_score)
export async function detectScenes(src, {threshold=0.3, minSceneMs=500}): Promise<SceneBoundary[]>;
// ffmpeg -vf select=gt(scene\,TH),metadata=print:file=- -an -f null -
```
Scene markers are **boundary points** (startMs=endMs=boundary, asset-relative), dataJson `{score, thumbnailPath}`. Scenes job: detectScenes → thumbnail per boundary (`generateThumbnail` at boundary+50ms into assetsDir as `<assetId>-scene-<n>.png`) → replace kind=scene markers for asset. UI: ScenesPanel lists scenes per video asset (thumb, index, label; click seeks timeline via first clip playing that asset; rename via PATCH; ✕ deletes boundary = merge; "split at playhead" creates a marker at the playhead's asset time). Timeline draws amber boundary ticks inside clips. Scrollable list (virtualization deferred — local counts are small).

**Steps:** 1. scenes.test (parse fixture + real ffmpeg red|blue cut at 2s) → impl. 2. Server job+endpoints+e2e. 3. UI panel + ticks. 4. Docs + check + commit.

## FEATURE 3 — Highlight Detection (detailed)

**Files:** Create `packages/ai/src/highlights.ts` (+test), `packages/video/src/rms.ts` (+test), `apps/web/src/panels/HighlightsPanel.tsx`. Modify: core ranges (invertRanges, timelineRangesToAssetRanges, keepOnlyRanges +tests), jobs.service (startHighlights + retry), analysis.controller (`POST /analyze/highlights {assetId, windowMs?, topN?}`), web api/store/App/TimelineCanvas. Docs: `docs/features/highlight-detection.md`.

**Interfaces:**
```ts
// @lfve/video — ffmpeg -af aresample=16000,asetnsamples=<win>,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=- -f null -
export interface RmsWindow { timeMs: number; rmsDb: number }
export function parseRmsLevels(stdout, windowMs): RmsWindow[];
export async function measureAudioRms(src, windowMs=1000): Promise<RmsWindow[]>;
// @lfve/ai — pure scorer
export interface HighlightInputs { durationMs; windowMs?=3000; rms: RmsWindow[]; sceneBoundaries: {timeMs,score}[]; speech: MsRange[] /* asset-relative */; topN?=5; facePresence?: never /* deferred hook */ }
export interface HighlightRegion { startMs; endMs; score; reasons: string[] }
export function scoreHighlights(i: HighlightInputs): HighlightRegion[];
// weights: loudness .4, scene-cut density .25, speech coverage .25, motion proxy (scene score mass) .1; reasons for features > .5 normalized
// @lfve/core
export function invertRanges(ranges, totalMs): MsRange[];
export function timelineRangesToAssetRanges(t, assetId, ranges): MsRange[]; // inverse projection through clips
export function keepOnlyRanges(t, ranges): Timeline; // rippleDeleteRanges(invert)
```
Job: rms + scene markers (F2, if any) + speech (subtitle clips projected into asset time) → scoreHighlights → replace kind=highlight markers (asset-relative, dataJson {score, reasons}). UI: HighlightsPanel under Inspector — detect, list (time range, score bar, reasons, click-to-jump), "Keep only highlights" (undoable keepOnlyRanges on mapped timeline ranges) then normal export. Timeline: green translucent overlays, ⭐ toolbar toggle. Face presence deferred (needs vision model; scorer input hook documented).

**Steps:** 1. core range helpers TDD. 2. rms TDD. 3. scorer TDD. 4. server job+endpoint+e2e. 5. UI. 6. Docs + check + commit.

## FEATURE 4 — Transcript Timeline (detailed)

**Files:** Create `apps/server/src/transcripts/transcripts.controller.ts`, `apps/web/src/panels/TranscriptPanel.tsx`. Modify: whisper-worker (`return_timestamps:'word'`, emits words + segments), segments.ts (`TranscriptWord`, pure `wordsToSegments` +test), transcriber (returns {segments, words}), core schemas (TranscriptSchema), db migration 003 + TranscriptRepo (+tests), srt.ts (`segmentsToVtt`, `segmentsToTxt` +tests), jobs.service (transcribe persists transcript), web api/store. Docs: `docs/features/transcript-timeline.md`.

**Decisions:** One transcript per (project, asset) — UNIQUE constraint, upsert. ASR runs once with word timestamps; segments derived by pure `wordsToSegments(words, {maxGapMs=800, maxChars=80})` (split on sentence punctuation / gap / length); falls back to chunk segments with empty words if the model yields no word chunks. `PATCH /projects/:id/transcript/:assetId {language?, segments?, words?}` **upserts** (also = import path). `GET .../export?format=srt|vtt|txt` downloads. Transcript times are asset-relative; UI seeks via clips playing the asset (MVP places subtitle clips at asset times). Inline segment edit + replace-all update the transcript (PATCH) and sync same-start subtitle clips through one undoable command.

**Steps:** 1. wordsToSegments + vtt/txt TDD. 2. worker/transcriber words. 3. migration 003 + repo TDD. 4. endpoints + e2e (upsert→get→export; no model download). 5. TranscriptPanel (click-to-seek words, inline edit, search/replace-all). 6. Docs + check + commit.

## FEATURE 5 — Caption System (detailed)

**Files:** Create `packages/video/src/ass.ts` (+test), `apps/web/src/panels/CaptionEditor.tsx`. Modify: core schemas (CaptionStyleSchema + CAPTION_PRESETS + `ClipSchema.styleJson` optional-nullable), db migration 004 (`ALTER TABLE clips ADD COLUMN style_json`) + TimelineRepo round-trip (+test), jobs.service export (SRT→ASS with per-style ASS Styles + \\k karaoke from transcript words), PreviewPlayer styled overlay + CSS keyframes, Inspector embeds CaptionEditor for subtitle clips. Docs: `docs/features/caption-system.md`.

**Decisions:** CaptionStyle: fontFamily, fontSizePct (% of video height), color, strokeColor, strokeWidth, shadow, background (nullable), align left|center|right, position top|middle|bottom, safeAreaPct, animation none|fade|pop|scale|karaoke|word|line, bold. Presets: default, bold-pop, karaoke, minimal, banner. `buildAss(events, {playResX, playResY})` builds one ASS Style per distinct styleJson; events reference theirs; karaoke events get `{\\k}` per word (words = transcript words overlapping the clip, clip times == asset times in the MVP placement). Export always writes .ass now (subtitles filter reads it natively). Preview renders the active subtitle with inline styles + CSS animations; karaoke/word highlight words with startMs ≤ playhead.

**Steps:** 1. Schema + presets. 2. Migration 004 + repo round-trip TDD. 3. buildAss TDD. 4. Export wiring. 5. Preview + editor UI. 6. Docs + check + commit.

## FEATURE 6 — Auto Chapter Generation (detailed)

**Files:** Create `packages/ai/src/chapters.ts` (+test), `apps/web/src/panels/ChaptersPanel.tsx`. Modify: jobs.service (startChapters + retry), analysis.controller (`POST /analyze/chapters {minChapterMs?, maxChapters?}`), new `GET /projects/:id/chapters/export?format=txt|json` (txt = YouTube "0:00 Title" lines) on markers controller, TimelineCanvas ruler chapter flags, web api/store/App. Docs: `docs/features/auto-chapters.md`.

**Heuristic (`generateChapters({durationMs, sceneBoundaries, segments, minChapterMs=30000, maxChapters=20, pauseMs=1500})`):** chapter at 0 always; candidates = transcript segment starts preceded by a pause ≥ pauseMs **or** within 500ms of a scene boundary (scene boundaries alone when no transcript); enforce minChapterMs spacing and maxChapters; title = first ≤6 words (≤40 chars) of the first segment at/after the boundary, else "Chapter n". Chapter markers are timeline-relative points (assetId null, label = title). Job maps scene markers into timeline time through clips; transcript times pass through (MVP placement).

**Steps:** 1. generateChapters TDD. 2. Job + endpoints + e2e (seed transcript via PATCH, no whisper). 3. UI panel (rename/delete/add-at-playhead) + ruler flags. 4. Docs + check + commit.

## FEATURE 7 — AI Metadata Generator (detailed)

**Files:** Create `packages/ai/src/metadata.ts` (+test), `packages/ai/src/metadata-worker.ts`, `apps/web/src/panels/MetadataPanel.tsx`. Modify: db ProjectRepo.setSettings (+test), jobs.service (startMetadata + retry), analysis.controller (`POST /analyze/metadata {fields?}`), projects.controller (`PATCH /projects/:id/metadata` manual edits), web api/store/App. Docs: `docs/features/ai-metadata.md`.

**Decisions:** `extractKeywords(text, topN=10)` = TF scoring with a stopword list. `heuristicMetadata(segments, keywords)` builds title (leading sentence words + top keyword), summary (first + peak-keyword sentences), hook (first sentence), cta (template using top keywords). LLM path: `Xenova/flan-t5-small` text2text worker (mirrors whisper worker, cached in modelsDir); used **only when `ModelManager.isCached()`** — never auto-downloads during a job; try/catch falls back to heuristic. Result stored in `projects.settings_json` under `metadata` `{title, summary, hook, cta, keywords, source: llm|heuristic, generatedAt}` — no schema change. Per-field regenerate = job with `fields` filter merging into existing metadata.

**Steps:** 1. keywords + heuristic TDD. 2. Worker + orchestrator. 3. setSettings + job + endpoints + e2e (heuristic path). 4. MetadataPanel (fields, chips, per-field regenerate, manual save). 5. Docs + check + commit.

---

## Definition of done per feature
`pnpm check` green (unit + e2e), dev-stack manual verification of the UI flow, docs page written, conventional commit. After each feature: report files created/modified, DB changes, endpoints, UI changes, test results, tech debt.
