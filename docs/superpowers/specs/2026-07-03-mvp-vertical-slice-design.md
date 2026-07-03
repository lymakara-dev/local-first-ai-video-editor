# Local-First AI Video Editor — MVP Vertical Slice Design

**Date:** 2026-07-03
**Status:** Approved for implementation (user AFK; proceeding per the build brief's explicit instruction to build, with the recommended MVP-slice scoping)
**Machine profile:** i9-13900H (20 threads), 32 GB RAM, RTX 4070 Mobile 8 GB, ffmpeg 7.1, Node 22, pnpm 10

## 1. Scope decision and decomposition

The 15-chapter build brief describes 8+ major subsystems — far too much for one implementation cycle. This project is decomposed into cycles; **this spec covers Cycle 1 only**: a working end-to-end vertical slice that proves every architectural layer.

**Cycle 1 (this spec):** monorepo, design tokens + core UI kit, SQLite persistence, NestJS local service, Electron shell, media import via ffprobe/ffmpeg, multi-track timeline editor with undo/redo, clip preview, on-device Whisper auto-subtitles, MP4 export with burned-in subtitles, tests + CI config.

**Later cycles (out of scope here, mapped to brief chapters):**
- Cycle 2 — full feature set breadth (Ch. 10): transitions, effects, titles, audio mixing, more AI features (silence removal, scene detection).
- Cycle 3 — Local AI Model Manager UI + GPU inference paths (Ch. 9, Ch. 6 full).
- Cycle 4 — real-time composited preview engine (Ch. 7/11 full), render queue.
- Cycle 5 — settings depth, plugins, automation (Ch. 13).
- Cycle 6 — packaging/installers, auto-update, full CI/CD matrix (Ch. 14).

## 2. Requirements (Cycle 1)

### Functional
- FR1: Create/open/rename/delete projects; state persists in a local SQLite database.
- FR2: Import video/audio files; extract metadata (duration, resolution, fps, codecs) via ffprobe; generate thumbnail; assets listed in a media library panel.
- FR3: Multi-track timeline (video, audio, subtitle tracks): add clip from library, move, trim edges, split at playhead, delete; snapping to clip edges/playhead; zoom; full undo/redo.
- FR4: Preview player: plays the source media of the clip under the playhead, seeked to the correct offset; playhead scrubbing.
- FR5: Auto-subtitles: transcribe an asset's audio on-device (Whisper via transformers.js, WASM/CPU); result becomes editable subtitle items on a subtitle track. Model downloaded once, cached locally; all inference offline.
- FR6: Export timeline to MP4 (H.264/AAC) via ffmpeg trim/concat filter graph, subtitles burned in; progress reported live; cancellable.
- FR7: All functionality (except one-time model download) works fully offline.

### Non-functional
- NFR1: Local-first — no network calls at runtime except model download; no telemetry.
- NFR2: Timeline interactions stay at 60 fps for ≥ 100 clips (canvas rendering, memoized state).
- NFR3: Type-safe end to end: shared Zod schemas between server and renderer.
- NFR4: Unit tests for timeline operations, export graph builder, and repositories; lint + typecheck + tests runnable via one command.
- NFR5: Renderer has no Node integration (contextIsolation on, sandboxed); all privileged work in the server or Electron main.

## 3. Architecture

pnpm-workspaces monorepo:

```
apps/
  desktop/        Electron main + preload (thin shell: windows, dialogs, spawns server)
  web/            React 19 + Vite renderer (the editor UI)
  server/         NestJS local service — REST + WebSocket on 127.0.0.1 (dynamic port)
packages/
  core/           Domain types, Zod schemas, timeline model + pure operations
  db/             better-sqlite3, migrations, repositories
  video/          ffprobe/ffmpeg wrappers, export filter-graph builder, job runner
  ai/             Whisper transcription (transformers.js), model cache manager
  ui/             Design tokens (CSS variables) + reusable React components
```

**Process model:** Electron main forks the NestJS server as a child Node process and passes the chosen port to the renderer via preload. The renderer talks HTTP/WS to `127.0.0.1:<port>`. Native modules (better-sqlite3) and heavy work (ffmpeg spawn, Whisper in a worker thread) live in the server process, so the Electron renderer/main stay clean and no Electron-specific native rebuilds are needed. In dev, `pnpm dev` runs server + Vite + Electron together.

**Data flow (export example):** renderer POSTs `/export` → server builds ffmpeg args from the timeline (pure function in `packages/video`) → spawns ffmpeg → parses `-progress` output → pushes progress over WS → renderer progress bar → done event with output path.

**Undo/redo:** command-pattern in the renderer store (Zustand). Each edit is a serializable command with `apply`/`invert`. Timeline saved to SQLite (debounced) as the document of record.

**Storage layout (user data dir):** `projects.db` (SQLite), `assets/` (thumbnails, waveforms), `models/` (Whisper cache), `exports/` default output.

## 4. Key specifications

### Database (SQLite, WAL mode)
- `projects(id, name, created_at, updated_at, settings_json)`
- `assets(id, project_id, kind, src_path, duration_ms, width, height, fps, codec_json, thumbnail_path, created_at)`
- `tracks(id, project_id, kind[video|audio|subtitle], name, sort_order, muted, locked)`
- `clips(id, track_id, asset_id NULL, start_ms, duration_ms, in_ms, text NULL, sort hint)` — subtitle items are clips with `text` and no asset.
- `jobs(id, project_id, type[transcribe|export], status, progress, payload_json, error, created_at, updated_at)`
- Migrations: numbered SQL files applied at server boot inside a transaction; `schema_version` pragma.

### Server API (REST + WS)
- `GET/POST/PATCH/DELETE /projects`, `GET /projects/:id/full` (project + tracks + clips + assets)
- `POST /projects/:id/assets` (register path → probe → thumbnail), `DELETE /assets/:id`
- `PUT /projects/:id/timeline` (bulk save of tracks+clips)
- `POST /projects/:id/transcribe` (assetId, model) → job; `POST /projects/:id/export` (settings) → job
- `POST /jobs/:id/cancel`; WS channel `jobs` pushes `{jobId, status, progress, result?}`
- Media served for preview via `GET /media/:assetId` with HTTP Range support.

### Timeline editor (renderer)
- Canvas-drawn track lanes + DOM overlay for interactions; time↔pixel via zoom scale.
- Tools: select/move (drag), trim (edge handles), split (S at playhead), delete, snap toggle.
- Zustand store: `project`, `timeline`, `selection`, `transport` (playhead, playing), `history` (undo/redo stacks).
- Preview maps playhead time → active video clip → `<video src=/media/:id>` seeked to `in_ms + (t - start_ms)`.

### AI subtitles
- `@huggingface/transformers` Whisper (`onnx-community/whisper-base`) running in a Node worker thread in the server; audio extracted to 16 kHz mono WAV by ffmpeg first.
- Model files cached under `models/`; presence check before download; job fails with a clear error when offline and model absent.
- Output: timestamped segments → subtitle clips on a subtitle track.

### Export
- Pure builder: `buildExportArgs(timeline, assets, settings) → string[]` (unit-tested).
- Video track → per-clip `trim+setpts` chains concatenated; audio likewise; gaps filled with black/silence; subtitle track → generated `.srt` → `subtitles=` burn-in filter; presets 1080p/720p, CRF-based.

### Design system (Cycle-1 breadth)
- Dark theme, CSS custom properties: color, spacing, radius, typography tokens in `packages/ui/tokens.css`.
- Components: Button, IconButton, Input, Select, Slider, Dialog, Toast, Panel, ProgressBar — used by all editor chrome.

## 5. Implementation rules
- TypeScript strict everywhere; ESLint + Prettier; Zod at every process boundary.
- No network calls except the model download path.
- Pure logic (timeline ops, ffmpeg arg builder) framework-free in `packages/core` / `packages/video` with Vitest coverage.
- Renderer: contextIsolation, sandbox, no nodeIntegration; preload exposes only `{serverPort, openFileDialog, showItemInFolder}`.

## 6. Acceptance criteria (Cycle 1 done =)
1. `pnpm i && pnpm dev` launches the Electron editor.
2. Create project → import an mp4 → asset shows thumbnail + metadata.
3. Drag asset to timeline; move/trim/split/delete clips; undo/redo all of it; state survives app restart.
4. Playhead preview shows correct frame region of the active clip.
5. "Auto subtitles" on an asset produces editable subtitle clips (offline after first model fetch).
6. Export produces a playable MP4 honoring trims/order with subtitles burned in; live progress; cancel works.
7. `pnpm check` (lint + typecheck + unit tests) passes; CI workflow file present.

## 7. Future extensions
See cycle decomposition in §1; additionally: GPU (CUDA) Whisper backend, waveform rendering, proxy media for smooth scrubbing, real-time WebCodecs compositor.
