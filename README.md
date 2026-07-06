# LFVE — Local-First AI Video Editor

A desktop video editor where **everything runs on your machine**: editing, AI
inference, and rendering. No accounts, no cloud, no telemetry. The only network
access the app ever makes is a one-time download of an AI model the first time
you use a feature that needs it — after that it is fully offline.

Built as an Electron + React + NestJS monorepo with on-device inference via
ONNX Runtime / transformers.js and rendering via ffmpeg.

![LFVE editor — timeline, scene detection, chapters, highlights and preview](docs/assets/editor.png)

---

## Features

### Editing core

- **Projects** persisted in a local SQLite database — create, rename, reopen, delete
- **Media import** for video and audio: metadata via ffprobe, automatic thumbnails
- **Multi-track timeline** rendered on canvas: move, trim, split, ripple delete,
  snapping, zoom, and full undo/redo across every edit
- **Preview player** with styled, animated subtitle overlay
- **In-app guidance** — hover any control for a tip, and open the “?” on any
  panel for a step-by-step guide with real usage scenarios
- **Auto pop captions** — one click turns a transcript into short, punchy
  word-group captions with a smooth spring "pop" that renders in the export
- **Logo / watermark removal** — drag boxes over burned-in logos in the preview;
  ffmpeg `delogo` or blur cleans them on every clip of that footage at export
- **Export to MP4** (H.264/AAC) with captions burned in, live progress over
  WebSocket, cancellable and retryable like every other job
- **Social presets**: YouTube 16:9, TikTok 9:16, Facebook 1:1 at 720p / 1080p /
  **4K**, with Fill (center-crop) or Fit (letterbox) framing and a custom save
  location (native Save-As dialog in Electron)

![Export dialog — platform, quality and framing presets](docs/assets/export-dialog.png)

### AI toolkit

All analysis runs as background jobs on your machine and lands on the timeline
as editable markers, clips, or panels — nothing is applied without you seeing it
first. Each feature has a doc page in [`docs/features/`](docs/features):

| Feature | What it does | Doc |
| --- | --- | --- |
| **Silence detection** | Finds silent ranges with ffmpeg, overlays them on the timeline, and proposes a one-click ripple delete of all of them (undoable) | [silence-detection.md](docs/features/silence-detection.md) |
| **Scene detection** | Detects cuts, marks boundaries with thumbnails, supports manual split at the playhead | [scene-detection.md](docs/features/scene-detection.md) |
| **Highlight detection** | Scores windows by loudness, cut density, and speech; "keep only highlights" trims the timeline to the best moments | [highlight-detection.md](docs/features/highlight-detection.md) |
| **Transcript timeline** | On-device Whisper with word-level timestamps; editable transcript panel with click-to-seek, search & replace-all, and SRT/VTT/TXT export | [transcript-timeline.md](docs/features/transcript-timeline.md) |
| **Caption system** | Per-clip caption styles with presets (default, bold-pop, karaoke, minimal, banner), animated preview, and ASS export with karaoke timing | [caption-system.md](docs/features/caption-system.md) |
| **Auto chapters** | Generates chapters from scene boundaries and transcript pauses; editable panel plus YouTube-description export (`0:00 Title` lines) | [auto-chapters.md](docs/features/auto-chapters.md) |
| **Metadata generator** | Builds a title, summary, hook, call-to-action, and keywords from the transcript; per-field regenerate and manual editing | [ai-metadata.md](docs/features/ai-metadata.md) |

**Models.** Subtitles/transcripts use `onnx-community/whisper-base`
(CPU, quantized, via transformers.js), downloaded once on first use and cached
locally. The metadata generator optionally uses `Xenova/flan-t5-small` when it
is already cached — it never downloads a model mid-job and falls back to a
deterministic heuristic otherwise. Everything else (silence, scenes,
highlights, chapters) is pure signal processing with ffmpeg — no model needed.

---

## Requirements

- Linux or macOS
- **Node.js ≥ 22** and **pnpm ≥ 10**
- **ffmpeg / ffprobe** on `PATH` (`sudo apt install ffmpeg` / `brew install ffmpeg`)

## Quickstart

```bash
pnpm install
pnpm dev        # builds, then starts server + web + Electron
```

Import a video, edit on the timeline, run any AI analysis from the panels, and
export. `pnpm check` runs lint, typecheck, and the full test suite.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / pause |
| `S` | Split clip at playhead |
| `Delete` / `Backspace` | Delete selected clips |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / redo |
| `Ctrl` + mouse wheel | Zoom timeline |
| Double-click | Rename chapters/scenes, edit transcript segments (metadata fields are single-click) |

---

## Architecture

```
┌────────────────────────── Electron shell (apps/desktop) ──────────────────────────┐
│  BrowserWindow (sandboxed)                    spawns ──► NestJS server (Node)     │
│  ┌──────────────────────────────┐             ┌─────────────────────────────────┐ │
│  │ React editor (apps/web)      │  HTTP + WS  │ apps/server                     │ │
│  │ Zustand store, undo/redo     │ ◄─────────► │ REST: projects · assets · jobs  │ │
│  │ canvas timeline, preview,    │  127.0.0.1  │ markers · transcripts · analyze │ │
│  │ analysis & metadata panels   │             │ media streaming (Range)         │ │
│  └──────────────────────────────┘             │ SQLite (better-sqlite3)         │ │
│                                               │ ffmpeg/ffprobe · AI workers     │ │
│                                               └─────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────────────────┘
```

- The UI never touches the filesystem or spawns processes; everything goes
  through the local HTTP API. Long-running work (transcribe, analyze, export)
  runs as **jobs** with queued/running/done/error states, progress streaming
  over WebSocket, cancel, retry, and a per-project history.
- AI inference runs in **worker threads** so the server stays responsive.
- Analysis results are **markers** (silence/scene/highlight/chapter) in SQLite,
  keyed to assets or the timeline; transcripts are stored per (project, asset)
  with word-level timing.

### Monorepo layout

| Package | Purpose |
| --- | --- |
| `apps/desktop` | Electron shell: window, sandboxing, server lifecycle |
| `apps/server` | NestJS API: projects, assets, timeline, jobs, markers, transcripts, analysis, export |
| `apps/web` | React editor: Zustand store, command-based undo/redo, canvas timeline, panels |
| `packages/core` | Zod schemas and pure timeline operations (split, ripple, range mapping) |
| `packages/db` | SQLite migrations and repositories |
| `packages/video` | ffmpeg wrappers: probe, thumbnails, silence/scene/RMS analysis, SRT/VTT/ASS builders, export graph |
| `packages/ai` | Whisper transcription, highlight scoring, chapter generation, metadata generation, model cache |
| `packages/ui` | Design tokens and shared components |

### Data & privacy

All data lives in `~/.local/share/lfve` (override with `LFVE_DATA_DIR`):
`projects.db` (SQLite), `assets/` (thumbnails), `models/` (AI model cache),
`exports/` (rendered files). Imported media is referenced in place, never
copied or uploaded. Delete the directory and every trace of the app is gone.

### Local API

The server binds to `127.0.0.1` only. With the dev stack running, interactive
OpenAPI docs are served at [`http://127.0.0.1:5174/docs`](http://127.0.0.1:5174/docs).

---

## Development

| Command | What it does |
| --- | --- |
| `pnpm dev` | tsc watch + server + Vite + Electron |
| `pnpm check` | lint + typecheck + all tests |
| `pnpm test` | Vitest only (unit + server e2e) |
| `pnpm build` | compile all packages |
| `pnpm lint` / `pnpm format` | ESLint / Prettier |

- Unit tests live next to the code (`*.test.ts`); server e2e tests in
  `apps/server/test/` drive the real HTTP API against a temp database, with
  real ffmpeg runs on generated fixtures. No test downloads a model.
- Design docs, specs, and implementation plans live in
  [`docs/superpowers/`](docs/superpowers); one page per shipped feature in
  [`docs/features/`](docs/features).

## Roadmap

- Transitions, effects, and title cards
- Model manager UI (download/inspect models in-app) and GPU inference
- Real-time composited multi-track preview
- Settings, plugins, and automation
- Packaged installers

## Status

Active development. The editing core and the full AI toolkit above are
implemented and tested; the roadmap items are planned as subsequent cycles.
