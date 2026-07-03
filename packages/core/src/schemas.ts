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
});
export type Clip = z.infer<typeof ClipSchema>;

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
  outputPath: z.string(),
});
export type ExportSettings = z.infer<typeof ExportSettingsSchema>;

export const MarkerKindSchema = z.enum(['silence', 'scene', 'highlight', 'chapter']);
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
