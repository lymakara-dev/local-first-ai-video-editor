# Logo/Watermark Removal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users draw rectangles over burned-in logos/watermarks on source footage; the editor shows a live blur approximation and applies ffmpeg `delogo`/blur filters during export.

**Architecture:** Regions are stored asset-level as `kind: 'logo'` markers (normalized 0–1 rect + method in `dataJson`). A pure `delogo.ts` module in `packages/video` converts regions to ffmpeg filter statements that `buildExportArgs` inserts per clip after trim, before scaling. The web UI adds a drag-to-mark mode in `PreviewPlayer` with CSS `backdrop-filter` overlays, and a "Logo removal" section in the Inspector. Spec: `docs/superpowers/specs/2026-07-04-logo-removal-design.md`.

**Tech Stack:** TypeScript ESM monorepo (pnpm), Zod schemas in `@lfve/core`, better-sqlite3 migrations in `@lfve/db`, pure ffmpeg arg builders in `@lfve/video`, NestJS server, React + Zustand web app, vitest.

## Global Constraints

- Node >= 22, pnpm workspace. Run all commands from the repo root: `/home/makara/Documents/Local-First AI Video Editor`.
- ESM everywhere: relative TS imports use the `.js` suffix (e.g. `from './delogo.js'`).
- `packages/video` modules that build ffmpeg args must stay pure — no fs access, no spawning.
- Tests: vitest, colocated `*.test.ts` in packages, `apps/server/test/*.e2e.test.ts` for server e2e. Run one file with `pnpm vitest run <path>`.
- Full gate: `pnpm check` (lint + typecheck + tests) must pass at the end.
- Commit style: conventional commits (`feat:`, `test:`, `docs:`). End every commit message with `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.

---

### Task 1: Core — `logo` marker kind + `LogoRegion` schema

**Files:**
- Modify: `packages/core/src/schemas.ts`
- Test: `packages/core/src/schemas.test.ts` (new file)

**Interfaces:**
- Consumes: nothing new.
- Produces (used by Tasks 2–8):
  - `MarkerKindSchema` now includes `'logo'`.
  - `LogoRegionSchema`, `type LogoRegion = { x: number; y: number; w: number; h: number; method: 'delogo' | 'blur' }` (all coords normalized 0–1, `method` defaults to `'delogo'`).
  - `parseLogoRegion(dataJson: string | null | undefined): LogoRegion | null`.

- [ ] **Step 1: Write the failing test**

Create `packages/core/src/schemas.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { LogoRegionSchema, MarkerKindSchema, parseLogoRegion } from './schemas.js';

describe('MarkerKindSchema', () => {
  it('includes the logo kind', () => {
    expect(MarkerKindSchema.parse('logo')).toBe('logo');
  });
});

describe('LogoRegionSchema', () => {
  it('accepts a normalized region and defaults method to delogo', () => {
    const r = LogoRegionSchema.parse({ x: 0.8, y: 0.05, w: 0.15, h: 0.1 });
    expect(r.method).toBe('delogo');
  });

  it('rejects out-of-range coordinates', () => {
    expect(() => LogoRegionSchema.parse({ x: 1.2, y: 0, w: 0.1, h: 0.1 })).toThrow();
    expect(() => LogoRegionSchema.parse({ x: 0, y: 0, w: -0.1, h: 0.1 })).toThrow();
  });
});

describe('parseLogoRegion', () => {
  it('round-trips a JSON-encoded region', () => {
    const json = JSON.stringify({ x: 0.1, y: 0.2, w: 0.3, h: 0.4, method: 'blur' });
    expect(parseLogoRegion(json)).toEqual({ x: 0.1, y: 0.2, w: 0.3, h: 0.4, method: 'blur' });
  });

  it('returns null for invalid or missing JSON', () => {
    expect(parseLogoRegion('not json')).toBeNull();
    expect(parseLogoRegion('{"x":5}')).toBeNull();
    expect(parseLogoRegion(null)).toBeNull();
    expect(parseLogoRegion(undefined)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run packages/core/src/schemas.test.ts`
Expected: FAIL — `LogoRegionSchema` / `parseLogoRegion` are not exported; `'logo'` is not a valid marker kind.

- [ ] **Step 3: Implement**

In `packages/core/src/schemas.ts`, change line 128 from:

```ts
export const MarkerKindSchema = z.enum(['silence', 'scene', 'highlight', 'chapter']);
```

to:

```ts
export const MarkerKindSchema = z.enum(['silence', 'scene', 'highlight', 'chapter', 'logo']);
```

Then add after the `parseCaptionStyle` function (around line 108, before `TimelineSchema`):

```ts
/** A rectangle to clean off source footage, normalized 0–1 to the source frame. */
export const LogoRegionSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
  method: z.enum(['delogo', 'blur']).default('delogo'),
});
export type LogoRegion = z.infer<typeof LogoRegionSchema>;

/** Parse a logo marker's dataJson region; null when malformed. */
export function parseLogoRegion(dataJson: string | null | undefined): LogoRegion | null {
  if (!dataJson) return null;
  try {
    return LogoRegionSchema.parse(JSON.parse(dataJson));
  } catch {
    return null;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run packages/core/src/schemas.test.ts`
Expected: PASS (all 6 tests). Also run `pnpm vitest run packages/core` to confirm no other core test broke.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/schemas.ts packages/core/src/schemas.test.ts
git commit -m "feat(core): logo marker kind + LogoRegion schema

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: DB migration — allow `logo` in markers.kind

**Files:**
- Modify: `packages/db/src/migrations.ts`
- Test: `packages/db/src/repositories.test.ts` (add one test to the existing `MarkerRepo` describe block)

**Interfaces:**
- Consumes: `MarkerKindSchema` including `'logo'` (Task 1).
- Produces: SQLite accepts `kind = 'logo'` rows; `MarkerRepo` needs no code change (its `patch` already supports `dataJson`).

- [ ] **Step 1: Write the failing test**

In `packages/db/src/repositories.test.ts`, inside `describe('MarkerRepo', ...)`, add:

```ts
  it('stores logo markers with a region dataJson', () => {
    const p = projects.create('P');
    assets.insert({
      id: 'a1', projectId: p.id, kind: 'video', srcPath: '/x.mp4', durationMs: 60000,
      width: 1920, height: 1080, fps: 30, codecJson: '{}', thumbnailPath: null,
      createdAt: Date.now(),
    });
    markers.insertMany([
      makeMarker('m1', p.id, {
        assetId: 'a1', kind: 'logo', startMs: 0, endMs: 60000,
        dataJson: JSON.stringify({ x: 0.8, y: 0.05, w: 0.15, h: 0.1, method: 'delogo' }),
      }),
    ]);
    const found = markers.list(p.id, { kind: 'logo', assetId: 'a1' });
    expect(found).toHaveLength(1);
    expect(JSON.parse(found[0]!.dataJson).method).toBe('delogo');
    markers.patch('m1', { dataJson: JSON.stringify({ x: 0.8, y: 0.05, w: 0.15, h: 0.1, method: 'blur' }) });
    expect(JSON.parse(markers.get('m1')!.dataJson).method).toBe('blur');
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run packages/db/src/repositories.test.ts`
Expected: FAIL — `SqliteError: CHECK constraint failed` on the `kind IN (...)` constraint.

- [ ] **Step 3: Implement the migration**

In `packages/db/src/migrations.ts`, append a new migration string to the end of the `MIGRATIONS` array (after the `ALTER TABLE clips ADD COLUMN style_json TEXT;` entry). It follows the existing "rebuild without CHECK" precedent used for `jobs`:

```ts
  `
  -- Rebuild markers without the kind CHECK; the Zod enum is the validator now.
  CREATE TABLE markers_new (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    asset_id TEXT REFERENCES assets(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    start_ms INTEGER NOT NULL,
    end_ms INTEGER NOT NULL,
    label TEXT,
    data_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  INSERT INTO markers_new SELECT * FROM markers;
  DROP TABLE markers;
  ALTER TABLE markers_new RENAME TO markers;
  CREATE INDEX idx_markers_project_kind ON markers(project_id, kind);
  CREATE INDEX idx_markers_asset ON markers(asset_id);
  `,
```

(`DROP TABLE markers` drops the old indexes with it; recreate both.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run packages/db/src/repositories.test.ts`
Expected: PASS, including all pre-existing MarkerRepo tests.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/migrations.ts packages/db/src/repositories.test.ts
git commit -m "feat(db): migration allowing logo marker kind

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: `packages/video/src/delogo.ts` — filter fragment builder

**Files:**
- Create: `packages/video/src/delogo.ts`
- Test: `packages/video/src/delogo.test.ts`
- Modify: `packages/video/src/index.ts` (add `export * from './delogo.js';`)

**Interfaces:**
- Consumes: `LogoRegion` type from `@lfve/core` (Task 1).
- Produces (used by Task 4):

```ts
export function logoFilters(
  inLabel: string,        // filtergraph label carrying the trimmed clip video
  regions: LogoRegion[],
  srcW: number,           // source asset pixel dimensions
  srcH: number,
  prefix: string,         // unique label prefix per clip, e.g. 'v0l'
): { filters: string[]; outLabel: string }
```

Returns complete filtergraph statements (each with bracketed in/out labels, joinable with `;`) and the label carrying the cleaned video. When every region is dropped, returns `{ filters: [], outLabel: inLabel }`.

- [ ] **Step 1: Write the failing test**

Create `packages/video/src/delogo.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { LogoRegion } from '@lfve/core';
import { logoFilters } from './delogo.js';

function region(over: Partial<LogoRegion> = {}): LogoRegion {
  return { x: 0.8, y: 0.05, w: 0.1, h: 0.1, method: 'delogo', ...over };
}

describe('logoFilters', () => {
  it('emits one chained delogo statement for delogo regions', () => {
    const { filters, outLabel } = logoFilters(
      'vt0',
      [region(), region({ x: 0.1, y: 0.1 })],
      1920,
      1080,
      'l0',
    );
    expect(filters).toHaveLength(1);
    expect(outLabel).toBe('l0d');
    expect(filters[0]).toBe(
      '[vt0]delogo=x=1536:y=54:w=192:h=108,delogo=x=192:y=108:w=192:h=108[l0d]',
    );
  });

  it('clamps delogo regions at least 1px inside the frame', () => {
    const { filters } = logoFilters('vt0', [region({ x: 0, y: 0 })], 1920, 1080, 'l0');
    expect(filters[0]).toContain('delogo=x=1:y=1:w=192:h=108');
  });

  it('emits split/crop/boxblur/overlay statements for blur regions', () => {
    const { filters, outLabel } = logoFilters('vt0', [region({ method: 'blur' })], 1920, 1080, 'l0');
    expect(filters).toEqual([
      '[vt0]split[l0b0a][l0b0b]',
      '[l0b0b]crop=192:108:1536:54,boxblur=luma_radius=10:luma_power=2:chroma_radius=10:chroma_power=2[l0b0c]',
      '[l0b0a][l0b0c]overlay=1536:54[l0b0]',
    ]);
    expect(outLabel).toBe('l0b0');
  });

  it('chains delogo output into blur regions', () => {
    const { filters, outLabel } = logoFilters(
      'vt0',
      [region(), region({ x: 0.1, method: 'blur' })],
      1920,
      1080,
      'l0',
    );
    expect(filters[0]).toContain('[vt0]delogo=');
    expect(filters[1]).toContain('[l0d]split');
    expect(outLabel).toBe('l0b0');
  });

  it('drops sub-2px regions and passes through when nothing remains', () => {
    const { filters, outLabel } = logoFilters(
      'vt0',
      [region({ w: 0.0001, h: 0.0001 })],
      1920,
      1080,
      'l0',
    );
    expect(filters).toEqual([]);
    expect(outLabel).toBe('vt0');
  });

  it('keeps the boxblur radius within half the region size', () => {
    // 12x12 px region: radius must be <= 6; we use floor(12/4)=3.
    const { filters } = logoFilters(
      'vt0',
      [region({ x: 0.5, y: 0.5, w: 12 / 1920, h: 12 / 1080, method: 'blur' })],
      1920,
      1080,
      'l0',
    );
    expect(filters[1]).toContain('boxblur=luma_radius=3');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run packages/video/src/delogo.test.ts`
Expected: FAIL — cannot resolve `./delogo.js`.

- [ ] **Step 3: Implement**

Create `packages/video/src/delogo.ts`:

```ts
import type { LogoRegion } from '@lfve/core';

interface PxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * Clamp a pixel rect fully inside the frame with a `border` px margin on
 * every side (delogo requires >=1px; crop/overlay allow 0). Returns null
 * for rects that are, or collapse below, 2x2 px.
 */
function clampRect(p: PxRect, srcW: number, srcH: number, border: number): PxRect | null {
  if (p.w < 2 || p.h < 2) return null;
  const x = clamp(p.x, border, Math.max(border, srcW - border - 2));
  const y = clamp(p.y, border, Math.max(border, srcH - border - 2));
  const w = Math.min(p.w, srcW - border - x);
  const h = Math.min(p.h, srcH - border - y);
  if (w < 2 || h < 2) return null;
  return { x, y, w, h };
}

/**
 * Build filtergraph statements that clean logo regions off a clip's video.
 * Pure string building; statements are joinable with ';'. delogo regions
 * chain in a single statement; each blur region adds split/crop/overlay
 * statements. When every region is dropped the input label passes through.
 */
export function logoFilters(
  inLabel: string,
  regions: LogoRegion[],
  srcW: number,
  srcH: number,
  prefix: string,
): { filters: string[]; outLabel: string } {
  const delogos: PxRect[] = [];
  const blurs: PxRect[] = [];
  for (const r of regions) {
    const px: PxRect = {
      x: Math.round(r.x * srcW),
      y: Math.round(r.y * srcH),
      w: Math.round(r.w * srcW),
      h: Math.round(r.h * srcH),
    };
    const clamped = clampRect(px, srcW, srcH, r.method === 'delogo' ? 1 : 0);
    if (!clamped) continue;
    (r.method === 'delogo' ? delogos : blurs).push(clamped);
  }

  const filters: string[] = [];
  let cur = inLabel;
  if (delogos.length > 0) {
    const out = `${prefix}d`;
    const chain = delogos.map((p) => `delogo=x=${p.x}:y=${p.y}:w=${p.w}:h=${p.h}`).join(',');
    filters.push(`[${cur}]${chain}[${out}]`);
    cur = out;
  }
  blurs.forEach((p, i) => {
    // boxblur requires radius <= min(w,h)/2; quarter-size blurs hide most logos.
    const radius = Math.min(10, Math.max(1, Math.floor(Math.min(p.w, p.h) / 4)));
    const a = `${prefix}b${i}a`;
    const b = `${prefix}b${i}b`;
    const c = `${prefix}b${i}c`;
    const out = `${prefix}b${i}`;
    filters.push(`[${cur}]split[${a}][${b}]`);
    filters.push(
      `[${b}]crop=${p.w}:${p.h}:${p.x}:${p.y},` +
        `boxblur=luma_radius=${radius}:luma_power=2:chroma_radius=${radius}:chroma_power=2[${c}]`,
    );
    filters.push(`[${a}][${c}]overlay=${p.x}:${p.y}[${out}]`);
    cur = out;
  });
  return { filters, outLabel: cur };
}
```

Add to `packages/video/src/index.ts`:

```ts
export * from './delogo.js';
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run packages/video/src/delogo.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/video/src/delogo.ts packages/video/src/delogo.test.ts packages/video/src/index.ts
git commit -m "feat(video): logoFilters — delogo/blur filtergraph fragments

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Wire logo regions into `buildExportArgs`

**Files:**
- Modify: `packages/video/src/export-args.ts`
- Test: `packages/video/src/export-args.test.ts` (add a describe block)

**Interfaces:**
- Consumes: `logoFilters` (Task 3), `LogoRegion` (Task 1).
- Produces (used by Task 5): `buildExportArgs(t, assets, s, srtPath, logoRegions?)` — new optional 5th parameter `logoRegions?: Map<string, LogoRegion[]>` keyed by assetId. Existing 4-arg calls stay valid.

- [ ] **Step 1: Write the failing tests**

Add to `packages/video/src/export-args.test.ts` (inside the existing `describe('buildExportArgs', ...)`; the existing `asset()` helper returns 1920x1080):

```ts
  it('injects delogo filters after trim and before scaling', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video'), track('a1', 'audio')],
      clips: [clip('c1', 'v1', 'A', 0, 2000)],
    };
    const regions = new Map([
      ['A', [{ x: 0.8, y: 0.05, w: 0.1, h: 0.1, method: 'delogo' as const }]],
    ]);
    const args = buildExportArgs(t, new Map([['A', asset('A')]]), settings, null, regions);
    const g = graphOf(args);
    expect(g).toContain('delogo=x=1536:y=54:w=192:h=108');
    expect(g.indexOf('trim=')).toBeLessThan(g.indexOf('delogo='));
    expect(g.indexOf('delogo=')).toBeLessThan(g.indexOf('scale='));
    expect(g).toContain('concat=n=1:v=1:a=0[vout]');
  });

  it('applies regions to every clip of the marked asset but not others', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video'), track('a1', 'audio')],
      clips: [clip('c1', 'v1', 'A', 0, 1000), clip('c2', 'v1', 'B', 1000, 1000)],
    };
    const regions = new Map([
      ['A', [{ x: 0.8, y: 0.05, w: 0.1, h: 0.1, method: 'delogo' as const }]],
    ]);
    const args = buildExportArgs(
      t,
      new Map([
        ['A', asset('A')],
        ['B', asset('B')],
      ]),
      settings,
      null,
      regions,
    );
    const g = graphOf(args);
    expect(g.match(/delogo=/g)).toHaveLength(1);
  });

  it('skips logo filters for assets without probed dimensions', () => {
    const t: Timeline = {
      tracks: [track('v1', 'video'), track('a1', 'audio')],
      clips: [clip('c1', 'v1', 'A', 0, 1000)],
    };
    const a = { ...asset('A'), width: null, height: null };
    const regions = new Map([
      ['A', [{ x: 0.8, y: 0.05, w: 0.1, h: 0.1, method: 'delogo' as const }]],
    ]);
    const args = buildExportArgs(t, new Map([['A', a]]), settings, null, regions);
    expect(graphOf(args)).not.toContain('delogo=');
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run packages/video/src/export-args.test.ts`
Expected: the three new tests FAIL (no `delogo=` in the graph); existing tests still pass.

- [ ] **Step 3: Implement**

In `packages/video/src/export-args.ts`:

1. Change the imports at the top to:

```ts
import type { Asset, Clip, ExportSettings, LogoRegion, Timeline } from '@lfve/core';
import { timelineDurationMs } from '@lfve/core';
import { logoFilters } from './delogo.js';
```

2. Add the 5th parameter to the signature:

```ts
export function buildExportArgs(
  t: Timeline,
  assets: Map<string, Asset>,
  s: ExportSettings,
  srtPath: string | null,
  logoRegions?: Map<string, LogoRegion[]>,
): string[] {
```

3. Replace the clip statement inside the video-clip loop. The current code is:

```ts
    const label = `v${n++}`;
    const frame =
      s.fit === 'fill'
        ? `scale=${s.width}:${s.height}:force_original_aspect_ratio=increase,` +
          `crop=${s.width}:${s.height}`
        : `scale=${s.width}:${s.height}:force_original_aspect_ratio=decrease,` +
          `pad=${s.width}:${s.height}:(ow-iw)/2:(oh-ih)/2`;
    filters.push(
      `[${inputIndex.get(c.assetId!)}:v]` +
        `trim=start=${sec(c.inMs)}:duration=${sec(c.durationMs)},setpts=PTS-STARTPTS,` +
        `${frame},fps=${s.fps},format=yuv420p[${label}]`,
    );
```

Replace it with:

```ts
    const label = `v${n++}`;
    const frame =
      s.fit === 'fill'
        ? `scale=${s.width}:${s.height}:force_original_aspect_ratio=increase,` +
          `crop=${s.width}:${s.height}`
        : `scale=${s.width}:${s.height}:force_original_aspect_ratio=decrease,` +
          `pad=${s.width}:${s.height}:(ow-iw)/2:(oh-ih)/2`;
    const trimChain =
      `[${inputIndex.get(c.assetId!)}:v]` +
      `trim=start=${sec(c.inMs)}:duration=${sec(c.durationMs)},setpts=PTS-STARTPTS`;
    const frameChain = `${frame},fps=${s.fps},format=yuv420p[${label}]`;
    const a = assets.get(c.assetId!)!;
    const regions = logoRegions?.get(c.assetId!) ?? [];
    if (regions.length > 0 && a.width && a.height) {
      // Clean logo regions on source pixels: after trim, before scaling.
      const trimLabel = `${label}t`;
      filters.push(`${trimChain}[${trimLabel}]`);
      const logo = logoFilters(trimLabel, regions, a.width, a.height, `${label}l`);
      filters.push(...logo.filters);
      filters.push(`[${logo.outLabel}]${frameChain}`);
    } else {
      filters.push(`${trimChain},${frameChain}`);
    }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run packages/video/src/export-args.test.ts`
Expected: PASS — all new and pre-existing tests. (Note: when all regions get dropped by clamping, `logoFilters` returns `outLabel = trimLabel` and no statements, which still yields a valid graph: `...setpts=PTS-STARTPTS[v0t];[v0t]scale=...` — no special-casing needed.)

- [ ] **Step 5: Commit**

```bash
git add packages/video/src/export-args.ts packages/video/src/export-args.test.ts
git commit -m "feat(video): buildExportArgs applies logo regions per clip

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: Server — patchable dataJson + export wiring

**Files:**
- Modify: `apps/server/src/markers/markers.controller.ts` (PatchBody)
- Modify: `apps/server/src/jobs/jobs.service.ts` (startExport)
- Test: `apps/server/test/exports.e2e.test.ts` (add one test)

**Interfaces:**
- Consumes: `parseLogoRegion`, `LogoRegion` from `@lfve/core` (Task 1); `buildExportArgs(..., logoRegions)` (Task 4). `MarkerRepo.patch` already persists `dataJson` — only the HTTP DTO blocks it today.
- Produces: `PATCH /markers/:id` accepts `{ dataJson?: string }`; export jobs render with logo filters.

- [ ] **Step 1: Write the failing e2e test**

Add to `apps/server/test/exports.e2e.test.ts`, inside `describe('export API', ...)` (reuses `fixtureMp4` — 640x360 testsrc — and the same request patterns as the existing test):

```ts
  it('exports with a logo region marker and allows patching its dataJson', async () => {
    const http = app.getHttpServer();
    const proj = await request(http).post('/projects').send({ name: 'L' }).expect(201);
    const projectId = proj.body.id as string;
    const imported = await request(http)
      .post(`/projects/${projectId}/assets`)
      .send({ srcPath: fixtureMp4 })
      .expect(201);
    const assetId = imported.body.id as string;

    const created = await request(http)
      .post(`/projects/${projectId}/markers`)
      .send({
        kind: 'logo',
        assetId,
        startMs: 0,
        endMs: 2000,
        dataJson: JSON.stringify({ x: 0.7, y: 0.1, w: 0.2, h: 0.2, method: 'delogo' }),
      })
      .expect(201);

    // dataJson is patchable (used to switch a region's method).
    const patched = await request(http)
      .patch(`/markers/${created.body.id}`)
      .send({ dataJson: JSON.stringify({ x: 0.7, y: 0.1, w: 0.2, h: 0.2, method: 'blur' }) })
      .expect(200);
    expect(JSON.parse(patched.body.dataJson as string).method).toBe('blur');

    const full = await request(http).get(`/projects/${projectId}/full`).expect(200);
    const timeline = full.body.timeline as Timeline;
    const videoTrack = timeline.tracks.find((t) => t.kind === 'video')!;
    const withClip: Timeline = {
      ...timeline,
      clips: [
        {
          id: crypto.randomUUID(),
          trackId: videoTrack.id,
          assetId,
          startMs: 0,
          durationMs: 1000,
          inMs: 0,
          text: null,
        },
      ],
    };
    await request(http)
      .put(`/projects/${projectId}/timeline`)
      .send({ timeline: withClip })
      .expect(204);

    const outputPath = path.join(dataDir, 'delogo-out.mp4');
    const started = await request(http)
      .post(`/projects/${projectId}/export`)
      .send({ settings: { width: 640, height: 360, outputPath } })
      .expect(201);

    for (let i = 0; i < 300; i++) {
      const j = await request(http).get(`/jobs/${started.body.jobId}`).expect(200);
      if (j.body.status === 'done') break;
      if (j.body.status === 'error') throw new Error(j.body.error);
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(existsSync(outputPath)).toBe(true);
  }, 60000);
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run apps/server/test/exports.e2e.test.ts`
Expected: FAIL — the PATCH assertion: `dataJson` is stripped by `ZodPipe(PatchBody)` (schema has no `dataJson`), so the patched marker still says `delogo`.

- [ ] **Step 3: Implement**

In `apps/server/src/markers/markers.controller.ts`, extend `PatchBody`:

```ts
const PatchBody = z.object({
  label: z.string().nullable().optional(),
  startMs: z.number().int().nonnegative().optional(),
  endMs: z.number().int().nonnegative().optional(),
  dataJson: z.string().optional(),
});
```

In `apps/server/src/jobs/jobs.service.ts`:

1. Extend the `@lfve/core` value import (currently `parseCaptionStyle, timelineDurationMs, timelineRangesToAssetRanges`) with `parseLogoRegion`, and the type import with `LogoRegion`:

```ts
import type { Asset, ExportSettings, Job, LogoRegion, Marker } from '@lfve/core';
import {
  parseCaptionStyle,
  parseLogoRegion,
  timelineDurationMs,
  timelineRangesToAssetRanges,
} from '@lfve/core';
```

2. In `startExport`, right before `const args = buildExportArgs(...)` (line ~407), add:

```ts
      const logoRegions = new Map<string, LogoRegion[]>();
      for (const m of this.markers.list(projectId, { kind: 'logo' })) {
        const region = m.assetId ? parseLogoRegion(m.dataJson) : null;
        if (!region || !m.assetId) continue;
        logoRegions.set(m.assetId, [...(logoRegions.get(m.assetId) ?? []), region]);
      }
```

and change the call to:

```ts
      const args = buildExportArgs(timeline, assetMap, settings, subsPath, logoRegions);
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run apps/server/test/exports.e2e.test.ts`
Expected: PASS both export tests — the second proves ffmpeg accepts the generated delogo graph end-to-end.

- [ ] **Step 5: Commit**

```bash
git add apps/server/src/markers/markers.controller.ts apps/server/src/jobs/jobs.service.ts apps/server/test/exports.e2e.test.ts
git commit -m "feat(server): logo markers — patchable dataJson, delogo filters in export

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: Web — api + store actions

**Files:**
- Modify: `apps/web/src/api.ts` (patchMarker type)
- Modify: `apps/web/src/store.ts` (two new actions)

**Interfaces:**
- Consumes: `PATCH /markers/:id` with `dataJson` (Task 5); `LogoRegion`, `parseLogoRegion` from `@lfve/core` (Task 1); existing `api.createMarker` (already sends `dataJson`) and store `deleteMarker`.
- Produces (used by Tasks 7–8):
  - `addLogoRegion(assetId: string, region: LogoRegion): Promise<void>` — creates the marker (`startMs: 0`, `endMs: asset.durationMs`) and appends it to `markers`.
  - `setLogoRegionMethod(markerId: string, method: LogoRegion['method']): Promise<void>` — rewrites the marker's `dataJson` keeping the rect.

There are no store unit tests in this app (only `history.test.ts` / `ui-state.test.ts`); the gate for this task is `pnpm typecheck`, and behavior is covered by the Task 9 end-to-end verify.

- [ ] **Step 1: Extend `patchMarker` in `apps/web/src/api.ts`**

Change:

```ts
export const patchMarker = (
  id: string,
  patch: { label?: string | null; startMs?: number; endMs?: number },
) => req<Marker>(`/markers/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
```

to:

```ts
export const patchMarker = (
  id: string,
  patch: { label?: string | null; startMs?: number; endMs?: number; dataJson?: string },
) => req<Marker>(`/markers/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
```

- [ ] **Step 2: Add store actions in `apps/web/src/store.ts`**

1. Extend the core type import with `LogoRegion` and the value import with `parseLogoRegion`:

```ts
import type {
  Asset,
  ExportSettings,
  Job,
  LogoRegion,
  Marker,
  MsRange,
  Project,
  Timeline,
  Transcript,
} from '@lfve/core';
import {
  assetRangesToTimelineRanges,
  keepOnlyRanges,
  parseLogoRegion,
  rippleDeleteRanges,
} from '@lfve/core';
```

2. In the `EditorState` interface, after `deleteMarker(id: string): Promise<void>;`, add:

```ts
  addLogoRegion(assetId: string, region: LogoRegion): Promise<void>;
  setLogoRegionMethod(markerId: string, method: LogoRegion['method']): Promise<void>;
```

3. In the store object, after the `deleteMarker` implementation, add:

```ts
    async addLogoRegion(assetId, region) {
      const { project, assets } = get();
      const asset = assets.find((a) => a.id === assetId);
      if (!project || !asset) return;
      try {
        const marker = await api.createMarker(project.id, {
          kind: 'logo',
          assetId,
          startMs: 0,
          endMs: asset.durationMs,
          dataJson: JSON.stringify(region),
        });
        set((s) => ({ markers: [...s.markers, marker] }));
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    async setLogoRegionMethod(markerId, method) {
      const m = get().markers.find((x) => x.id === markerId);
      const region = m ? parseLogoRegion(m.dataJson) : null;
      if (!region) return;
      try {
        const updated = await api.patchMarker(markerId, {
          dataJson: JSON.stringify({ ...region, method }),
        });
        set((s) => ({ markers: s.markers.map((x) => (x.id === markerId ? updated : x)) }));
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },
```

- [ ] **Step 3: Verify with typecheck**

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/api.ts apps/web/src/store.ts
git commit -m "feat(web): store actions for logo regions

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 7: Web — PreviewPlayer mark mode + region overlays

**Files:**
- Create: `apps/web/src/panels/LogoOverlay.tsx`
- Modify: `apps/web/src/panels/PreviewPlayer.tsx`
- Modify: `apps/web/src/app.css`

**Interfaces:**
- Consumes: `addLogoRegion`, `deleteMarker` from the store (Task 6); `parseLogoRegion`, `LogoRegion`, `Marker` from `@lfve/core`.
- Produces: `LogoOverlay({ assetId, marking, onDone })` — renders existing regions of the asset and, while `marking`, captures a drag to create a new region, then calls `onDone()`.

No unit tests (UI is verified end-to-end in Task 9); gate is `pnpm typecheck` + `pnpm lint`.

- [ ] **Step 1: Create `apps/web/src/panels/LogoOverlay.tsx`**

```tsx
import { useState } from 'react';
import type { LogoRegion, Marker } from '@lfve/core';
import { parseLogoRegion } from '@lfve/core';
import { useEditor } from '../store.js';

interface DragRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function rectOf(d: DragRect): { x: number; y: number; w: number; h: number } {
  return {
    x: Math.min(d.x0, d.x1),
    y: Math.min(d.y0, d.y1),
    w: Math.abs(d.x1 - d.x0),
    h: Math.abs(d.y1 - d.y0),
  };
}

function pctBox(r: { x: number; y: number; w: number; h: number }): React.CSSProperties {
  return {
    left: `${r.x * 100}%`,
    top: `${r.y * 100}%`,
    width: `${r.w * 100}%`,
    height: `${r.h * 100}%`,
  };
}

/**
 * Overlays the preview frame with the asset's logo regions (live blur
 * approximation) and, while `marking`, lets the user drag out a new one.
 */
export function LogoOverlay({
  assetId,
  marking,
  onDone,
}: {
  assetId: string;
  marking: boolean;
  onDone(): void;
}) {
  const markers = useEditor((s) => s.markers);
  const addLogoRegion = useEditor((s) => s.addLogoRegion);
  const deleteMarker = useEditor((s) => s.deleteMarker);
  const [drag, setDrag] = useState<DragRect | null>(null);

  const regions = markers
    .filter((m) => m.kind === 'logo' && m.assetId === assetId)
    .map((m) => ({ marker: m, region: parseLogoRegion(m.dataJson) }))
    .filter((r): r is { marker: Marker; region: LogoRegion } => r.region !== null);

  function norm(e: React.PointerEvent<HTMLDivElement>): { x: number; y: number } {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: clamp01((e.clientX - rect.left) / rect.width),
      y: clamp01((e.clientY - rect.top) / rect.height),
    };
  }

  return (
    <div
      className={`logo-overlay ${marking ? 'logo-overlay--marking' : ''}`}
      onPointerDown={(e) => {
        if (!marking) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = norm(e);
        setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      }}
      onPointerMove={(e) => {
        if (!drag) return;
        const p = norm(e);
        setDrag({ ...drag, x1: p.x, y1: p.y });
      }}
      onPointerUp={() => {
        if (!drag) return;
        const r = rectOf(drag);
        setDrag(null);
        onDone();
        if (r.w > 0.01 && r.h > 0.01) {
          void addLogoRegion(assetId, { ...r, method: 'delogo' });
        }
      }}
    >
      {regions.map(({ marker, region }) => (
        <div
          key={marker.id}
          className={`logo-region ${region.method === 'delogo' ? 'logo-region--delogo' : ''}`}
          style={pctBox(region)}
          title={`Logo region (${region.method})`}
        >
          <button
            className="logo-region__delete"
            title="Remove region"
            onClick={() => void deleteMarker(marker.id)}
          >
            ×
          </button>
        </div>
      ))}
      {drag && <div className="logo-region logo-region--draft" style={pctBox(rectOf(drag))} />}
    </div>
  );
}
```

- [ ] **Step 2: Wire it into `apps/web/src/panels/PreviewPlayer.tsx`**

1. Change the react import to include `useState`:

```ts
import { useEffect, useMemo, useRef, useState } from 'react';
```

2. Add the import:

```ts
import { LogoOverlay } from './LogoOverlay.js';
```

3. Inside the `PreviewPlayer` component body, after the `playing` selector, add:

```ts
  const assets = useEditor((s) => s.assets);
  const [markLogo, setMarkLogo] = useState(false);
```

and after the `activeClip` memo:

```ts
  const activeAsset = activeClip ? (assets.find((a) => a.id === activeClip.assetId) ?? null) : null;
  const canMarkLogo = !!activeAsset?.width && !!activeAsset?.height;
```

4. Replace the returned JSX:

```tsx
  return (
    <div className="preview">
      <div className="preview__stage">
        <div className="preview__frame">
          <video ref={videoRef} className="preview__video" muted={false} playsInline />
          {activeAsset && (
            <LogoOverlay
              assetId={activeAsset.id}
              marking={markLogo && canMarkLogo}
              onDone={() => setMarkLogo(false)}
            />
          )}
        </div>
        {!activeClip && <div className="preview__empty">No clip at playhead</div>}
        {subtitleClip && <CaptionOverlay clip={subtitleClip} playheadMs={playheadMs} />}
        <button
          className={`preview__markbtn ${markLogo ? 'preview__markbtn--active' : ''}`}
          disabled={!canMarkLogo}
          title={
            canMarkLogo
              ? 'Drag a box over a logo/watermark to remove it on export'
              : 'Move the playhead over a video clip with known dimensions'
          }
          onClick={() => setMarkLogo((v) => !v)}
        >
          Mark logo
        </button>
      </div>
    </div>
  );
```

- [ ] **Step 3: Add CSS to `apps/web/src/app.css`**

After the `.preview__video` rule, change/add (note: `.preview__stage` already has `container-type: size`, so `cqw/cqh` units resolve against it — the frame shrink-wraps the letterboxed video exactly, making percent-positioned overlays frame-accurate):

```css
.preview__frame {
  position: relative;
  display: flex;
}
.preview__video {
  max-width: 100cqw;
  max-height: 100cqh;
  display: block;
}
.preview__markbtn {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
  padding: 4px 10px;
  font-size: var(--text-sm);
  color: var(--text-1);
  background: #00000099;
  border: 1px solid var(--border, #444);
  border-radius: 4px;
  cursor: pointer;
}
.preview__markbtn--active {
  border-color: #5c7cfa;
  color: #5c7cfa;
}
.preview__markbtn:disabled {
  opacity: 0.4;
  cursor: default;
}
.logo-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.logo-overlay--marking {
  pointer-events: auto;
  cursor: crosshair;
}
.logo-region {
  position: absolute;
  backdrop-filter: blur(8px);
  pointer-events: auto;
}
.logo-region--delogo {
  border: 1px dashed #ffffff88;
}
.logo-region--draft {
  border: 1px solid #5c7cfa;
  background: #5c7cfa22;
  backdrop-filter: none;
  pointer-events: none;
}
.logo-region__delete {
  position: absolute;
  top: -10px;
  right: -10px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: none;
  background: #000000cc;
  color: #fff;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  display: none;
}
.logo-region:hover .logo-region__delete {
  display: block;
}
```

Keep the existing `.preview__video` rule's other properties if any conflict arises — the only intended change is `max-width/max-height` switching from `100%` to `100cqw/100cqh` plus `display: block`.

- [ ] **Step 4: Verify**

Run: `pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/panels/LogoOverlay.tsx apps/web/src/panels/PreviewPlayer.tsx apps/web/src/app.css
git commit -m "feat(web): mark-logo mode + live blur overlays in preview

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 8: Web — Inspector "Logo removal" section

**Files:**
- Modify: `apps/web/src/panels/Inspector.tsx`
- Modify: `apps/web/src/app.css`

**Interfaces:**
- Consumes: `setLogoRegionMethod`, `deleteMarker` from the store (Task 6); `parseLogoRegion`, `LogoRegion` from `@lfve/core`.
- Produces: an internal `LogoSection({ assetId })` component rendered for clips with an `assetId`.

- [ ] **Step 1: Implement in `apps/web/src/panels/Inspector.tsx`**

1. Add imports at the top:

```ts
import type { LogoRegion } from '@lfve/core';
import { parseLogoRegion } from '@lfve/core';
```

2. Add the section component after the `Inspector` function:

```tsx
/** Lists the selected clip's asset logo regions with method + delete controls. */
function LogoSection({ assetId }: { assetId: string }) {
  const markers = useEditor((s) => s.markers);
  const setLogoRegionMethod = useEditor((s) => s.setLogoRegionMethod);
  const deleteMarker = useEditor((s) => s.deleteMarker);
  const regions = markers.filter((m) => m.kind === 'logo' && m.assetId === assetId);
  if (regions.length === 0) return null;
  return (
    <Field label="Logo removal">
      <div className="logo-list">
        {regions.map((m, i) => {
          const region = parseLogoRegion(m.dataJson);
          if (!region) return null;
          return (
            <div key={m.id} className="logo-list__row">
              <span className="logo-list__name">Region {i + 1}</span>
              <select
                className="ui-input"
                value={region.method}
                onChange={(e) =>
                  void setLogoRegionMethod(m.id, e.target.value as LogoRegion['method'])
                }
              >
                <option value="delogo">Delogo</option>
                <option value="blur">Blur</option>
              </select>
              <button
                className="logo-list__delete"
                title="Remove region"
                onClick={() => void deleteMarker(m.id)}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </Field>
  );
}
```

3. In the `Inspector` return, render it for asset-backed clips — change:

```tsx
        {clip.assetId && numField('Source offset (ms)', clip.inMs, (v) => patchClip({ inMs: v }))}
```

to:

```tsx
        {clip.assetId && numField('Source offset (ms)', clip.inMs, (v) => patchClip({ inMs: v }))}
        {clip.assetId && <LogoSection assetId={clip.assetId} />}
```

- [ ] **Step 2: Add CSS to `apps/web/src/app.css`**

```css
.logo-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.logo-list__row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.logo-list__name {
  flex: 1;
  font-size: var(--text-sm);
  color: var(--text-2);
}
.logo-list__delete {
  border: none;
  background: none;
  color: var(--text-2);
  font-size: 16px;
  cursor: pointer;
}
.logo-list__delete:hover {
  color: #ff5c6c;
}
```

- [ ] **Step 3: Verify**

Run: `pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/panels/Inspector.tsx apps/web/src/app.css
git commit -m "feat(web): logo removal section in Inspector

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 9: Full gate, end-to-end verify, README

**Files:**
- Modify: `README.md` (one feature bullet)

**Interfaces:**
- Consumes: everything above.
- Produces: verified feature + updated docs.

- [ ] **Step 1: Run the full gate**

Run: `pnpm check`
Expected: lint, typecheck, and the entire test suite PASS.

- [ ] **Step 2: End-to-end verification in the real app**

Invoke the project's `verify` skill (it builds, launches, and drives LFVE in an isolated browser context). Verify this flow:

1. Create a project and import a video (the skill's recipe includes generating a fixture with ffmpeg if needed — use `testsrc` so the frame has busy content).
2. Drag the clip to the timeline, put the playhead over it.
3. Click **Mark logo**, drag a box over a corner of the preview — a blurred, dash-bordered overlay must appear and persist across playhead moves within the clip.
4. Select the clip — the Inspector shows "Logo removal / Region 1"; switch method to **Blur** (dashed border disappears), then back to **Delogo**.
5. Export the timeline; when the job completes, confirm the output file exists and (via a frame screenshot or ffprobe) that the export succeeded.
6. Delete the region via the overlay's × — the overlay disappears.

- [ ] **Step 3: README feature bullet**

In `README.md`, add one bullet to the features list, alongside the other editing features (match the list's existing style):

```markdown
- **Logo / watermark removal** — drag boxes over burned-in logos in the preview; ffmpeg `delogo` or blur cleans them on every clip of that footage at export.
```

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "docs: README — logo/watermark removal feature

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```
