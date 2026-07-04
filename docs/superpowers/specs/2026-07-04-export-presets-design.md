# Social Export Presets, Custom Location, 4K, Button Polish — Design

Approved 2026-07-04. Scope: export pipeline (`@lfve/core`, `@lfve/video`,
server export endpoint), Export dialog, Electron save dialog, `@lfve/ui`
button styling. No timeline/preview changes.

## Requirements

1. Aspect-ratio presets for YouTube (16:9), TikTok (9:16), Facebook (1:1).
2. Quality presets 720p / 1080p / **4K** (long edge 1280 / 1920 / 3840).
3. User-selectable export location (native Save-As in Electron, editable path
   field everywhere; empty = default exports folder).
4. Framing control: **Fill** (center-crop, social default) vs **Fit**
   (letterbox, current behavior).
5. Button design polish across the app.

## Design

**Schema.** `ExportSettingsSchema` + `fit: z.enum(['fill','fit']).default('fit')`.
Default `fit` keeps old retry payloads behaving as before; the dialog sends
explicit values.

**ffmpeg.** `buildExportArgs`: `fit` → existing
`scale=W:H:force_original_aspect_ratio=decrease,pad=…`; `fill` →
`scale=W:H:force_original_aspect_ratio=increase,crop=W:H`. Both end with
`fps` + `format=yuv420p` as today.

**Dimension matrix.** `apps/web/src/export-presets.ts` (pure, tested):
`exportDimensions(aspect: '16:9'|'9:16'|'1:1', quality: '720p'|'1080p'|'4k')`
→ long edge 1280/1920/3840 mapped onto the aspect; all dimensions even.
Platform labels: YouTube = 16:9, TikTok = 9:16, Facebook = 1:1.

**Export dialog.** Segmented pickers for Platform, Quality, Framing (new
`Segmented` component in `@lfve/ui`: `{options, value, onChange, disabled}`).
"Save to" `Field`: editable path `Input` (placeholder "Default exports
folder…") + **Browse…** `Button` shown only when `window.lfve` exists, calling
`saveFileDialog(defaultName)`. `outputPath` sent only when non-empty.

**Electron.** `ipcMain.handle('dialog:save')` → `dialog.showSaveDialog`
(`.mp4` filter, `defaultPath` = suggested filename); preload exposes
`saveFileDialog(defaultName): Promise<string | null>`; `lfve.d.ts` updated.

**Server.** Export endpoint: reject custom `outputPath` without `.mp4`
(BadRequest); `mkdirSync(path.dirname(outputPath), { recursive: true })`
before enqueueing so ffmpeg can't fail on a missing directory.

**Buttons (`ui.css`).** `:focus-visible` accent ring on all interactive
controls; primary button top-light gradient + `:active` press; danger fills
red on hover; ghost gains hover background; uniform 32px control height for
Button/Select/Input/Segmented; Segmented styled as a joined button group with
an active segment.

## Testing

- Unit: export-args fill vs fit filtergraphs; `exportDimensions` matrix.
- E2E: export a generated fixture at 9:16/720p/fill to a custom temp
  `outputPath`; assert file exists there and ffprobe reports 720×1280.
- UI: isolated-browser drive of the dialog (segments, path field, export).
