# AI Metadata Generator

Generates publish-ready metadata — title, summary, hook, call to action, and keywords — from the project's transcripts. Stored in `projects.settings_json` under `metadata` (no schema change), so it travels with the project.

## Generation

`generateMetadata` (`@lfve/ai`): keywords come from TF scoring over the full transcript text with a stopword list (`extractKeywords`, top 10). Field text prefers the local LLM (`Xenova/flan-t5-small` via transformers.js, run in a worker thread like whisper) **only when the model is already cached** in `modelsDir` — a job never downloads a model. When the model is absent or fails, `heuristicMetadata` supplies deterministic values: title = leading sentence words + top keyword, summary = first sentence + the keyword-densest sentence, hook = first sentence, cta = keyword-templated line. The stored object records `source: 'llm' | 'heuristic'` and `generatedAt`.

## API

- `POST /projects/:id/analyze/metadata` `{fields?: ('title'|'summary'|'hook'|'cta')[]}` → `{jobId}` — regenerates everything, or only `fields` merged into the existing metadata (keywords/source/generatedAt always refresh). Errors if the project has no transcript yet.
- `PATCH /projects/:id/metadata` `{title?, summary?, hook?, cta?, keywords?}` → `Project` — manual edits, merged without clobbering other fields.
- Jobs are type `metadata`, retryable from the jobs history like the other analyses.

## UI

Metadata panel (left column): Generate/Regenerate-all button, one block per field with a per-field ↻ regenerate, click-to-edit values (Enter/blur saves via PATCH), keyword chips, and a source line ("Local LLM" vs "Heuristic (no local LLM cached)" + timestamp).

## Limitations / tech debt

- flan-t5-small output is rough; prompts are minimal and the transcript is truncated to ~2000 chars for the LLM path. A better local model slots in via `modelId`.
- There is no in-app way to pre-download the flan-t5 model yet; cache it out of band (or reuse a future model-manager UI) to unlock the LLM path.
- Keywords are unigram TF only — no phrases, no stemming.
