---
name: verify
description: Build, launch, and drive the LFVE app to verify changes end-to-end in a real browser session.
---

# Verifying LFVE changes at the UI surface

## Build + launch

The full dev stack is `pnpm dev` (tsc watch + server + vite + electron), but for
verification you only need server + web, and the web app runs fine in a plain
browser — `apps/web/src/api.ts` falls back to `127.0.0.1:5174` when `window.lfve`
is absent.

```bash
pnpm exec tsc -b tsconfig.build.json          # build dist/
LFVE_PORT=5174 node apps/server/dist/main.js  # server (background)
pnpm --filter @lfve/web exec vite --port 5173 # web (background)
```

- If ports 5173/5174 are already listening, the user's `pnpm dev` stack is up:
  reuse it. `tsc -b` output is picked up by the server's `node --watch` and
  Vite HMR, so freshly built changes go live without restarting anything.
- `LFVE_DATA_DIR=<tmpdir>` isolates the SQLite DB/assets when starting your own
  server. The shared dev stack uses `~/.local/share/lfve` — create a
  throwaway project there and DELETE it when done.

## Seeding state without models

Whisper/flan-t5 model downloads must never run during verification. Seed via API:

```bash
S=http://127.0.0.1:5174
ffmpeg -y -f lavfi -i sine=frequency=440:duration=2 /tmp/x.wav   # media fixture
PID=$(curl -s -X POST $S/projects -d '{"name":"Verify"}' -H 'Content-Type: application/json' | jq -r .id)
AID=$(curl -s -X POST $S/projects/$PID/assets -d "{\"srcPath\":\"/tmp/x.wav\"}" -H 'Content-Type: application/json' | jq -r .id)
# transcript upsert (import path — no ASR)
curl -s -X PATCH $S/projects/$PID/transcript/$AID -H 'Content-Type: application/json' \
  -d '{"segments":[{"startMs":0,"endMs":4000,"text":"..."}]}'
```

## Driving the UI

Open `http://localhost:5173` with chrome-devtools MCP. Snapshots give uid handles
for clicks/fills. Gotchas:

- **The default tab may be the user's live session.** chrome-devtools MCP can
  attach to the user's own Chrome — navigating, resizing, or clicking in an
  existing LFVE tab fights with them in real time (verified the hard way:
  closed the user's export dialog mid-edit). ALWAYS drive a fresh page created
  with `new_page` + `isolatedContext: "verify"` (own window, cookies, and
  localStorage — also gives clean persistence tests), and `close_page` it when
  done. Never reuse page 1.

- **Toasts vanish after 5s** and `wait_for` races them. To assert a toast fired,
  use `evaluate_script` with a `MutationObserver` on `.ui-toasts`, click the
  button inside the script, sleep ~4s, and return the captured texts.
- Job completion reaches the UI over WS (`/ws`); a single failed-handshake
  warning at page load is React StrictMode double-mount noise, not a bug.
- Analysis results land in panels after the job's WS `done` event triggers a
  store refresh — snapshot again rather than waiting for text.

## Cleanup

Delete any project you created on the shared stack:
`curl -X DELETE $S/projects/$PID`, then navigate the tab back to the picker.
