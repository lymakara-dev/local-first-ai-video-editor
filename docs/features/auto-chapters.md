# Auto Chapter Generation

Generates timeline chapters from what the other analyses already know: scene boundaries and transcript pauses. Chapters are `chapter` markers — timeline-relative points with the title in `label`.

## Heuristic

`generateChapters` (`@lfve/ai`, pure): always a chapter at 0; candidates are transcript segment starts preceded by a pause ≥ 1.5s, plus segment starts within 500ms of a scene boundary (bare scene boundaries when there is no transcript). Chapters keep a minimum spacing (`minChapterMs`, default 30s) and cap at `maxChapters` (20). Titles are the first ≤6 words (≤40 chars) of the sentence at the boundary, else "Chapter n".

## API

- `POST /projects/:id/analyze/chapters` `{minChapterMs?, maxChapters?}` → `{jobId}` — replaces all chapter markers; scene markers are mapped from asset to timeline time through clips.
- `GET /projects/:id/chapters/export?format=txt|json` — `txt` is the YouTube description format (`0:00 Title` per line, `h:mm:ss` past an hour).
- Chapter markers use the shared marker CRUD (rename via PATCH label, delete, create).

## UI

Chapters panel (left column): Generate/Regenerate, list rows (click seeks, double-click renames, ✕ deletes), "Add chapter at playhead", txt/json export links. The timeline ruler shows an accent flag + truncated title at each chapter.

## Limitations / tech debt

- Titles are extractive (leading sentence words); the Feature 7 metadata generator could rewrite them with the local LLM later.
- Chapter times don't auto-shift when the timeline is ripple-edited after generation — regenerate after big edits.
