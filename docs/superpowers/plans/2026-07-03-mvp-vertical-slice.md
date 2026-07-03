# MVP Vertical Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Working local-first AI video editor: Electron + React editor with SQLite persistence, ffmpeg import/export, multi-track timeline with undo/redo, and on-device Whisper auto-subtitles.

**Architecture:** pnpm monorepo. Electron main forks a NestJS server (owns SQLite, ffmpeg, Whisper); sandboxed React renderer talks to it over HTTP/WS on 127.0.0.1. Pure domain logic (timeline ops, ffmpeg arg building) lives in framework-free packages with unit tests.

**Tech Stack:** TypeScript strict, pnpm workspaces, Electron 33+, React 19 + Vite 6, Zustand, NestJS 10, better-sqlite3, Zod, @huggingface/transformers (Whisper ONNX), system ffmpeg/ffprobe, Vitest, ESLint 9 flat config + Prettier.

## Global Constraints

- All IDs are `crypto.randomUUID()` strings. All times are integer **milliseconds** (`_ms` suffix).
- Node ≥ 22, pnpm ≥ 10. TypeScript `strict: true` everywhere. ESM (`"type": "module"`) except Electron main/preload (CJS build output).
- No runtime network access except Whisper model download. No telemetry.
- Renderer: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
- Zod validation at every HTTP boundary. Shared schemas live only in `@lfve/core`.
- Package namespace: `@lfve/*` (Local-First Video Editor). App data dir: `~/.local/share/lfve` (Linux; via `env-paths`-style resolution in server).
- `pnpm check` at repo root runs lint + typecheck + all unit tests and must pass at the end of every task.
- Commit after every task (conventional commits, `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`).

---

### Task 1: Monorepo scaffold and toolchain

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.js`, `.prettierrc.json`, `.gitignore`, `vitest.workspace.ts`, `README.md`
- Create: stub `package.json` + `src/index.ts` + `tsconfig.json` for `packages/core`, `packages/db`, `packages/video`, `packages/ai`, `packages/ui`, `apps/server`, `apps/web`, `apps/desktop`

**Interfaces:**
- Produces: root scripts `pnpm check` (lint + `tsc -b` + `vitest run`), `pnpm dev` (placeholder until Task 10). `tsconfig.base.json` with `strict`, `module: NodeNext` (web app overrides to `bundler`). Workspace protocol deps (`"@lfve/core": "workspace:*"`).

- [ ] **Step 1:** Write root `pnpm-workspace.yaml` (`packages: ["apps/*", "packages/*"]`), root `package.json` (private, scripts: `check`, `lint`, `typecheck`, `test`, `dev`), `tsconfig.base.json` (strict, ES2023, NodeNext, composite project refs), ESLint 9 flat config with typescript-eslint, Prettier config, `.gitignore` (node_modules, dist, *.db, models/, .turbo).
- [ ] **Step 2:** Scaffold the 8 workspace stubs, each with `package.json` (name `@lfve/<name>`, type module, `exports: "./src/index.ts"` for packages consumed as TS source by the bundler; built packages use `tsc`), minimal `src/index.ts` exporting a placeholder const.
- [ ] **Step 3:** `pnpm install`; run `pnpm check`; expect PASS (no tests yet is OK — configure vitest `passWithNoTests`).
- [ ] **Step 4:** Commit `chore: scaffold pnpm monorepo with lint/typecheck/test toolchain`.

### Task 2: `@lfve/core` — domain schemas and pure timeline operations

**Files:**
- Create: `packages/core/src/schemas.ts`, `packages/core/src/timeline.ts`, `packages/core/src/index.ts`
- Test: `packages/core/src/timeline.test.ts`

**Interfaces (Produces — used by every later task):**

```ts
// schemas.ts (Zod schemas + inferred types)
export const AssetSchema = z.object({ id: z.string(), projectId: z.string(),
  kind: z.enum(['video','audio']), srcPath: z.string(), durationMs: z.number().int(),
  width: z.number().int().nullable(), height: z.number().int().nullable(),
  fps: z.number().nullable(), codecJson: z.string(), thumbnailPath: z.string().nullable(),
  createdAt: z.number().int() });
export const TrackSchema = z.object({ id: z.string(), projectId: z.string(),
  kind: z.enum(['video','audio','subtitle']), name: z.string(),
  sortOrder: z.number().int(), muted: z.boolean(), locked: z.boolean() });
export const ClipSchema = z.object({ id: z.string(), trackId: z.string(),
  assetId: z.string().nullable(), startMs: z.number().int().nonnegative(),
  durationMs: z.number().int().positive(), inMs: z.number().int().nonnegative(),
  text: z.string().nullable() });
export const ProjectSchema = z.object({ id: z.string(), name: z.string(),
  createdAt: z.number().int(), updatedAt: z.number().int(), settingsJson: z.string() });
export const TimelineSchema = z.object({ tracks: z.array(TrackSchema), clips: z.array(ClipSchema) });
export const ExportSettingsSchema = z.object({ width: z.number().int(), height: z.number().int(),
  fps: z.number().int().default(30), crf: z.number().int().min(0).max(51).default(20),
  preset: z.string().default('medium'), outputPath: z.string() });
export const JobSchema = z.object({ id: z.string(), projectId: z.string(),
  type: z.enum(['transcribe','export']), status: z.enum(['queued','running','done','error','cancelled']),
  progress: z.number(), payloadJson: z.string(), error: z.string().nullable(),
  createdAt: z.number().int(), updatedAt: z.number().int() });

// timeline.ts — all pure: take Timeline, return new Timeline (no mutation)
export function moveClip(t: Timeline, clipId: string, newTrackId: string, newStartMs: number): Timeline;
export function trimClip(t: Timeline, clipId: string, edge: 'start'|'end', deltaMs: number): Timeline; // clamps: durationMs>=50, inMs>=0, respects asset bounds not known here (renderer clamps to asset)
export function splitClip(t: Timeline, clipId: string, atMs: number): Timeline; // atMs absolute; no-op if outside clip
export function deleteClip(t: Timeline, clipId: string): Timeline;
export function addClip(t: Timeline, clip: Clip): Timeline;
export function snapCandidates(t: Timeline, excludeClipId: string | null): number[]; // sorted unique edges
export function snapTo(valueMs: number, candidates: number[], thresholdMs: number): number;
export function timelineDurationMs(t: Timeline): number; // max clip end, 0 if empty
export function clipsOverlapResolved(t: Timeline, trackId: string): boolean; // invariant checker: no overlaps within a track
```

Rules encoded in ops: clips on the same track may not overlap — `moveClip`/`addClip`/`trimClip` clamp the change to the nearest legal position against neighbors (never reject silently, always return closest legal state). `splitClip` produces two clips with correct `inMs`/`durationMs`; subtitle clips (assetId null) split text unchanged into both halves.

- [ ] **Step 1:** Write `timeline.test.ts` covering: add then move respects neighbor clamp; trim start increases `inMs` by same delta; trim clamps at min duration 50 ms; split at midpoint yields `[inMs, d/2]` + `[inMs+d/2, d/2]`; split outside bounds is identity; delete removes; snapTo picks nearest candidate within threshold else returns input; duration of empty timeline is 0.
- [ ] **Step 2:** Run `pnpm --filter @lfve/core test` → FAIL (functions undefined).
- [ ] **Step 3:** Implement `schemas.ts` and `timeline.ts`; re-run → PASS.
- [ ] **Step 4:** `pnpm check` green; commit `feat(core): domain schemas and pure timeline operations`.

### Task 3: `@lfve/db` — SQLite migrations and repositories

**Files:**
- Create: `packages/db/src/database.ts`, `packages/db/src/migrations.ts`, `packages/db/src/repositories.ts`, `packages/db/src/index.ts`
- Test: `packages/db/src/repositories.test.ts`

**Interfaces:**
- Consumes: types from `@lfve/core`.
- Produces:

```ts
export function openDatabase(filePath: string): Database.Database; // WAL, foreign_keys ON, runs migrations
export class ProjectRepo { constructor(db); create(name: string): Project; list(): Project[]; get(id): Project | null; rename(id, name): void; delete(id): void; touch(id): void; }
export class AssetRepo { constructor(db); insert(a: Asset): void; listByProject(projectId): Asset[]; get(id): Asset | null; delete(id): void; }
export class TimelineRepo { constructor(db); load(projectId): Timeline; saveAll(projectId, t: Timeline): void; /* transactional replace of tracks+clips */ }
export class JobRepo { constructor(db); create(j: Job): void; update(id, patch: Partial<Pick<Job,'status'|'progress'|'error'>>): void; get(id): Job | null; listByProject(projectId): Job[]; }
```

- Migration 001 creates tables exactly per spec §4 (snake_case columns; booleans as INTEGER 0/1; `PRAGMA user_version` tracks schema version). Repos map snake_case rows ↔ camelCase domain types.

- [ ] **Step 1:** Write `repositories.test.ts` against a temp-file DB: create project → list/get roundtrip; timeline saveAll/load roundtrip preserves clip order and subtitle text; saveAll twice replaces (no duplicates); job create/update/get; FK cascade: deleting project removes its tracks/clips/assets/jobs.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement `database.ts` (open + pragmas + migrate), `migrations.ts` (array of SQL strings applied in one transaction each, guarded by `user_version`), `repositories.ts`. Run → PASS.
- [ ] **Step 4:** `pnpm check`; commit `feat(db): sqlite migrations and repositories`.

### Task 4: `@lfve/video` — ffprobe/ffmpeg wrappers and export graph builder

**Files:**
- Create: `packages/video/src/probe.ts`, `packages/video/src/thumbnails.ts`, `packages/video/src/audio.ts`, `packages/video/src/export-args.ts`, `packages/video/src/ffmpeg-run.ts`, `packages/video/src/srt.ts`, `packages/video/src/index.ts`
- Test: `packages/video/src/export-args.test.ts`, `packages/video/src/srt.test.ts`, `packages/video/src/probe.test.ts`

**Interfaces:**
- Consumes: `Timeline`, `Asset`, `ExportSettings` from `@lfve/core`.
- Produces:

```ts
export async function probeMedia(filePath: string): Promise<{ kind:'video'|'audio'; durationMs:number; width:number|null; height:number|null; fps:number|null; codecJson:string }>; // spawns ffprobe -print_format json
export async function generateThumbnail(src: string, outPng: string, atMs?: number): Promise<void>;
export async function extractWav16kMono(src: string, outWav: string): Promise<void>;
export function segmentsToSrt(segs: {startMs:number; endMs:number; text:string}[]): string;
export function buildExportArgs(t: Timeline, assets: Map<string,Asset>, s: ExportSettings, srtPath: string|null): string[]; // pure
export function runFfmpeg(args: string[], onProgressMs: (outTimeMs:number)=>void, signal: AbortSignal): Promise<void>; // uses -progress pipe:1, parses out_time_us; rejects on nonzero exit unless aborted
```

`buildExportArgs` contract (unit-tested on the args array, no ffmpeg spawned): one `-i` per unique referenced asset in timeline order of first use; filter_complex builds per-video-clip `[i:v]trim=start=<in_s>:duration=<d_s>,setpts=PTS-STARTPTS,scale=w:h:force_original_aspect_ratio=decrease,pad=w:h:(ow-iw)/2:(oh-ih)/2,fps=<fps>[vK]`; gaps between video clips filled with `color=black:s=WxH:d=<gap_s>` sources; all segments `concat=n=N:v=1:a=0[vout]`; audio analogous with `atrim/asetpts` and `anullsrc` gap fillers → `[aout]`; if `srtPath`, append `subtitles=<escaped path>` after concat; output flags `-map [vout] -map [aout] -c:v libx264 -crf <crf> -preset <preset> -c:a aac -movflags +faststart <outputPath>`. Video clips sorted by `startMs` across all video tracks flattened by track `sortOrder` (topmost wins on overlap is out of scope — MVP assumes single video track; builder takes the first video track only, first audio track only, all subtitle tracks merged to SRT).
`probe.test.ts` generates a real 2 s fixture with ffmpeg (`-f lavfi -i testsrc=...` + sine audio) in a temp dir at test time, then asserts probed duration ≈2000 ms and dimensions.

- [ ] **Step 1:** Write the three test files (export-args: single clip, two clips with gap, trims honored via `trim=start=`, srt flag appended, escaping of `'` in srt path; srt: formatting `HH:MM:SS,mmm` and blank-line separation; probe: fixture roundtrip).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement all modules; run → PASS. **Step 4:** `pnpm check`; commit `feat(video): ffprobe/ffmpeg wrappers and pure export graph builder`.

### Task 5: `@lfve/ai` — Whisper transcription and model cache

**Files:**
- Create: `packages/ai/src/model-manager.ts`, `packages/ai/src/transcriber.ts`, `packages/ai/src/whisper-worker.ts`, `packages/ai/src/segments.ts`, `packages/ai/src/index.ts`
- Test: `packages/ai/src/segments.test.ts`, `packages/ai/src/model-manager.test.ts`

**Interfaces:**
- Consumes: `extractWav16kMono` output (WAV file path) from callers.
- Produces:

```ts
export interface TranscriptSegment { startMs: number; endMs: number; text: string }
export function segmentsToSubtitleClips(segs: TranscriptSegment[], trackId: string): Clip[]; // trims whitespace, drops empties, min duration 200ms, no overlaps (clamp end to next start)
export class ModelManager { constructor(modelsDir: string); isCached(modelId: string): boolean; env(): void /* points transformers.js cache at modelsDir, localModelsOnly=false */ }
export async function transcribeWav(wavPath: string, modelsDir: string, modelId: string, onProgress: (p:number)=>void, signal: AbortSignal): Promise<TranscriptSegment[]>;
// transcribeWav runs whisper-worker.ts via node worker_threads; worker uses @huggingface/transformers pipeline('automatic-speech-recognition', modelId, {dtype:'q8'}) with chunk_length_s=30, return_timestamps=true; reads WAV via decode of raw PCM (parse 16-bit LE mono 16k WAV header manually — no extra dep)
```

Default `modelId`: `onnx-community/whisper-base`. Tests cover `segmentsToSubtitleClips` (clamping/dropping) and `ModelManager.isCached` against a fake dir layout — **no model download or inference in unit tests**.

- [ ] **Step 1:** Write both test files. **Step 2:** Run → FAIL. **Step 3:** Implement; run → PASS. **Step 4:** `pnpm check`; commit `feat(ai): whisper transcription worker, model cache, segment mapping`.

### Task 6: `apps/server` — NestJS local service

**Files:**
- Create: `apps/server/src/main.ts` (bootstrap: bind 127.0.0.1, port 0 or `LFVE_PORT`, prints `LFVE_SERVER_PORT=<n>` line to stdout for the desktop shell), `apps/server/src/app.module.ts`, `apps/server/src/paths.ts` (data dir resolution, honors `LFVE_DATA_DIR` env for tests), `apps/server/src/db.provider.ts`, modules: `projects/`, `assets/`, `timeline/`, `media/`, `jobs/` (controller+service each), `jobs/jobs.gateway.ts` (WS via @nestjs/websockets + ws)
- Test: `apps/server/test/projects.e2e.test.ts` (supertest against app with temp `LFVE_DATA_DIR`)

**Interfaces:**
- Consumes: repos (Task 3), video fns (Task 4), ai fns (Task 5), schemas (Task 2).
- Produces REST API (all bodies Zod-validated via a `ZodValidationPipe`):
  - `GET /projects` → `Project[]`; `POST /projects {name}` → `Project`; `PATCH /projects/:id {name}`; `DELETE /projects/:id`
  - `GET /projects/:id/full` → `{project, assets, timeline}` (creates default tracks video/audio/subtitle on first load if none)
  - `POST /projects/:id/assets {srcPath}` → `Asset` (probe + thumbnail into data dir)
  - `DELETE /assets/:id`
  - `PUT /projects/:id/timeline {timeline}` → 204 (validates with TimelineSchema + overlap invariant)
  - `GET /media/:assetId` → streams file with Range support (parse `Range: bytes=`, respond 206)
  - `POST /projects/:id/transcribe {assetId, trackId, modelId?}` → `{jobId}`; `POST /projects/:id/export {settings}` → `{jobId}`; `POST /jobs/:id/cancel` → 204; `GET /jobs/:id` → `Job`
  - WS on `/ws`: server pushes `{type:'job', job: Job}` on every job update; transcribe done-payload includes created clips; export done-payload includes `outputPath`.
- JobRunner service: in-memory `Map<jobId, AbortController>`; runs transcribe (extract wav → transcribeWav → segmentsToSubtitleClips → append to subtitle track via TimelineRepo → job done) and export (load timeline+assets → write SRT if subtitle clips exist → buildExportArgs → runFfmpeg with progress = outTimeMs/timelineDurationMs) sequentially per project.

- [ ] **Step 1:** Write `projects.e2e.test.ts`: create → list → get full (has 3 default tracks) → save timeline with one subtitle clip → reload full returns it → invalid body 400 → delete → 404 on get.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement bootstrap, pipe, modules, gateway, job runner. Run → PASS. **Step 4:** `pnpm check`; commit `feat(server): nestjs local service with projects/assets/timeline/media/jobs`.

### Task 7: `@lfve/ui` — design tokens and component kit

**Files:**
- Create: `packages/ui/src/tokens.css`, `packages/ui/src/components/{Button,IconButton,Input,Select,Slider,Dialog,Toast,Panel,ProgressBar}.tsx`, `packages/ui/src/index.ts`
- Test: none (visual components; covered by typecheck + lint)

**Interfaces:**
- Produces: dark-theme CSS custom properties — `--bg-0..3` (#0f1115, #161922, #1e2230, #262b3d), `--text-0/1/2` (#f2f4f8, #b8bfce, #7c869c), `--accent` (#6c8cff), `--danger` (#ff5c6c), `--radius-1/2` (6px/10px), `--space-1..6` (4/8/12/16/24/32px), font stack Inter/system-ui, `--font-mono`. Components are thin styled wrappers with plain CSS modules-free inline classNames + one `ui.css`; each exports a typed React FC. `Panel` = titled container used for Library/Preview/Inspector; `Dialog` uses native `<dialog>`.

- [ ] **Step 1:** Implement tokens + components + barrel export. **Step 2:** `pnpm check` (typecheck/lint green). **Step 3:** Commit `feat(ui): dark design tokens and core component kit`.

### Task 8: `apps/web` — editor UI (store, API client, panels, timeline canvas)

**Files:**
- Create: `apps/web/index.html`, `apps/web/vite.config.ts`, `apps/web/src/main.tsx`, `apps/web/src/api.ts`, `apps/web/src/ws.ts`, `apps/web/src/store.ts`, `apps/web/src/history.ts`, `apps/web/src/App.tsx`, `apps/web/src/panels/{ProjectPicker,MediaLibrary,PreviewPlayer,Inspector,ExportDialog,TranscribeButton}.tsx`, `apps/web/src/timeline/{TimelinePanel.tsx,TimelineCanvas.tsx,useTimelineInteractions.ts,ruler.ts}`
- Test: `apps/web/src/history.test.ts`

**Interfaces:**
- Consumes: server REST/WS (Task 6 routes verbatim), `@lfve/core` ops, `@lfve/ui` components. Server base URL: `http://127.0.0.1:${window.lfve?.serverPort ?? 5174}` (fallback for browser dev).
- Produces (store shape, used by desktop wiring):

```ts
interface EditorState {
  project: Project | null; assets: Asset[]; timeline: Timeline;
  selection: string[]; playheadMs: number; playing: boolean;
  zoom: number /* px per second */; snap: boolean;
  jobs: Record<string, Job>;
  // actions: loadProject, importFiles(paths), applyCommand(cmd), undo, redo,
  // setPlayhead, play, pause, saveTimeline (debounced 500ms PUT), startExport, startTranscribe
}
// history.ts: Command = { do(t:Timeline):Timeline; undo(t:Timeline):Timeline; label:string }
// makeMoveCommand/makeTrimCommand/makeSplitCommand/makeDeleteCommand/makeAddCommand built on @lfve/core ops (undo = inverse op with captured prior values)
```

Layout: top toolbar (project name, undo/redo, snap toggle, export button) / left MediaLibrary / center PreviewPlayer / right Inspector (selected clip: start/duration/in/text fields) / bottom TimelinePanel. TimelineCanvas draws ruler, track lanes (video #1, audio #1, subtitle #1 from timeline.tracks), clips (rounded rects, name/text labels), playhead line; DPR-aware; interactions via pointer events on an overlay div: drag=move (snap via `snapTo`), edge handles (6 px) = trim, `S` key = split at playhead, `Delete` = delete, click = select, wheel+ctrl = zoom, click ruler = seek. PreviewPlayer: `<video>` whose `src=/media/:assetId` for the active clip at playhead (first video track), `currentTime=(playheadMs-clip.startMs+clip.inMs)/1000`; rAF loop advances playhead while playing; subtitle overlay div shows active subtitle clip text. ExportDialog: preset select (1080p/720p), output filename, starts job, ProgressBar from WS job events, cancel button, "reveal in folder" on done (via `window.lfve.showItemInFolder` when in Electron). TranscribeButton on each library asset: starts transcribe job targeting the subtitle track; on done-event, store refreshes timeline from `/full`.

- [ ] **Step 1:** Write `history.test.ts`: apply move then undo returns original timeline; redo reapplies; new command after undo clears redo stack.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement history.ts + store.ts; run → PASS.
- [ ] **Step 4:** Implement api/ws/App/panels/timeline files. `pnpm --filter @lfve/web build` succeeds; `pnpm check` green.
- [ ] **Step 5:** Commit `feat(web): editor UI with timeline canvas, preview, library, export`.

### Task 9: `apps/desktop` — Electron shell

**Files:**
- Create: `apps/desktop/src/main.ts`, `apps/desktop/src/preload.ts`, `apps/desktop/tsconfig.json` (CJS out to `dist/`), `apps/desktop/package.json` (main: `dist/main.cjs`, electron devDep)

**Interfaces:**
- Consumes: server bootstrap stdout line `LFVE_SERVER_PORT=<n>` (Task 6); web dev server at `http://localhost:5173` (dev) or `apps/web/dist/index.html` (prod).
- Produces preload API on `window.lfve`: `{ serverPort: number, openFileDialog(): Promise<string[]>, showItemInFolder(path: string): void }` via `contextBridge` + `ipcRenderer.invoke('dialog:open')` / `('shell:reveal', path)`.

Main process: fork `apps/server` entry with `LFVE_PORT=0`, parse port line, create `BrowserWindow` (1440×900, dark background `#0f1115`, `webPreferences: {preload, contextIsolation:true, sandbox:false-only-if-needed→keep true, nodeIntegration:false}`), load dev URL when `process.env.LFVE_DEV`, else file. Kill server child on `before-quit`. IPC handlers for open-dialog (filters: video/audio extensions) and reveal.

- [ ] **Step 1:** Implement main/preload + build config. **Step 2:** `pnpm --filter @lfve/desktop build` compiles. **Step 3:** `pnpm check` green; commit `feat(desktop): electron shell spawning local server with sandboxed preload`.

### Task 10: Dev orchestration, CI, README, end-to-end verification

**Files:**
- Create: `.github/workflows/ci.yml`, `scripts/dev.mjs`
- Modify: root `package.json` (`dev` script), `README.md`

**Interfaces:**
- Produces: `pnpm dev` = run server (tsx watch, fixed port 5174) + vite dev (5173) + electron (`LFVE_DEV=1`, waits for both ports). CI: pnpm install → `pnpm check` on ubuntu-latest with ffmpeg installed via apt.

- [ ] **Step 1:** Write `scripts/dev.mjs` (spawn three children, prefix logs, kill tree on exit), CI workflow, README (requirements, quickstart, architecture diagram, offline note).
- [ ] **Step 2:** Verify with the `verify` skill: launch `pnpm dev`, exercise create-project → import fixture video (generate one with ffmpeg) → drag to timeline → split/trim/undo → export → confirm output MP4 exists and probes to expected duration. Fix anything broken.
- [ ] **Step 3:** `pnpm check` green; commit `feat: dev orchestration, CI, docs — MVP slice complete`.

---

## Self-review notes

- **Spec coverage:** FR1→T3/T6/T8, FR2→T4/T6/T8, FR3→T2/T8, FR4→T8, FR5→T5/T6/T8, FR6→T4/T6/T8, FR7→constraints+T5 cache; NFR1–5 in Global Constraints/T2/T6/T9. Design-system chapter→T7; CI→T10.
- **Type consistency:** IDs string UUIDs everywhere; `Timeline={tracks,clips}` used by T2/T3/T4/T6/T8; job WS payload `{type:'job', job}` consumed in T8 `ws.ts`.
- **Known simplifications (deliberate, in spec):** single video/audio track honored by export builder; preview plays source clip (no compositing); Whisper CPU/WASM only.
