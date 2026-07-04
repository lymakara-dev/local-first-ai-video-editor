# Feature Help Tooltips & Panel Guides — Design Spec

**Goal:** Every feature in the LFVE editor is self-explanatory. Hovering a control
shows a rich, styled tooltip ("what it does + when to use it"), and each feature
panel exposes a "?" guide that walks through how to use the feature across its
real scenarios. All guidance copy lives in one central, testable module.

**Why:** Today the only in-app help is native `title=` attributes — short, plain,
truncated, and inconsistent. Features like Scenes, Highlights, Metadata, Silence
removal, Logo removal, and Pop captions have non-obvious prerequisites (e.g. "run
CC first") and multi-step flows that users can't discover.

## Scope

Two reusable UI primitives plus a central content map, wired into every feature
panel and the top toolbar.

**In scope (coverage):**

- Top toolbar: Undo, Redo, Toggle snapping, Toggle silence overlays, Toggle
  highlight overlays, Play/Pause, Toggle left/right panels, Export.
- Panels (each gets a `?` guide in its header + hover tooltips on its primary
  controls): Media Library, Scenes, Chapters, Highlights, Metadata, Transcript
  (incl. CC + Pop captions), Inspector / Caption editor, Silence dialog, Logo
  removal (Mark logo + overlay), Export dialog, Preview player.

**Out of scope:**

- No changes to feature behavior or the AI/export pipeline — help copy only.
- No new runtime dependencies (no Radix / Floating-UI). Dependency-free.
- No i18n/localization framework; English copy only, but centralized so a future
  i18n pass is a single-file swap.

## Architecture

Three pieces, cleanly separated:

1. **`<Tooltip>`** — a hover/focus card. Lives in `@lfve/ui`.
2. **`<HelpPopover>`** — the "?" guide launcher + floating card. Lives in `@lfve/ui`.
3. **`help-content.ts`** — a typed content map in `apps/web/src`. All copy here.

Panels import content from the map and render it through the two components. The
components know nothing about features; the content module knows nothing about
rendering. Either can change without touching the other.

### Component: `<Tooltip>`

```ts
interface TooltipProps {
  content: React.ReactNode;      // short: "what it does + when"
  placement?: 'top' | 'bottom' | 'left' | 'right'; // default 'top'
  children: React.ReactElement;  // the trigger (a button/control)
}
```

- Shows on `mouseenter` / `focusin` (keyboard-accessible), hides on
  `mouseleave` / `focusout` / `Escape`.
- Rendered through a React portal to `document.body` and positioned from the
  trigger's `getBoundingClientRect()`, so it is never clipped by the scrolling
  sidebar and never shifts layout. Flips placement if it would overflow the
  viewport.
- Sets `aria-describedby` on the trigger wiring to the tooltip node id.
- A small open delay (~150 ms) so it doesn't flicker while moving the mouse
  across a toolbar.
- Replaces the existing plain `title=` usages on wrapped controls (remove the
  native `title` to avoid a double tooltip).

### Component: `<HelpPopover>`

```ts
interface HelpGuide {
  title: string;
  steps: string[];       // ordered "how to use"
  scenarios: { name: string; how: string }[]; // concrete situations
  note?: string;         // optional caveat / prerequisite
}
interface HelpPopoverProps { guide: HelpGuide; }
```

- Renders a `?` `IconButton` (reuses the existing `IconButton`).
- Click toggles a floating card (portaled, positioned like the tooltip) showing:
  the title, a numbered **How to use** list, a **When to use it** scenario list,
  and the optional note.
- Closes on click-away, `Escape`, or a second click on the `?`.
- Focus moves into the card on open and returns to the `?` on close;
  `role="dialog"` + `aria-label={guide.title}`.

### Content module: `help-content.ts`

```ts
export interface FeatureHelp {
  tip: string;        // one/two-line hover copy for the panel's headline control
  guide: HelpGuide;   // the "?" walkthrough
}
export interface ControlTips { [controlKey: string]: string } // per-control hover copy

export const featureHelp: Record<FeatureKey, FeatureHelp> = { /* ... */ };
export const controlTips: Record<string, string> = { /* toolbar + misc controls */ };
```

- `FeatureKey` is a string-literal union of every covered feature
  (`'media' | 'scenes' | 'chapters' | 'highlights' | 'metadata' | 'transcript' |
  'captions' | 'silence' | 'logo' | 'export' | 'preview'`).
- One place to read/review/edit all guidance. Copy is authored from each panel's
  actual behavior (prerequisites, buttons, outputs).

### Representative content (authored during implementation)

- **Transcript / CC**: tip "Generate on-device subtitles from speech (Whisper)."
  Guide steps: select asset → click CC → wait for the job → words + segments
  appear. Scenarios: "Just need captions" (CC then export), "Punchy social
  captions" (CC then ✨ Pop captions), "Fix a mis-hear" (edit inline / find &
  replace). Note: first CC downloads the model.
- **Pop captions**: tip "Rebuild subtitles as short 2–3 word pop clips." Note:
  requires a transcript with word timings — run CC first (this documents exactly
  why the button is hidden until then).
- **Export**: tip "Render the timeline to MP4 with captions burned in." Scenarios:
  "TikTok/Reels 9:16", "YouTube 16:9", "4K master", "re-export after edits".
- **Silence / Scenes / Highlights / Metadata / Logo**: analogous tip + steps +
  2–4 scenarios each, including their prerequisites.

## Styling

- Tokens from `@lfve/ui/tokens.css`; card uses the existing surface/border/shadow
  variables so light/dark themes work automatically. New rules in `ui.css`
  scoped under `.ui-tooltip` / `.ui-help-popover`.

## Testing

The repo has **no component-test harness** (no jsdom / testing-library) and the
"no new deps" constraint keeps it that way. So `Tooltip` / `HelpPopover` behavior
is verified live, and the testable surface is pure logic:

- **Content map test** (`help-content.test.ts`, vitest, `apps/web`): every
  `FeatureKey` has non-empty `tip`, `guide.title`, ≥1 `steps`, ≥1 `scenarios`;
  every scenario has non-empty `name`/`how`; `controlTips` values non-empty. This
  guarantees coverage stays complete as keys are added — the main regression risk.
- **Placement helper test** (optional): if the portal positioning logic is
  extracted into a pure `computePlacement(rect, size, viewport)` function, unit
  test its flip-on-overflow behavior. Keeps the DOM-coupled component thin.
- **Gate:** `pnpm check` (lint + typecheck + tests). UI wiring is covered by
  typecheck + lint, matching how the rest of the web app is gated.
- **Live verification:** the `verify` skill — open a project, hover a few controls
  to confirm tooltips render and are readable in light/dark, open 2–3 panel `?`
  guides, confirm keyboard focus + Escape work, confirm no layout shift/clipping
  in the scrolling sidebar.

## Constraints (from repo conventions)

- ESM: relative TS imports use `.js` suffix.
- `@lfve/ui` stays dependency-light (React only); no new deps anywhere.
- Conventional commits; end messages with
  `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
