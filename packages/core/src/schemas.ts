import { z } from 'zod';

export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  settingsJson: z.string(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const AssetSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  kind: z.enum(['video', 'audio']),
  srcPath: z.string(),
  durationMs: z.number().int(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  fps: z.number().nullable(),
  codecJson: z.string(),
  thumbnailPath: z.string().nullable(),
  createdAt: z.number().int(),
});
export type Asset = z.infer<typeof AssetSchema>;

export const TrackSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  kind: z.enum(['video', 'audio', 'subtitle']),
  name: z.string(),
  sortOrder: z.number().int(),
  muted: z.boolean(),
  locked: z.boolean(),
});
export type Track = z.infer<typeof TrackSchema>;

export const ClipSchema = z.object({
  id: z.string(),
  trackId: z.string(),
  assetId: z.string().nullable(),
  startMs: z.number().int().nonnegative(),
  durationMs: z.number().int().positive(),
  inMs: z.number().int().nonnegative(),
  text: z.string().nullable(),
  /** JSON-encoded CaptionStyle for subtitle clips; null/absent = default style. */
  styleJson: z.string().nullable().optional(),
});
export type Clip = z.infer<typeof ClipSchema>;

export const CaptionStyleSchema = z.object({
  fontFamily: z.string().default('Arial'),
  /** Font size as % of video height. */
  fontSizePct: z.number().min(1).max(20).default(5),
  color: z.string().default('#ffffff'),
  strokeColor: z.string().default('#000000'),
  strokeWidth: z.number().min(0).max(10).default(2),
  shadow: z.boolean().default(true),
  /** CSS color with alpha, or null for no box. */
  background: z.string().nullable().default(null),
  align: z.enum(['left', 'center', 'right']).default('center'),
  position: z.enum(['top', 'middle', 'bottom']).default('bottom'),
  /** Margin from the frame edge as % of video height. */
  safeAreaPct: z.number().min(0).max(25).default(5),
  animation: z
    .enum(['none', 'fade', 'pop', 'scale', 'karaoke', 'word', 'line'])
    .default('none'),
  bold: z.boolean().default(true),
});
export type CaptionStyle = z.infer<typeof CaptionStyleSchema>;

export const DEFAULT_CAPTION_STYLE: CaptionStyle = CaptionStyleSchema.parse({});

export const CAPTION_PRESETS: Record<string, CaptionStyle> = {
  default: DEFAULT_CAPTION_STYLE,
  'bold-pop': CaptionStyleSchema.parse({
    fontSizePct: 7,
    strokeWidth: 3,
    animation: 'pop',
  }),
  karaoke: CaptionStyleSchema.parse({
    fontSizePct: 6,
    color: '#ffff55',
    animation: 'karaoke',
  }),
  minimal: CaptionStyleSchema.parse({
    fontSizePct: 4,
    strokeWidth: 0,
    shadow: false,
    bold: false,
    background: '#000000a0',
  }),
  banner: CaptionStyleSchema.parse({
    position: 'top',
    background: '#000000c0',
    animation: 'fade',
  }),
};

/** Parse a clip's styleJson, falling back to the default style. */
export function parseCaptionStyle(styleJson: string | null | undefined): CaptionStyle {
  if (!styleJson) return DEFAULT_CAPTION_STYLE;
  try {
    return CaptionStyleSchema.parse(JSON.parse(styleJson));
  } catch {
    return DEFAULT_CAPTION_STYLE;
  }
}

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

export const TimelineSchema = z.object({
  tracks: z.array(TrackSchema),
  clips: z.array(ClipSchema),
});
export type Timeline = z.infer<typeof TimelineSchema>;

export const ExportSettingsSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().int().positive().default(30),
  crf: z.number().int().min(0).max(51).default(20),
  preset: z.string().default('medium'),
  /** fill = center-crop to the target aspect; fit = letterbox (legacy default). */
  fit: z.enum(['fill', 'fit']).default('fit'),
  outputPath: z.string(),
});
export type ExportSettings = z.infer<typeof ExportSettingsSchema>;

export const MarkerKindSchema = z.enum(['silence', 'scene', 'highlight', 'chapter', 'logo']);
export type MarkerKind = z.infer<typeof MarkerKindSchema>;

/**
 * Markers with an assetId store asset-relative times (analysis results);
 * markers without store timeline-relative times (chapters).
 */
export const MarkerSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  assetId: z.string().nullable(),
  kind: MarkerKindSchema,
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  label: z.string().nullable(),
  dataJson: z.string(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type Marker = z.infer<typeof MarkerSchema>;

export const TranscriptSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  assetId: z.string(),
  language: z.string().nullable(),
  segmentsJson: z.string(),
  wordsJson: z.string(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type Transcript = z.infer<typeof TranscriptSchema>;

export const JobSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  type: z.enum([
    'transcribe',
    'export',
    'silence',
    'scenes',
    'highlights',
    'chapters',
    'metadata',
  ]),
  status: z.enum(['queued', 'running', 'done', 'error', 'cancelled']),
  progress: z.number(),
  payloadJson: z.string(),
  error: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type Job = z.infer<typeof JobSchema>;
