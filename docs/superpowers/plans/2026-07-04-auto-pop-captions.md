# Auto Smooth Pop Subtitle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A one-click "Pop captions" button that rebuilds an asset's subtitle track as short (2–4 word) pop-styled caption clips from its transcript, with the pop animation rendering as a real spring scale in the exported MP4.

**Architecture:** A pure `pop-captions.ts` module in `@lfve/core` chunks transcript words into short groups and builds non-overlapping subtitle clips with the `bold-pop` style baked in (browser-safe, no deps). A store action `autoPopCaptions` reads the loaded transcript words and replaces the subtitle track in one undoable edit, triggered by a button in the Transcript panel. `ass.ts` gains a two-stage spring-scale transform for the `pop` animation so it renders in export instead of degrading to a fade. Spec: `docs/superpowers/specs/2026-07-04-auto-pop-captions-design.md`.

**Tech Stack:** TypeScript ESM monorepo (pnpm), Zod schemas in `@lfve/core`, pure ASS builder in `@lfve/video`, React + Zustand web app, vitest.

## Global Constraints

- Node >= 22, pnpm workspace. Run all commands from the repo root: `/home/makara/Documents/Local-First AI Video Editor`.
- ESM everywhere: relative TS imports use the `.js` suffix (e.g. `from './pop-captions.js'`).
- `@lfve/core` must stay dependency-free at runtime (only `zod`), so the browser can import it. Do NOT import `@lfve/ai` from `@lfve/core` or from the web app.
- Tests: vitest, colocated `*.test.ts` in packages. Run one file with `pnpm vitest run <path>`.
- The web app has NO store/component unit-test harness (only `history.test.ts` / `ui-state.test.ts`); the gate for web-only tasks is `pnpm typecheck` + `pnpm lint`.
- Full gate: `pnpm check` (lint + typecheck + tests) must pass at the end.
- Commit style: conventional commits (`feat:`, `test:`, `docs:`). End every commit message with `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.
- Default pop group size is 3 words; default max gap is 700 ms. `MIN_SUBTITLE_MS` is 200 (mirrors `@lfve/ai`'s `segmentsToSubtitleClips`).

---

### Task 1: Core — `pop-captions.ts` (chunking, clip building, style)

**Files:**
- Create: `packages/core/src/pop-captions.ts`
- Create: `packages/core/src/pop-captions.test.ts`
- Modify: `packages/core/src/index.ts` (add `export * from './pop-captions.js';`)

**Interfaces:**
- Consumes: `Clip` type from `./schemas.js`; `CaptionStyle`, `CAPTION_PRESETS` from `./schemas.js`.
- Produces (used by Task 3):
  - `interface PopWord { startMs: number; endMs: number; text: string }`
  - `interface PopGroup { startMs: number; endMs: number; text: string }`
  - `interface PopGroupOptions { maxWords?: number; maxGapMs?: number }`
  - `wordsToPopGroups(words: PopWord[], opts?: PopGroupOptions): PopGroup[]`
  - `buildPopCaptionClips(groups: PopGroup[], trackId: string, styleJson: string): Clip[]`
  - `POP_CAPTION_STYLE: CaptionStyle` (equals `CAPTION_PRESETS['bold-pop']`)

- [ ] **Step 1: Write the failing test**

Create `packages/core/src/pop-captions.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  POP_CAPTION_STYLE,
  buildPopCaptionClips,
  wordsToPopGroups,
  type PopWord,
} from './pop-captions.js';

function w(startMs: number, endMs: number, text: string): PopWord {
  return { startMs, endMs, text };
}

describe('wordsToPopGroups', () => {
  it('splits into groups of at most maxWords (default 3)', () => {
    const words = [
      w(0, 100, 'one'), w(100, 200, 'two'), w(200, 300, 'three'),
      w(300, 400, 'four'), w(400, 500, 'five'),
    ];
    const groups = wordsToPopGroups(words);
    expect(groups.map((g) => g.text)).toEqual(['one two three', 'four five']);
    expect(groups[0]).toMatchObject({ startMs: 0, endMs: 300 });
    expect(groups[1]).toMatchObject({ startMs: 300, endMs: 500 });
  });

  it('starts a new group after a gap larger than maxGapMs', () => {
    const words = [w(0, 100, 'a'), w(1000, 1100, 'b')];
    const groups = wordsToPopGroups(words, { maxGapMs: 700 });
    expect(groups.map((g) => g.text)).toEqual(['a', 'b']);
  });

  it('ends a group on sentence-ending punctuation', () => {
    const words = [w(0, 100, 'Hi.'), w(150, 250, 'there')];
    const groups = wordsToPopGroups(words);
    expect(groups.map((g) => g.text)).toEqual(['Hi.', 'there']);
  });

  it('skips empty/whitespace words', () => {
    const words = [w(0, 100, 'a'), w(100, 200, '  '), w(200, 300, 'b')];
    const groups = wordsToPopGroups(words);
    expect(groups.map((g) => g.text)).toEqual(['a b']);
  });

  it('respects a custom maxWords', () => {
    const words = [w(0, 100, 'a'), w(100, 200, 'b'), w(200, 300, 'c')];
    const groups = wordsToPopGroups(words, { maxWords: 2 });
    expect(groups.map((g) => g.text)).toEqual(['a b', 'c']);
  });
});

describe('buildPopCaptionClips', () => {
  it('builds non-overlapping subtitle clips with the style baked in', () => {
    const groups = [
      { startMs: 0, endMs: 100, text: 'a' },      // short → extended to 200ms, then clamped to next start
      { startMs: 150, endMs: 900, text: 'b c' },
    ];
    const clips = buildPopCaptionClips(groups, 'sub1', '{"animation":"pop"}');
    expect(clips).toHaveLength(2);
    expect(clips[0]).toMatchObject({ trackId: 'sub1', assetId: null, startMs: 0, text: 'a', styleJson: '{"animation":"pop"}' });
    // clip 0 end clamped to next start (150) → duration 150
    expect(clips[0]!.durationMs).toBe(150);
    expect(clips[1]).toMatchObject({ startMs: 150, text: 'b c' });
    expect(clips[1]!.durationMs).toBe(750);
  });

  it('drops groups shorter than 50ms after clamping and empty text', () => {
    const groups = [
      { startMs: 0, endMs: 100, text: '   ' },       // empty → dropped
      { startMs: 100, endMs: 130, text: 'x' },        // extended to 200ms but next clamps it
      { startMs: 120, endMs: 500, text: 'y' },
    ];
    const clips = buildPopCaptionClips(groups, 'sub1', '{}');
    // 'x' clamped to next start 120 → duration 20 < 50 → dropped; only 'y' survives
    expect(clips.map((c) => c.text)).toEqual(['y']);
  });
});

describe('POP_CAPTION_STYLE', () => {
  it('is the bold-pop preset with the pop animation', () => {
    expect(POP_CAPTION_STYLE.animation).toBe('pop');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run packages/core/src/pop-captions.test.ts`
Expected: FAIL — cannot resolve `./pop-captions.js`.

- [ ] **Step 3: Implement**

Create `packages/core/src/pop-captions.ts`:

```ts
import type { CaptionStyle, Clip } from './schemas.js';
import { CAPTION_PRESETS } from './schemas.js';

export interface PopWord {
  startMs: number;
  endMs: number;
  text: string;
}

export interface PopGroup {
  startMs: number;
  endMs: number;
  text: string;
}

export interface PopGroupOptions {
  /** Max words per caption group. */
  maxWords?: number;
  /** Start a new group when the gap to the previous word exceeds this. */
  maxGapMs?: number;
}

/** The default style for auto pop captions: the bold-pop preset. */
export const POP_CAPTION_STYLE: CaptionStyle = CAPTION_PRESETS['bold-pop']!;

const MIN_SUBTITLE_MS = 200;

/**
 * Group consecutive words into short caption groups, breaking on a pause
 * longer than maxGapMs, on sentence-ending punctuation (.?!), or when the
 * group already holds maxWords words.
 */
export function wordsToPopGroups(words: PopWord[], opts: PopGroupOptions = {}): PopGroup[] {
  const maxWords = opts.maxWords ?? 3;
  const maxGapMs = opts.maxGapMs ?? 700;
  const groups: PopGroup[] = [];
  let cur: PopWord[] = [];

  const flush = () => {
    if (cur.length === 0) return;
    groups.push({
      startMs: cur[0]!.startMs,
      endMs: cur[cur.length - 1]!.endMs,
      text: cur.map((x) => x.text.trim()).join(' ').trim(),
    });
    cur = [];
  };

  for (const word of words) {
    if (word.text.trim().length === 0) continue;
    const prev = cur[cur.length - 1];
    if (prev && (word.startMs - prev.endMs > maxGapMs || cur.length >= maxWords)) {
      flush();
    }
    cur.push(word);
    if (/[.?!]$/.test(word.text.trim())) flush();
  }
  flush();
  return groups;
}

/**
 * Build non-overlapping subtitle clips from pop groups, each with the given
 * styleJson baked in. Empty groups are dropped; short ones are extended to a
 * readable minimum; overlapping ends are clamped to the next group's start.
 */
export function buildPopCaptionClips(
  groups: PopGroup[],
  trackId: string,
  styleJson: string,
): Clip[] {
  const sorted = groups
    .map((g) => ({ ...g, text: g.text.trim() }))
    .filter((g) => g.text.length > 0)
    .sort((a, b) => a.startMs - b.startMs);

  const clips: Clip[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const g = sorted[i]!;
    const startMs = Math.max(0, Math.round(g.startMs));
    let endMs = Math.max(Math.round(g.endMs), startMs + MIN_SUBTITLE_MS);
    const next = sorted[i + 1];
    if (next) endMs = Math.min(endMs, Math.round(next.startMs));
    const durationMs = endMs - startMs;
    if (durationMs < 50) continue;
    clips.push({
      id: crypto.randomUUID(),
      trackId,
      assetId: null,
      startMs,
      durationMs,
      inMs: 0,
      text: g.text,
      styleJson,
    });
  }
  return clips;
}
```

Add to `packages/core/src/index.ts`:

```ts
export * from './pop-captions.js';
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run packages/core/src/pop-captions.test.ts`
Expected: PASS (all cases). Also run `pnpm vitest run packages/core` to confirm no other core test broke.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/pop-captions.ts packages/core/src/pop-captions.test.ts packages/core/src/index.ts
git commit -m "feat(core): pop-captions — word grouping + clip building for auto pop subtitles

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: Video — real spring-scale `pop` in ASS export

**Files:**
- Modify: `packages/video/src/ass.ts` (the `eventText` function)
- Test: `packages/video/src/ass.test.ts` (add tests to the existing `describe('buildAss', ...)`)

**Interfaces:**
- Consumes: nothing new.
- Produces: `pop` events export a two-stage spring scale; `fade`/`scale`/`karaoke`/`word`/`line`/`none` unchanged.

- [ ] **Step 1: Write the failing tests**

Add to `packages/video/src/ass.test.ts`, inside `describe('buildAss', ...)`:

```ts
  it('renders the pop animation as a two-stage spring scale', () => {
    const ass = buildAss(
      [
        {
          startMs: 0,
          endMs: 1000,
          text: 'Boom',
          style: { ...DEFAULT_CAPTION_STYLE, animation: 'pop' as const },
        },
      ],
      res,
    );
    // overshoot to 110% then settle to 100%
    expect(ass).toContain('\\fscx55\\fscy55');
    expect(ass).toContain('\\t(0,110,\\fscx110\\fscy110)');
    expect(ass).toContain('\\t(110,190,\\fscx100\\fscy100)');
    expect(ass).toContain('Boom');
  });

  it('keeps fade and scale animations as a plain fade (no scale transform)', () => {
    const ass = buildAss(
      [
        { startMs: 0, endMs: 1000, text: 'f', style: { ...DEFAULT_CAPTION_STYLE, animation: 'fade' as const } },
        { startMs: 1000, endMs: 2000, text: 's', style: { ...DEFAULT_CAPTION_STYLE, animation: 'scale' as const } },
      ],
      res,
    );
    expect(ass).toContain('{\\fad(150,100)}f');
    expect(ass).toContain('{\\fad(150,100)}s');
    expect(ass).not.toContain('\\t(');
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run packages/video/src/ass.test.ts`
Expected: the pop test FAILS (currently pop emits `{\fad(150,100)}` with no `\t(`); the fade/scale test passes.

- [ ] **Step 3: Implement**

In `packages/video/src/ass.ts`, in `eventText`, replace this block:

```ts
  const base = escapeText(e.text);
  if (style.animation === 'fade' || style.animation === 'pop' || style.animation === 'scale') {
    return `{\\fad(150,100)}${base}`;
  }
  return base;
```

with:

```ts
  const base = escapeText(e.text);
  if (style.animation === 'pop') {
    // Spring scale-in: overshoot to 110% then settle to 100%, approximating
    // the preview's cubic-bezier(0.34, 1.56, 0.64, 1).
    return (
      `{\\fad(120,80)\\fscx55\\fscy55` +
      `\\t(0,110,\\fscx110\\fscy110)\\t(110,190,\\fscx100\\fscy100)}${base}`
    );
  }
  if (style.animation === 'fade' || style.animation === 'scale') {
    return `{\\fad(150,100)}${base}`;
  }
  return base;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run packages/video/src/ass.test.ts`
Expected: PASS — all new and pre-existing tests.

- [ ] **Step 5: Commit**

```bash
git add packages/video/src/ass.ts packages/video/src/ass.test.ts
git commit -m "feat(video): render pop caption animation as a real spring scale in ASS export

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: Web — `autoPopCaptions` store action

**Files:**
- Modify: `apps/web/src/store.ts`

**Interfaces:**
- Consumes: `wordsToPopGroups`, `buildPopCaptionClips`, `POP_CAPTION_STYLE` from `@lfve/core` (Task 1); existing `applyCommand`, `toast`, `transcripts`, `timeline`.
- Produces (used by Task 4): `autoPopCaptions(assetId: string): void` on `EditorState`.

The store has no unit-test harness; the gate is `pnpm typecheck` + `pnpm lint`.

- [ ] **Step 1: Extend the core imports in `apps/web/src/store.ts`**

The value import from `@lfve/core` is currently:

```ts
import {
  assetRangesToTimelineRanges,
  keepOnlyRanges,
  parseLogoRegion,
  rippleDeleteRanges,
} from '@lfve/core';
```

Change it to add the three pop-caption exports:

```ts
import {
  POP_CAPTION_STYLE,
  assetRangesToTimelineRanges,
  buildPopCaptionClips,
  keepOnlyRanges,
  parseLogoRegion,
  rippleDeleteRanges,
  wordsToPopGroups,
} from '@lfve/core';
```

- [ ] **Step 2: Declare the action in the `EditorState` interface**

After the line `renameMarker(id: string, label: string): Promise<void>;`, add:

```ts
  autoPopCaptions(assetId: string): void;
```

- [ ] **Step 3: Implement the action in the store object**

Add this implementation right after the `renameMarker` implementation (which ends with its closing `},`):

```ts
    /** Rebuild the subtitle track as short pop-styled caption clips from the
     *  asset's transcript words. One undo step. */
    autoPopCaptions(assetId) {
      const { transcripts, timeline } = get();
      const transcript = transcripts[assetId];
      if (!transcript) {
        get().toast('error', 'No transcript — run CC (transcribe) on this asset first');
        return;
      }
      const words = JSON.parse(transcript.wordsJson) as {
        startMs: number;
        endMs: number;
        text: string;
      }[];
      if (words.length === 0) {
        get().toast('error', 'No word timings in this transcript');
        return;
      }
      const subTrack = timeline.tracks.find((t) => t.kind === 'subtitle');
      if (!subTrack) {
        get().toast('error', 'No subtitle track in this project');
        return;
      }
      const groups = wordsToPopGroups(words);
      const clips = buildPopCaptionClips(groups, subTrack.id, JSON.stringify(POP_CAPTION_STYLE));
      if (clips.length === 0) {
        get().toast('info', 'No captions could be generated from this transcript');
        return;
      }
      const replaced = timeline.clips.filter((c) => c.trackId === subTrack.id).length;
      get().applyCommand('Pop captions', (t) => ({
        ...t,
        clips: [...t.clips.filter((c) => c.trackId !== subTrack.id), ...clips],
      }));
      get().setSelection([]);
      get().toast(
        'success',
        `Replaced ${replaced} caption${replaced === 1 ? '' : 's'} with ${clips.length} pop clips — Ctrl+Z to revert`,
      );
    },
```

- [ ] **Step 4: Verify with typecheck + lint**

Run: `pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/store.ts
git commit -m "feat(web): autoPopCaptions store action — rebuild subtitle track as pop clips

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Web — "Pop captions" button in the Transcript panel

**Files:**
- Modify: `apps/web/src/panels/TranscriptPanel.tsx`

**Interfaces:**
- Consumes: `autoPopCaptions` from the store (Task 3); existing `selected`, `transcript`, `words` locals in `TranscriptPanel`.
- Produces: a button that triggers `autoPopCaptions(selected.id)`.

The component has no unit-test harness; the gate is `pnpm typecheck` + `pnpm lint`, plus the Task 5 end-to-end verification.

- [ ] **Step 1: Add the store selector**

In `TranscriptPanel`, after the line `const replaceInTranscript = useEditor((s) => s.replaceInTranscript);`, add:

```ts
  const autoPopCaptions = useEditor((s) => s.autoPopCaptions);
```

- [ ] **Step 2: Render the button**

The `transcript &&` search form block currently starts with:

```tsx
        {transcript && (
          <form
            className="transcript__search"
```

Insert the button immediately before that `{transcript && (` line, so it appears above the find/replace form:

```tsx
        {transcript && words.length > 0 && (
          <Button
            variant="ghost"
            onClick={() => selected && autoPopCaptions(selected.id)}
            title="Rebuild the subtitle track as short, pop-animated caption groups"
          >
            ✨ Pop captions
          </Button>
        )}
```

`Button` is already imported from `@lfve/ui` at the top of the file, and `words` is already computed in the component.

- [ ] **Step 3: Verify with typecheck + lint**

Run: `pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/panels/TranscriptPanel.tsx
git commit -m "feat(web): Pop captions button in Transcript panel

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: Full gate, end-to-end verify, README

**Files:**
- Modify: `README.md` (one feature bullet)

**Interfaces:**
- Consumes: everything above.
- Produces: verified feature + updated docs.

- [ ] **Step 1: Run the full gate**

Run: `pnpm check`
Expected: lint, typecheck, and the entire test suite PASS.

- [ ] **Step 2: End-to-end verification in the real app**

Invoke the project's `verify` skill (it builds, launches, and drives LFVE in an isolated browser context). Because model downloads must never run during verification, seed a transcript with word timings via the API rather than running CC. Verify this flow:

1. Create a project, import a video fixture, and add a video clip to the timeline.
2. Upsert a transcript for the asset that includes `words` with timings (the transcript PATCH import path takes `{ segments, words }` — provide several words spanning a few seconds).
3. Open the Transcript panel, confirm the "✨ Pop captions" button appears, and click it.
4. Confirm the subtitle track now holds several short caption clips (a few words each), and a success toast fired.
5. Select one pop caption clip and confirm the Inspector shows the pop style; scrub the preview to see the pop animation.
6. Export the timeline. After the job completes, confirm the export succeeded, and confirm the generated `.ass` (or the export) reflects the pop scale — e.g. by asserting `buildAss` output contains `\t(` for a pop event, or that the export job finished without error.
7. Undo (Ctrl+Z) and confirm the previous subtitle clips return.

- [ ] **Step 3: README feature bullet**

In `README.md`, add one bullet to the top editing-features list (match the list's existing style), near the caption/preview entries:

```markdown
- **Auto pop captions** — one click turns a transcript into short, punchy
  word-group captions with a smooth spring "pop" that renders in the export
```

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "docs: README — auto pop captions feature

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```
