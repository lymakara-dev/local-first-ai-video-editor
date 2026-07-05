# Feature Help Tooltips & Panel Guides Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every editor control shows a rich hover/focus tooltip ("what it does + when"), and every feature panel/dialog exposes a "?" guide with step-by-step how-to and real scenarios, with all copy centralized in one testable module.

**Architecture:** Two dependency-free components in `@lfve/ui` — `<Tooltip>` (hover/focus card) and `<HelpPopover>` (the "?" guide) — both portal-positioned via a pure `computePlacement` helper so they never clip in the scrolling sidebar. A central `apps/web/src/help-content.ts` map holds all guidance; panels/toolbar read from it and render through the two components. A tiny `Dialog` extension (`titleActions`) lets the Export/Silence dialogs host a "?".

**Tech Stack:** TypeScript ESM monorepo (pnpm), React 19, `@lfve/ui` (React-only, no deps), vitest. Web app served by Vite; `@lfve/ui`/`@lfve/core` consumed as built `dist/`.

## Global Constraints

- Node >= 22, pnpm workspace. Run all commands from repo root: `/home/makara/Documents/Local-First AI Video Editor`.
- ESM everywhere: relative TS imports use the `.js` suffix (e.g. `from './placement.js'`).
- **No new runtime or dev dependencies anywhere.** `@lfve/ui` stays React-only. Use `react-dom`'s `createPortal` (already available via React 19) — no Radix/Floating-UI.
- No component-test harness exists (no jsdom/testing-library) and none is added. Only pure-logic vitest tests; component behavior is verified live.
- The web app's gate for UI-only changes is `pnpm typecheck` + `pnpm lint`. Full gate: `pnpm check` (lint + typecheck + tests) must pass at the end.
- After building `@lfve/ui`/`@lfve/core` changes, the running dev stack picks them up; for local test runs use `pnpm exec tsc -b tsconfig.build.json` before driving the UI.
- Conventional commits (`feat:`, `test:`, `docs:`). End every commit message with `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
- Styling uses existing tokens from `packages/ui/src/tokens.css`; new rules go in `packages/ui/src/ui.css` under `.ui-tooltip*` / `.ui-help*` and must work in light and dark themes.

---

### Task 1: `computePlacement` pure positioning helper

**Files:**
- Create: `packages/ui/src/placement.ts`
- Create: `packages/ui/src/placement.test.ts`

**Interfaces:**
- Produces (used by Tasks 2 & 3):
  - `type Placement = 'top' | 'bottom' | 'left' | 'right'`
  - `interface Rect { top: number; left: number; width: number; height: number }`
  - `interface Size { width: number; height: number }`
  - `interface Viewport { width: number; height: number }`
  - `interface Positioned { left: number; top: number; placement: Placement }`
  - `computePlacement(trigger: Rect, content: Size, viewport: Viewport, preferred?: Placement): Positioned` — returns viewport-relative (for `position: fixed`) coords, flipping to the opposite side if the preferred side would overflow, clamping into the viewport as a last resort. `GAP = 8`.

- [ ] **Step 1: Write the failing test**

Create `packages/ui/src/placement.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { computePlacement } from './placement.js';

const vp = { width: 1000, height: 800 };

describe('computePlacement', () => {
  it('places above the trigger when preferred=top has room', () => {
    const trigger = { top: 400, left: 400, width: 40, height: 20 };
    const p = computePlacement(trigger, { width: 200, height: 100 }, vp, 'top');
    expect(p.placement).toBe('top');
    // bottom of card sits GAP(8) above the trigger top
    expect(p.top).toBe(400 - 100 - 8);
  });

  it('flips to bottom when there is no room above', () => {
    const trigger = { top: 10, left: 400, width: 40, height: 20 };
    const p = computePlacement(trigger, { width: 200, height: 100 }, vp, 'top');
    expect(p.placement).toBe('bottom');
    expect(p.top).toBe(10 + 20 + 8);
  });

  it('clamps horizontally so the card stays in the viewport', () => {
    const trigger = { top: 400, left: 980, width: 40, height: 20 };
    const p = computePlacement(trigger, { width: 200, height: 100 }, vp, 'top');
    expect(p.left).toBeGreaterThanOrEqual(8);
    expect(p.left).toBeLessThanOrEqual(vp.width - 200 - 8);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run packages/ui/src/placement.test.ts`
Expected: FAIL — cannot resolve `./placement.js`.

- [ ] **Step 3: Implement**

Create `packages/ui/src/placement.ts`:

```ts
export type Placement = 'top' | 'bottom' | 'left' | 'right';
export interface Rect { top: number; left: number; width: number; height: number }
export interface Size { width: number; height: number }
export interface Viewport { width: number; height: number }
export interface Positioned { left: number; top: number; placement: Placement }

const GAP = 8;

const opposite = (p: Placement): Placement =>
  p === 'top' ? 'bottom' : p === 'bottom' ? 'top' : p === 'left' ? 'right' : 'left';

const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, hi < lo ? lo : v));

function place(t: Rect, c: Size, p: Placement): { left: number; top: number } {
  switch (p) {
    case 'top':
      return { left: t.left + t.width / 2 - c.width / 2, top: t.top - c.height - GAP };
    case 'bottom':
      return { left: t.left + t.width / 2 - c.width / 2, top: t.top + t.height + GAP };
    case 'left':
      return { left: t.left - c.width - GAP, top: t.top + t.height / 2 - c.height / 2 };
    case 'right':
      return { left: t.left + t.width + GAP, top: t.top + t.height / 2 - c.height / 2 };
  }
}

function fits(pos: { left: number; top: number }, c: Size, vp: Viewport): boolean {
  return (
    pos.left >= GAP &&
    pos.top >= GAP &&
    pos.left + c.width <= vp.width - GAP &&
    pos.top + c.height <= vp.height - GAP
  );
}

export function computePlacement(
  trigger: Rect,
  content: Size,
  viewport: Viewport,
  preferred: Placement = 'top',
): Positioned {
  for (const p of [preferred, opposite(preferred), 'top', 'bottom', 'left', 'right'] as Placement[]) {
    const pos = place(trigger, content, p);
    // Accept a side that fits on its primary axis; clamp the cross axis.
    const primaryOk =
      p === 'top' || p === 'bottom'
        ? pos.top >= GAP && pos.top + content.height <= viewport.height - GAP
        : pos.left >= GAP && pos.left + content.width <= viewport.width - GAP;
    if (primaryOk || fits(pos, content, viewport)) {
      return {
        left: clamp(pos.left, GAP, viewport.width - content.width - GAP),
        top: clamp(pos.top, GAP, viewport.height - content.height - GAP),
        placement: p,
      };
    }
  }
  const pos = place(trigger, content, preferred);
  return {
    left: clamp(pos.left, GAP, viewport.width - content.width - GAP),
    top: clamp(pos.top, GAP, viewport.height - content.height - GAP),
    placement: preferred,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run packages/ui/src/placement.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/ui/src/placement.ts packages/ui/src/placement.test.ts
git commit -m "feat(ui): computePlacement helper for tooltip/popover positioning

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: `<Tooltip>` component

**Files:**
- Create: `packages/ui/src/tooltip.tsx`
- Modify: `packages/ui/src/index.tsx` (add `export * from './tooltip.js';`)
- Modify: `packages/ui/src/ui.css` (append `.ui-tooltip*` rules)

**Interfaces:**
- Consumes: `computePlacement`, `Placement` from `./placement.js` (Task 1).
- Produces (used by Tasks 6–9):
  - `interface TooltipProps { content: React.ReactNode; placement?: Placement; children: React.ReactElement }`
  - `function Tooltip(props: TooltipProps): JSX.Element`

No unit test (no component harness); gate is typecheck + lint + live verify (Task 10).

- [ ] **Step 1: Implement the component**

Create `packages/ui/src/tooltip.tsx`:

```tsx
import { useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { computePlacement, type Placement } from './placement.js';

export interface TooltipProps {
  content: ReactNode;
  placement?: Placement;
  children: ReactElement;
}

// Estimated max card size; CSS caps the real width and wraps text.
const CARD = { width: 260, height: 96 };

export function Tooltip({ content, placement = 'top', children }: TooltipProps) {
  const id = useId();
  const triggerRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const show = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = triggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const p = computePlacement(
        { top: r.top, left: r.left, width: r.width, height: r.height },
        CARD,
        { width: window.innerWidth, height: window.innerHeight },
        placement,
      );
      setPos({ left: p.left, top: p.top });
    }, 150);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setPos(null);
  };

  return (
    <span
      ref={triggerRef}
      className="ui-tooltip-trigger"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(e) => {
        if (e.key === 'Escape') hide();
      }}
      aria-describedby={pos ? id : undefined}
    >
      {children}
      {pos &&
        createPortal(
          <span role="tooltip" id={id} className="ui-tooltip" style={{ left: pos.left, top: pos.top }}>
            {content}
          </span>,
          document.body,
        )}
    </span>
  );
}
```

- [ ] **Step 2: Export it**

Edit `packages/ui/src/index.tsx` to:

```tsx
export * from './components.js';
export * from './placement.js';
export * from './tooltip.js';
export * from './help-popover.js';
```

(The `help-popover.js` line is added now so index is final; Task 3 creates that file. If you run typecheck before Task 3, temporarily omit that line.)

- [ ] **Step 3: Add styles**

Append to `packages/ui/src/ui.css`:

```css
.ui-tooltip-trigger {
  display: inline-flex;
}
.ui-tooltip {
  position: fixed;
  z-index: 1000;
  max-width: 260px;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--text);
  background: var(--surface-2, var(--surface));
  border: 1px solid var(--border);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
  pointer-events: none;
}
```

- [ ] **Step 4: Verify with build + typecheck + lint**

Run: `pnpm exec tsc -b tsconfig.build.json && pnpm typecheck && pnpm lint`
Expected: PASS. (If Task 3 not done yet and you added the `help-popover` export, expect a resolve error — do Task 3 next.)

- [ ] **Step 5: Commit**

```bash
git add packages/ui/src/tooltip.tsx packages/ui/src/index.tsx packages/ui/src/ui.css
git commit -m "feat(ui): Tooltip component — portal-positioned hover/focus card

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: `<HelpPopover>` component + `HelpGuide` type

**Files:**
- Create: `packages/ui/src/help-popover.tsx`
- Modify: `packages/ui/src/ui.css` (append `.ui-help*` rules)

**Interfaces:**
- Consumes: `computePlacement` from `./placement.js` (Task 1).
- Produces (used by Tasks 5–9):
  - `interface HelpGuide { title: string; steps: string[]; scenarios: { name: string; how: string }[]; note?: string }`
  - `function HelpPopover(props: { guide: HelpGuide }): JSX.Element`

- [ ] **Step 1: Implement the component**

Create `packages/ui/src/help-popover.tsx`:

```tsx
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { computePlacement } from './placement.js';

export interface HelpGuide {
  title: string;
  steps: string[];
  scenarios: { name: string; how: string }[];
  note?: string;
}

const CARD = { width: 320, height: 320 };

export function HelpPopover({ guide }: { guide: HelpGuide }) {
  const id = useId();
  const btnRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const open = pos !== null;

  const toggle = () => {
    if (open) return setPos(null);
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const p = computePlacement(
      { top: r.top, left: r.left, width: r.width, height: r.height },
      CARD,
      { width: window.innerWidth, height: window.innerHeight },
      'bottom',
    );
    setPos({ left: p.left, top: p.top });
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!cardRef.current?.contains(t) && !btnRef.current?.contains(t)) setPos(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPos(null);
        btnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    cardRef.current?.focus();
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`ui-iconbtn ui-help-btn${open ? ' ui-iconbtn--active' : ''}`}
        aria-label={`Help: ${guide.title}`}
        aria-expanded={open}
        onClick={toggle}
      >
        ?
      </button>
      {open &&
        createPortal(
          <div
            ref={cardRef}
            id={id}
            role="dialog"
            aria-label={guide.title}
            tabIndex={-1}
            className="ui-help-card"
            style={{ left: pos.left, top: pos.top }}
          >
            <h3 className="ui-help-card__title">{guide.title}</h3>
            <p className="ui-help-card__label">How to use</p>
            <ol className="ui-help-card__steps">
              {guide.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
            <p className="ui-help-card__label">When to use it</p>
            <ul className="ui-help-card__scenarios">
              {guide.scenarios.map((sc, i) => (
                <li key={i}>
                  <strong>{sc.name}:</strong> {sc.how}
                </li>
              ))}
            </ul>
            {guide.note && <p className="ui-help-card__note">{guide.note}</p>}
          </div>,
          document.body,
        )}
    </>
  );
}
```

- [ ] **Step 2: Add styles**

Append to `packages/ui/src/ui.css`:

```css
.ui-help-btn {
  width: 20px;
  height: 20px;
  padding: 0;
  font-weight: 700;
  line-height: 1;
}
.ui-help-card {
  position: fixed;
  z-index: 1001;
  width: 320px;
  max-height: 70vh;
  overflow-y: auto;
  padding: 14px 16px;
  border-radius: 8px;
  color: var(--text);
  background: var(--surface-2, var(--surface));
  border: 1px solid var(--border);
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.35);
}
.ui-help-card__title {
  margin: 0 0 8px;
  font-size: 14px;
}
.ui-help-card__label {
  margin: 10px 0 4px;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  opacity: 0.7;
}
.ui-help-card__steps,
.ui-help-card__scenarios {
  margin: 0;
  padding-left: 18px;
  font-size: 12px;
  line-height: 1.5;
}
.ui-help-card__note {
  margin: 10px 0 0;
  font-size: 11px;
  opacity: 0.8;
  font-style: italic;
}
```

- [ ] **Step 3: Verify with build + typecheck + lint**

Run: `pnpm exec tsc -b tsconfig.build.json && pnpm typecheck && pnpm lint`
Expected: PASS (index.tsx from Task 2 now resolves `./help-popover.js`).

- [ ] **Step 4: Commit**

```bash
git add packages/ui/src/help-popover.tsx packages/ui/src/ui.css
git commit -m "feat(ui): HelpPopover component — the '?' feature guide

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: `Dialog` `titleActions` slot (for Export/Silence "?")

**Files:**
- Modify: `packages/ui/src/components.tsx` (the `Dialog` function)

**Interfaces:**
- Produces: `Dialog` gains optional `titleActions?: ReactNode` rendered beside the title; all existing usages keep working (prop is optional).

- [ ] **Step 1: Implement**

In `packages/ui/src/components.tsx`, change the `Dialog` signature and title row. Replace:

```tsx
export function Dialog({
  open,
  title,
  children,
  actions,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  actions: ReactNode;
  onClose: () => void;
}) {
```

with:

```tsx
export function Dialog({
  open,
  title,
  titleActions,
  children,
  actions,
  onClose,
}: {
  open: boolean;
  title: string;
  titleActions?: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  onClose: () => void;
}) {
```

and replace:

```tsx
      <h2 className="ui-dialog__title">{title}</h2>
```

with:

```tsx
      <div className="ui-dialog__titlerow">
        <h2 className="ui-dialog__title">{title}</h2>
        {titleActions}
      </div>
```

- [ ] **Step 2: Add a style for the title row**

Append to `packages/ui/src/ui.css`:

```css
.ui-dialog__titlerow {
  display: flex;
  align-items: center;
  gap: 8px;
}
```

- [ ] **Step 3: Verify with build + typecheck + lint**

Run: `pnpm exec tsc -b tsconfig.build.json && pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add packages/ui/src/components.tsx packages/ui/src/ui.css
git commit -m "feat(ui): Dialog titleActions slot for inline help

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: Central `help-content.ts` map + completeness test

**Files:**
- Create: `apps/web/src/help-content.ts`
- Create: `apps/web/src/help-content.test.ts`

**Interfaces:**
- Consumes: `HelpGuide` from `@lfve/ui` (Task 3).
- Produces (used by Tasks 6–9):
  - `type FeatureKey = 'media' | 'scenes' | 'chapters' | 'highlights' | 'metadata' | 'transcript' | 'captions' | 'silence' | 'logo' | 'export' | 'preview'`
  - `interface FeatureHelp { tip: string; guide: HelpGuide }`
  - `const featureHelp: Record<FeatureKey, FeatureHelp>`
  - `const controlTips: Record<string, string>`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/help-content.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { featureHelp, controlTips, type FeatureKey } from './help-content.js';

const KEYS: FeatureKey[] = [
  'media', 'scenes', 'chapters', 'highlights', 'metadata',
  'transcript', 'captions', 'silence', 'logo', 'export', 'preview',
];

describe('featureHelp', () => {
  it('has complete, non-empty content for every feature', () => {
    for (const key of KEYS) {
      const f = featureHelp[key];
      expect(f, key).toBeDefined();
      expect(f.tip.trim().length, `${key}.tip`).toBeGreaterThan(0);
      expect(f.guide.title.trim().length, `${key}.title`).toBeGreaterThan(0);
      expect(f.guide.steps.length, `${key}.steps`).toBeGreaterThan(0);
      expect(f.guide.scenarios.length, `${key}.scenarios`).toBeGreaterThan(0);
      for (const s of f.guide.steps) expect(s.trim().length, `${key} step`).toBeGreaterThan(0);
      for (const sc of f.guide.scenarios) {
        expect(sc.name.trim().length, `${key} scenario name`).toBeGreaterThan(0);
        expect(sc.how.trim().length, `${key} scenario how`).toBeGreaterThan(0);
      }
    }
  });

  it('exposes exactly the expected feature keys', () => {
    expect(Object.keys(featureHelp).sort()).toEqual([...KEYS].sort());
  });
});

describe('controlTips', () => {
  it('has non-empty text for every control and includes the core toolbar controls', () => {
    for (const [k, v] of Object.entries(controlTips)) {
      expect(v.trim().length, k).toBeGreaterThan(0);
    }
    for (const k of ['undo', 'redo', 'play', 'export', 'cc', 'popCaptions', 'markLogo']) {
      expect(controlTips[k], k).toBeDefined();
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run apps/web/src/help-content.test.ts`
Expected: FAIL — cannot resolve `./help-content.js`.

- [ ] **Step 3: Implement the content**

Create `apps/web/src/help-content.ts`:

```ts
import type { HelpGuide } from '@lfve/ui';

export type FeatureKey =
  | 'media'
  | 'scenes'
  | 'chapters'
  | 'highlights'
  | 'metadata'
  | 'transcript'
  | 'captions'
  | 'silence'
  | 'logo'
  | 'export'
  | 'preview';

export interface FeatureHelp {
  tip: string;
  guide: HelpGuide;
}

export const featureHelp: Record<FeatureKey, FeatureHelp> = {
  media: {
    tip: 'Import and manage source video/audio; drag clips onto the timeline.',
    guide: {
      title: 'Media Library',
      steps: [
        'Paste an absolute file path in the import box and press Enter to add an asset.',
        'Drag an asset onto a timeline track to place a clip.',
        'Use the row buttons to transcribe (CC) or scan for silence directly.',
      ],
      scenarios: [
        { name: 'Add footage', how: 'Paste the file’s absolute path and press Enter.' },
        { name: 'Analyze once, reuse everywhere', how: 'Run CC or Silence on the asset — results attach to every clip of that footage.' },
      ],
      note: 'Files stay on disk; LFVE references them by path (local-first).',
    },
  },
  scenes: {
    tip: 'Auto-detect hard cuts and scene boundaries in an asset.',
    guide: {
      title: 'Scene detection',
      steps: [
        'Select the asset and click Detect to run scene detection.',
        'Boundaries appear as markers with thumbnails on the ruler.',
        'Use “Split scene at playhead” to cut the clip at the current time.',
      ],
      scenarios: [
        { name: 'Chapter a long video', how: 'Detect scenes, then generate chapters — they seed from scene boundaries.' },
        { name: 'Trim to one shot', how: 'Detect, move the playhead to a boundary, and split.' },
      ],
      note: 'Detection reads the video, so give it a moment on long files.',
    },
  },
  chapters: {
    tip: 'Generate chapter markers from scenes and transcript pauses.',
    guide: {
      title: 'Chapters',
      steps: [
        'Click Generate to create chapters from scene cuts and speech pauses.',
        'Click a chapter title to edit it; add one at the playhead with “+ Add chapter”.',
        'Export the chapter list from the chapters menu.',
      ],
      scenarios: [
        { name: 'YouTube chapters', how: 'Generate, tidy the titles, then export the list.' },
        { name: 'Manual chapter', how: 'Move the playhead and click “+ Add chapter at playhead”.' },
      ],
      note: 'Better results after running CC and scene detection first.',
    },
  },
  highlights: {
    tip: 'Find likely highlight moments from loudness, cuts and speech.',
    guide: {
      title: 'Highlights',
      steps: [
        'Click Detect to score the timeline for highlight-worthy moments.',
        'Toggle the highlight overlay to see the ranked ranges on the timeline.',
        'Jump to a highlight and trim a short clip around it.',
      ],
      scenarios: [
        { name: 'Make a shorts reel', how: 'Detect highlights, then trim clips around the top-ranked ranges.' },
        { name: 'Skim a long recording', how: 'Detect, then use the overlay to spot the active parts.' },
      ],
      note: 'Uses audio loudness and cuts; works best with clear speech.',
    },
  },
  metadata: {
    tip: 'Generate a title, description and keywords from the transcript.',
    guide: {
      title: 'Metadata',
      steps: [
        'Transcribe the asset first (CC), then click Generate.',
        'Click any field to edit it inline.',
        'Copy the title, description or keywords into your upload.',
      ],
      scenarios: [
        { name: 'Draft a description', how: 'Run CC, Generate, then tweak the wording.' },
        { name: 'Get tags/keywords', how: 'Generate and copy the keyword list.' },
      ],
      note: 'Requires a transcript — run CC first.',
    },
  },
  transcript: {
    tip: 'On-device speech-to-text (Whisper) — the basis for captions and metadata.',
    guide: {
      title: 'Transcript & captions',
      steps: [
        'Select an asset and click CC to transcribe on-device.',
        'Words and segments appear here; click a timestamp to seek.',
        'Use Find & replace to fix mis-hears; “✨ Pop captions” to build punchy captions.',
      ],
      scenarios: [
        { name: 'Burn-in captions', how: 'CC, then export — subtitle clips render on the video.' },
        { name: 'Punchy social captions', how: 'CC, then click “✨ Pop captions” to rebuild the track as 2–3 word pops.' },
        { name: 'Fix a wrong word', how: 'Edit the segment inline, or use Find & replace.' },
      ],
      note: 'First CC downloads the Whisper model.',
    },
  },
  captions: {
    tip: 'Style a subtitle clip — preset, animation, position and colors.',
    guide: {
      title: 'Caption style',
      steps: [
        'Select a subtitle clip on the timeline to open its style here.',
        'Pick a preset (default, bold-pop, karaoke, minimal, banner) or tweak fields.',
        'Choose an animation (fade, pop, karaoke…) — it renders in the export.',
      ],
      scenarios: [
        { name: 'Big bold TikTok captions', how: 'Select the clip and choose the bold-pop preset.' },
        { name: 'Karaoke word highlight', how: 'Pick the karaoke preset/animation on a subtitle clip.' },
      ],
      note: 'Applies per clip; pop and karaoke render in the exported MP4.',
    },
  },
  silence: {
    tip: 'Detect and remove silent gaps to tighten pacing.',
    guide: {
      title: 'Silence removal',
      steps: [
        'Open “Detect silence” on an asset and adjust the threshold and padding.',
        'Preview the detected silent ranges.',
        'Apply to ripple-remove the gaps in one undoable edit.',
      ],
      scenarios: [
        { name: 'Remove dead air', how: 'Detect, then apply to ripple-delete the silent ranges.' },
        { name: 'Keep a breath of padding', how: 'Increase the padding so cuts aren’t too tight.' },
      ],
      note: 'Applied edits are undoable with Ctrl+Z.',
    },
  },
  logo: {
    tip: 'Cover burned-in logos/watermarks with delogo or blur at export.',
    guide: {
      title: 'Logo / watermark removal',
      steps: [
        'Move the playhead over a video clip, then click “Mark logo” to drop a region.',
        'Drag and resize the box over the logo in the preview.',
        'Pick delogo or blur; it applies to every clip of that footage on export.',
      ],
      scenarios: [
        { name: 'Remove a channel bug', how: 'Mark logo, cover it, choose delogo.' },
        { name: 'Hide a face or plate', how: 'Mark a region and choose blur.' },
      ],
      note: 'Needs a video clip with known dimensions at the playhead.',
    },
  },
  export: {
    tip: 'Render the timeline to MP4 with captions burned in.',
    guide: {
      title: 'Export',
      steps: [
        'Click Export and choose a social preset (aspect + resolution).',
        'Pick Fill (center-crop) or Fit (letterbox) and a save location.',
        'Start the export; watch live progress — it’s cancellable and retryable.',
      ],
      scenarios: [
        { name: 'TikTok / Reels', how: 'Choose 9:16, 1080p, Fill.' },
        { name: 'YouTube', how: 'Choose 16:9 at 1080p or 4K.' },
        { name: 'Re-export after edits', how: 'Just export again — settings are remembered per project.' },
      ],
      note: 'Captions and logo removal are baked into the output.',
    },
  },
  preview: {
    tip: 'Play the composited timeline with styled captions.',
    guide: {
      title: 'Preview player',
      steps: [
        'Press Space or Play to preview from the playhead.',
        'Scrub the ruler to inspect a caption’s animation.',
        'What you see here is what the export renders.',
      ],
      scenarios: [
        { name: 'Check caption timing', how: 'Scrub to a caption and watch its pop or fade.' },
        { name: 'Preview an aspect crop', how: 'The preview reflects the composited frame before you export.' },
      ],
      note: 'Preview mirrors the export pipeline.',
    },
  },
};

export const controlTips: Record<string, string> = {
  undo: 'Undo the last edit (Ctrl+Z).',
  redo: 'Redo the last undone edit (Ctrl+Shift+Z).',
  snapping: 'Snap clip edges to markers and other clips while dragging.',
  silenceOverlays: 'Show or hide detected silent ranges on the timeline.',
  highlightOverlays: 'Show or hide detected highlight ranges on the timeline.',
  play: 'Play or pause the preview (Space).',
  toggleLeft: 'Show or hide the left panel column.',
  toggleRight: 'Show or hide the right panel column.',
  export: 'Render the timeline to an MP4 file.',
  cc: 'Transcribe this asset on-device with Whisper.',
  detectSilence: 'Scan this asset for silent ranges to remove.',
  popCaptions: 'Rebuild subtitles as short 2–3 word pop clips (needs a transcript).',
  markLogo: 'Drop a logo-removal region on the video clip at the playhead.',
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run apps/web/src/help-content.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/help-content.ts apps/web/src/help-content.test.ts
git commit -m "feat(web): central help-content map for tooltips + panel guides

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: Wire the top toolbar tooltips

**Files:**
- Modify: `apps/web/src/App.tsx`

**Interfaces:**
- Consumes: `Tooltip` from `@lfve/ui` (Task 2); `controlTips` from `./help-content.js` (Task 5).

The toolbar `IconButton`s already carry `label`/`aria-label`; wrap each in a `Tooltip` for a rich hover card. The gate is typecheck + lint.

- [ ] **Step 1: Add imports**

In `apps/web/src/App.tsx`, add `Tooltip` to the `@lfve/ui` import and import the control tips:

```tsx
import { Button, IconButton, Toasts, Tooltip } from '@lfve/ui';
import { controlTips } from './help-content.js';
```

- [ ] **Step 2: Wrap the toolbar controls**

Wrap each toolbar control in a `Tooltip`. Apply this pattern to the Undo, Redo, Toggle snapping, Toggle silence overlays, Toggle highlight overlays, Play, Toggle left panels, Toggle right panels buttons and the Export button. Example — replace:

```tsx
          <IconButton label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
            ⟲
          </IconButton>
          <IconButton label="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}>
            ⟳
          </IconButton>
```

with:

```tsx
          <Tooltip content={controlTips.undo} placement="bottom">
            <IconButton label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
              ⟲
            </IconButton>
          </Tooltip>
          <Tooltip content={controlTips.redo} placement="bottom">
            <IconButton label="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}>
              ⟳
            </IconButton>
          </Tooltip>
```

Do the same for the remaining toolbar buttons, mapping each to its `controlTips` key: snapping → `controlTips.snapping`, silence overlays → `controlTips.silenceOverlays`, highlight overlays → `controlTips.highlightOverlays`, Play → `controlTips.play`, toggle left → `controlTips.toggleLeft`, toggle right → `controlTips.toggleRight`, and the Export `Button` → `controlTips.export`. Use `placement="bottom"` for all toolbar tooltips. Keep the emoji/label children exactly as they are.

- [ ] **Step 3: Verify with typecheck + lint**

Run: `pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/App.tsx
git commit -m "feat(web): rich tooltips on the editor toolbar

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 7: Panel `?` guides — Media, Scenes, Chapters, Highlights, Metadata

**Files:**
- Modify: `apps/web/src/panels/MediaLibrary.tsx`
- Modify: `apps/web/src/panels/ScenesPanel.tsx`
- Modify: `apps/web/src/panels/ChaptersPanel.tsx`
- Modify: `apps/web/src/panels/HighlightsPanel.tsx`
- Modify: `apps/web/src/panels/MetadataPanel.tsx`

**Interfaces:**
- Consumes: `HelpPopover`, `Tooltip` from `@lfve/ui`; `featureHelp`, `controlTips` from `../help-content.js`.

Each panel renders through `<Panel title="…" {...collapse}>`, which has an `actions` header slot. Add a `HelpPopover` there. Where a panel already passes `actions`, wrap both in a fragment.

- [ ] **Step 1: Add the `?` guide to each panel**

For each file, add to its `@lfve/ui` import: `HelpPopover` (and `Tooltip` where used below), and add `import { featureHelp, controlTips } from '../help-content.js';`.

Then add `actions={<HelpPopover guide={featureHelp.<key>.guide} />}` to the `<Panel>` for that file, using these keys:

- `MediaLibrary.tsx`: `featureHelp.media` — change `<Panel title="Media" {...collapse}>` to `<Panel title="Media" actions={<HelpPopover guide={featureHelp.media.guide} />} {...collapse}>`.
- `ScenesPanel.tsx`: `featureHelp.scenes` — `<Panel title="Scenes" actions={<HelpPopover guide={featureHelp.scenes.guide} />} {...collapse}>`.
- `ChaptersPanel.tsx`: `featureHelp.chapters` — `<Panel title="Chapters" actions={<HelpPopover guide={featureHelp.chapters.guide} />} {...collapse}>`.
- `HighlightsPanel.tsx`: `featureHelp.highlights` — `<Panel title="Highlights" actions={<HelpPopover guide={featureHelp.highlights.guide} />} {...collapse}>`.
- `MetadataPanel.tsx`: `featureHelp.metadata` — `<Panel title="Metadata" actions={<HelpPopover guide={featureHelp.metadata.guide} />} {...collapse}>`.

If any `<Panel>` already has an `actions={X}` prop, replace with `actions={<>{X}<HelpPopover guide={featureHelp.<key>.guide} /></>}`.

- [ ] **Step 2: Add control tooltips to the Media asset-row buttons**

In `MediaLibrary.tsx`, the asset rows have a CC button (`title="Generate subtitles with on-device Whisper"`) and a silence button (`title="Detect silent ranges in this asset"`). Wrap each in a `Tooltip` and remove the now-redundant native `title`:

```tsx
<Tooltip content={controlTips.cc}>
  <IconButton label="CC" onClick={/* existing */}>CC</IconButton>
</Tooltip>
```

Apply the same to the silence button with `controlTips.detectSilence`. (Match the existing element/props; only add the wrapper and drop the duplicate `title`.)

- [ ] **Step 3: Verify with build + typecheck + lint**

Run: `pnpm exec tsc -b tsconfig.build.json && pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/panels/MediaLibrary.tsx apps/web/src/panels/ScenesPanel.tsx apps/web/src/panels/ChaptersPanel.tsx apps/web/src/panels/HighlightsPanel.tsx apps/web/src/panels/MetadataPanel.tsx
git commit -m "feat(web): help guides for Media, Scenes, Chapters, Highlights, Metadata

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 8: Panel `?` guides — Transcript, Inspector/Captions

**Files:**
- Modify: `apps/web/src/panels/TranscriptPanel.tsx`
- Modify: `apps/web/src/panels/Inspector.tsx`

**Interfaces:**
- Consumes: `HelpPopover`, `Tooltip` from `@lfve/ui`; `featureHelp`, `controlTips` from `../help-content.js`.

(Logo removal and Preview both live in `PreviewPlayer.tsx`, handled in Task 9.)

- [ ] **Step 1: Transcript panel**

In `TranscriptPanel.tsx`, add `HelpPopover` and `Tooltip` to the `@lfve/ui` import and `import { featureHelp, controlTips } from '../help-content.js';`. Add the guide to the panel header:

`<Panel title="Transcript" actions={<HelpPopover guide={featureHelp.transcript.guide} />} {...collapse}>`

Wrap the existing “✨ Pop captions” button in a `Tooltip` and drop its native `title` (it currently has `title="Rebuild the subtitle track as short, pop-animated caption groups"`):

```tsx
<Tooltip content={controlTips.popCaptions}>
  <Button
    variant="ghost"
    onClick={() => selected && autoPopCaptions(selected.id)}
  >
    ✨ Pop captions
  </Button>
</Tooltip>
```

- [ ] **Step 2: Inspector (caption style)**

In `Inspector.tsx`, add `HelpPopover` to the `@lfve/ui` import and `import { featureHelp } from '../help-content.js';`. Both `<Panel title="Inspector" {...collapse}>` usages (the empty state and the populated state) get the captions guide:

`<Panel title="Inspector" actions={<HelpPopover guide={featureHelp.captions.guide} />} {...collapse}>`

- [ ] **Step 3: Verify with build + typecheck + lint**

Run: `pnpm exec tsc -b tsconfig.build.json && pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/panels/TranscriptPanel.tsx apps/web/src/panels/Inspector.tsx
git commit -m "feat(web): help guides for Transcript and Captions

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 9: `?` guides — Export & Silence dialogs; Preview & Logo (PreviewPlayer)

**Files:**
- Modify: `apps/web/src/panels/ExportDialog.tsx`
- Modify: `apps/web/src/panels/SilenceDialog.tsx`
- Modify: `apps/web/src/panels/PreviewPlayer.tsx`

**Interfaces:**
- Consumes: `HelpPopover`, `Tooltip` from `@lfve/ui` (Tasks 2–3); `Dialog` `titleActions` (Task 4); `featureHelp`, `controlTips` from `../help-content.js`.

- [ ] **Step 1: Export dialog**

In `ExportDialog.tsx`, add `HelpPopover` to the `@lfve/ui` import and `import { featureHelp } from '../help-content.js';`. Add `titleActions` to the `<Dialog title="Export video" …>`:

`<Dialog open={/* … */} title="Export video" titleActions={<HelpPopover guide={featureHelp.export.guide} />} actions={/* … */} onClose={onClose}>`

- [ ] **Step 2: Silence dialog**

In `SilenceDialog.tsx`, add `HelpPopover` to the `@lfve/ui` import and `import { featureHelp } from '../help-content.js';`. Add `titleActions={<HelpPopover guide={featureHelp.silence.guide} />}` to the `<Dialog title={`Detect silence — …`} …>` (keep the existing dynamic `title`).

- [ ] **Step 3: Preview + Logo (PreviewPlayer)**

`PreviewPlayer.tsx` renders a plain `<div className="preview">` (no `Panel`), and it owns the “Mark logo” button (the logo-removal entry point). Add both the Preview and Logo guides here, plus a tooltip on the Mark logo button.

Add to the `@lfve/ui` import: `HelpPopover`, `Tooltip`. Add `import { featureHelp, controlTips } from '../help-content.js';`.

Add a small help row inside the `.preview__stage`, right after its opening tag (`<div className="preview__stage">` at line 167), holding both guides:

```tsx
      <div className="preview__stage">
        <div className="preview__help">
          <HelpPopover guide={featureHelp.preview.guide} />
          <HelpPopover guide={featureHelp.logo.guide} />
        </div>
```

Then wrap the existing “Mark logo” `<button>` (lines 180–191) in a `Tooltip` and remove its native `title`:

```tsx
        <Tooltip content={controlTips.markLogo} placement="left">
          <button
            className={`preview__markbtn ${markLogo ? 'preview__markbtn--active' : ''}`}
            disabled={!canMarkLogo}
            onClick={() => setMarkLogo((v) => !v)}
          >
            Mark logo
          </button>
        </Tooltip>
```

(The disabled-vs-enabled distinction the old `title` carried now lives in the Logo guide’s note.) Add a style for the help row — append to `apps/web/src/app.css`:

```css
.preview__help {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  gap: 6px;
  z-index: 2;
}
```

- [ ] **Step 4: Verify with build + typecheck + lint**

Run: `pnpm exec tsc -b tsconfig.build.json && pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/panels/ExportDialog.tsx apps/web/src/panels/SilenceDialog.tsx apps/web/src/panels/PreviewPlayer.tsx apps/web/src/app.css
git commit -m "feat(web): help guides for Export, Silence, Preview and Logo

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 10: Full gate, live verification, README

**Files:**
- Modify: `README.md` (one feature bullet)

- [ ] **Step 1: Run the full gate**

Run: `pnpm check`
Expected: lint, typecheck, and the entire test suite (incl. `placement.test.ts` and `help-content.test.ts`) PASS.

- [ ] **Step 2: End-to-end verification in the real app**

Invoke the project's `verify` skill (build, launch, drive LFVE in an isolated browser context). Seed state via API (no model downloads). Verify:

1. Open a project. Hover several toolbar buttons — a styled tooltip card appears after ~150 ms, readable in both light and dark themes, not clipped at screen edges.
2. Keyboard-focus a toolbar button (Tab) — the same tooltip appears; press Escape — it hides.
3. Click the `?` on 3+ panels (e.g. Scenes, Transcript, Export dialog) — each opens a guide card with a title, numbered How-to steps, a “When to use it” scenario list, and (where present) a note. Click-away and Escape both close it; focus returns to the `?`.
4. Confirm no layout shift when opening tooltips/guides inside the scrolling sidebar, and that a guide opened near the bottom edge flips/clamps to stay on screen.

- [ ] **Step 3: README feature bullet**

In `README.md`, add one bullet to the top editing-features list (match the list’s style), near the preview/caption entries:

```markdown
- **In-app guidance** — hover any control for a tip, and open the “?” on any
  panel for a step-by-step guide with real usage scenarios
```

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "docs: README — in-app feature guidance (tooltips + panel guides)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```
