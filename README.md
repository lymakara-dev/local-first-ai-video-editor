# LFVE — Local-First AI Video Editor

A desktop video editor where **everything runs on your machine**: editing, AI
inference, and rendering. No accounts, no cloud, no telemetry. The only network
access ever made is a one-time download of the Whisper model the first time you
generate subtitles — after that the app is fully offline.

## Features (MVP vertical slice)

- Projects persisted in a local SQLite database
- Import video/audio (metadata via ffprobe, automatic thumbnails)
- Multi-track timeline: move, trim, split (`S`), delete, snapping, zoom, full undo/redo
- Clip preview player with subtitle overlay
- **AI auto-subtitles** — on-device Whisper (CPU, via ONNX) writes editable
  subtitle clips onto the subtitle track
- Export to MP4 (H.264/AAC) with subtitles burned in, live progress, cancellable

## Requirements

- Linux/macOS with **Node.js ≥ 22** and **pnpm ≥ 10**
- **ffmpeg / ffprobe** on `PATH` (`sudo apt install ffmpeg`)

## Quickstart

```bash
pnpm install
pnpm dev        # builds, starts server + web + Electron
```

`pnpm check` runs lint, typecheck, and the test suite.

## Architecture

```
┌────────────────────────── Electron shell (apps/desktop) ─────────────────────────┐
│  BrowserWindow (sandboxed)                    spawns ──► NestJS server (Node)    │
│  ┌──────────────────────────────┐             ┌────────────────────────────────┐ │
│  │ React editor (apps/web)      │  HTTP + WS  │ apps/server                    │ │
│  │ Zustand store, undo/redo     │ ◄─────────► │ REST /projects /assets /jobs   │ │
│  │ canvas timeline, preview     │  127.0.0.1  │ media streaming (Range)        │ │
│  └──────────────────────────────┘             │ SQLite (better-sqlite3)        │ │
│                                               │ ffmpeg/ffprobe · Whisper worker│ │
│                                               └────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────────────────────┘
```

Shared packages: `@lfve/core` (schemas + pure timeline ops), `@lfve/db`
(migrations/repositories), `@lfve/video` (ffmpeg wrappers + export graph
builder), `@lfve/ai` (Whisper transcription + model cache), `@lfve/ui`
(design tokens + components).

Data lives in `~/.local/share/lfve` (override with `LFVE_DATA_DIR`):
`projects.db`, `assets/` thumbnails, `models/` AI model cache, `exports/`.

## Development

| Command | What it does |
| --- | --- |
| `pnpm dev` | tsc watch + server + Vite + Electron |
| `pnpm check` | lint + typecheck + unit tests |
| `pnpm test` | Vitest only |
| `pnpm build` | compile all packages |

The spec and implementation plan live in `docs/superpowers/`.
