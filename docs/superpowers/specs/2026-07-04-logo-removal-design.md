# Logo/Watermark Removal — Design

**Date:** 2026-07-04
**Status:** Approved

## Purpose

Let users clean burned-in logos and watermarks off imported source footage. The user
draws one or more rectangles over the offending regions in the preview; the editor
approximates the result live and applies the real cleanup during export. Removal is
non-destructive: source files are never modified.

## Decisions

- **Scope:** remove logos from *source footage* (not an export-branding toggle).
- **Method:** ffmpeg `delogo` (edge interpolation) with a per-region `blur` fallback.
  No AI inpainting in this cycle.
- **Granularity:** multiple regions per asset, each applying for the asset's full
  duration. No per-region time ranges.
- **Storage:** asset-level, reusing the existing `markers` table (approach A).
  Marking once covers every clip cut from that asset.

## 1. Data model (`packages/core`, `packages/db`)

- Add `'logo'` to `MarkerKindSchema`.
- New migration relaxing the markers `kind` CHECK constraint to include `'logo'`
  (SQLite: table rebuild or new CHECK, following the existing migration style).
- New core schema:

  ```ts
  const LogoRegionSchema = z.object({
    /** Normalized 0–1 relative to the source frame. */
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    w: z.number().min(0).max(1),
    h: z.number().min(0).max(1),
    method: z.enum(['delogo', 'blur']).default('delogo'),
  });
  ```

- One marker per region: `assetId` set, `kind: 'logo'`, `startMs: 0`,
  `endMs: asset.durationMs`, region JSON in `dataJson`, optional `label`.
- A `parseLogoRegion(dataJson)` helper in core, mirroring `parseCaptionStyle`
  (invalid JSON → null, skip the region).

## 2. ffmpeg filter generation (`packages/video`)

New pure module `delogo.ts`:

- `logoFilterFragments(regions: LogoRegion[], srcW: number, srcH: number): string[]`
  converts normalized regions to source-pixel filters.
  - `delogo` method → `delogo=x=X:y=Y:w=W:h=H`. Coordinates are clamped so the
    region sits at least 1 px inside the frame on every side (a `delogo`
    requirement); regions that collapse below 2×2 px after clamping are dropped.
  - `blur` method → `split[base][roi]; [roi]crop=W:H:X:Y,boxblur=10[b]; [base][b]overlay=X:Y`
    (labels generated to avoid collisions when chained).
- `buildExportArgs` gains an optional parameter
  `logoRegions?: Map<string /* assetId */, LogoRegion[]>`. For each video clip whose
  asset has regions, the fragments are inserted into that clip's filter chain
  immediately after the trim step and **before** any scale/crop/pad, so normalized
  coordinates map onto source pixels. Assets without probed width/height are skipped.
- Module stays pure (no fs, no spawning), unit-tested like `export-args.ts`.

## 3. Server (`apps/server`)

- Logo regions use the existing markers CRUD endpoints (same path chapters use);
  the `'logo'` kind must pass DTO validation.
- The export handler collects `kind: 'logo'` markers for the assets referenced by
  the timeline, parses their regions, and passes the map to `buildExportArgs`.
- No new job type: delogo filters stream inside the normal export job.

## 4. Web UI (`apps/web`)

- **PreviewPlayer:** a "Mark logo" toggle button. While active, dragging on the
  video draws a rectangle; on mouse-up it is saved as a region on the asset of the
  video clip under the playhead. Drags smaller than a few pixels are discarded.
- **Overlay rendering:** regions render as absolutely positioned divs over the
  video, following the existing caption-overlay pattern. `backdrop-filter: blur()`
  provides a genuine live blur; the `delogo` method uses the same blur overlay plus
  a dashed border to signal approximation (exact delogo output appears only in the
  export). Overlays show only while a clip of that asset is under the playhead.
  Each overlay shows a small × on hover to delete the region.
- **Inspector:** a "Logo removal" section for the selected clip's asset listing its
  regions, with a per-region method dropdown (delogo/blur) and delete buttons.

## Error handling

- Regions are clamped to the frame at draw time and again at filter-build time.
- Zero/near-zero-size drags are discarded; unparseable `dataJson` regions skipped.
- Marking is disabled (with a hint) for assets lacking probed dimensions.

## Testing

- `packages/core`: LogoRegion schema round-trip and `parseLogoRegion` fallback.
- `packages/video`: `delogo.ts` fragment generation (clamping, both methods,
  label uniqueness) and `buildExportArgs` with regions on one and multiple assets.
- `apps/server`: export handler passes regions through (existing test style).
- End-to-end: drive the app with the project `verify` skill — mark a region,
  confirm the overlay, export, confirm the filter ran.

## Out of scope

- AI inpainting ("HQ mode") — possible later cycle.
- Per-region time ranges / moving logos.
- Automatic logo detection.
