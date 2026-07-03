# Transcript Timeline

Word-level transcripts persisted per asset, browsable and editable in the UI, exportable as SRT/VTT/TXT.

## How it works

- The Whisper worker now requests `return_timestamps: 'word'`. Words are grouped into subtitle-sized segments by the pure `wordsToSegments` (`@lfve/ai`): split on sentence-ending punctuation, pauses > 800ms, or ~80 chars. If a model only yields chunk timestamps, chunks become segments and words stay empty.
- The transcribe job persists the transcript (segments + words JSON) via `TranscriptRepo` (migration 003, one row per project+asset, UNIQUE + upsert) **and** still writes subtitle clips to the subtitle track.
- Transcript times are asset-relative; the UI maps them through clips playing the asset when seeking.

## API

- `GET /projects/:id/transcript/:assetId` → `{segmentsJson, wordsJson, language, …}` (404 before first transcription)
- `PATCH /projects/:id/transcript/:assetId` `{language?, segments?, words?}` — **upsert**, so it doubles as the transcript import path
- `GET /projects/:id/transcript/:assetId/export?format=srt|vtt|txt` — download (`segmentsToSrt/Vtt/Txt` in `@lfve/video`)

## UI

Transcript panel (right column): per-asset selector, srt/vtt/txt export links, find + replace-all, segments with clickable timestamps and words (seek), double-click to edit a segment inline. Edits and replace-all update the transcript and sync matching subtitle clips as one undoable command.

## Limitations / tech debt

- Segment edits sync to subtitle clips matched by identical start time + text; clips the user has re-timed keep their old text.
- Language detection is not surfaced (whisper pipeline runs `task: transcribe`; `language` column stays null until set via PATCH).
