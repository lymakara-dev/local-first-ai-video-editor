import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Asset, ExportSettings, Job, LogoRegion, Marker } from '@lfve/core';
import {
  parseCaptionStyle,
  parseLogoRegion,
  timelineDurationMs,
  timelineRangesToAssetRanges,
} from '@lfve/core';
import {
  AssetRepo,
  JobRepo,
  MarkerRepo,
  ProjectRepo,
  TimelineRepo,
  TranscriptRepo,
} from '@lfve/db';
import {
  buildAss,
  buildExportArgs,
  detectScenes,
  detectSilence,
  extractWav16kMono,
  generateThumbnail,
  measureAudioRms,
  runFfmpeg,
  type AssWord,
} from '@lfve/video';
import {
  DEFAULT_WHISPER_MODEL,
  generateChapters,
  generateMetadata,
  scoreHighlights,
  segmentsToSubtitleClips,
  transcribeWav,
  type ChapterSegment,
  type MetadataField,
} from '@lfve/ai';
import { PATHS, type DataPaths } from '../paths.js';
import { ProjectsService } from '../projects/projects.service.js';
import { JobsGateway } from './jobs.gateway.js';

export interface TranscribeRequest {
  assetId: string;
  trackId: string;
  modelId?: string;
}

export interface SilenceRequest {
  assetId: string;
  thresholdDb?: number;
  minDurationMs?: number;
}

export interface ScenesRequest {
  assetId: string;
  threshold?: number;
  minSceneMs?: number;
}

export interface HighlightsRequest {
  assetId: string;
  windowMs?: number;
  topN?: number;
}

export interface ChaptersRequest {
  minChapterMs?: number;
  maxChapters?: number;
}

export interface MetadataRequest {
  fields?: MetadataField[];
}

@Injectable()
export class JobsService {
  private readonly aborters = new Map<string, AbortController>();
  private readonly chains = new Map<string, Promise<void>>();

  constructor(
    private readonly jobs: JobRepo,
    private readonly assets: AssetRepo,
    private readonly timelines: TimelineRepo,
    private readonly markers: MarkerRepo,
    private readonly transcripts: TranscriptRepo,
    private readonly projectRepo: ProjectRepo,
    private readonly projects: ProjectsService,
    private readonly gateway: JobsGateway,
    @Inject(PATHS) private readonly paths: DataPaths,
  ) {}

  get(id: string): Job {
    const j = this.jobs.get(id);
    if (!j) throw new NotFoundException(`Job ${id} not found`);
    return j;
  }

  cancel(id: string): void {
    this.get(id);
    this.aborters.get(id)?.abort();
  }

  listByProject(projectId: string): Job[] {
    this.projects.mustGet(projectId);
    return this.jobs.listByProject(projectId);
  }

  /** Re-run a finished job as a fresh job with the same type and payload. */
  retry(id: string): Job {
    const old = this.get(id);
    if (old.status === 'queued' || old.status === 'running') {
      throw new BadRequestException(`Job ${id} is still ${old.status}`);
    }
    const payload = JSON.parse(old.payloadJson) as unknown;
    switch (old.type) {
      case 'transcribe':
        return this.startTranscribe(old.projectId, payload as TranscribeRequest);
      case 'export':
        return this.startExport(old.projectId, payload as ExportSettings);
      case 'silence':
        return this.startSilence(old.projectId, payload as SilenceRequest);
      case 'scenes':
        return this.startScenes(old.projectId, payload as ScenesRequest);
      case 'highlights':
        return this.startHighlights(old.projectId, payload as HighlightsRequest);
      case 'chapters':
        return this.startChapters(old.projectId, payload as ChaptersRequest);
      case 'metadata':
        return this.startMetadata(old.projectId, payload as MetadataRequest);
      default:
        throw new BadRequestException(`Job type ${old.type} cannot be retried`);
    }
  }

  startSilence(projectId: string, req: SilenceRequest): Job {
    this.projects.mustGet(projectId);
    const asset = this.assets.get(req.assetId);
    if (!asset) throw new BadRequestException(`Unknown asset ${req.assetId}`);
    return this.enqueue(projectId, 'silence', req, async (job) => {
      const ranges = await detectSilence(asset.srcPath, {
        thresholdDb: req.thresholdDb,
        minDurationMs: req.minDurationMs,
      });
      this.update(job.id, { progress: 0.9 });
      const now = Date.now();
      const rows: Marker[] = ranges.map((r) => ({
        id: crypto.randomUUID(),
        projectId,
        assetId: asset.id,
        kind: 'silence',
        startMs: r.startMs,
        endMs: r.endMs,
        label: null,
        dataJson: JSON.stringify({ confidence: r.confidence }),
        createdAt: now,
        updatedAt: now,
      }));
      this.markers.deleteWhere(projectId, 'silence', asset.id);
      this.markers.insertMany(rows);
    });
  }

  startScenes(projectId: string, req: ScenesRequest): Job {
    this.projects.mustGet(projectId);
    const asset = this.assets.get(req.assetId);
    if (!asset) throw new BadRequestException(`Unknown asset ${req.assetId}`);
    if (asset.kind !== 'video') {
      throw new BadRequestException('Scene detection needs a video asset');
    }
    return this.enqueue(projectId, 'scenes', req, async (job) => {
      const boundaries = await detectScenes(asset.srcPath, {
        threshold: req.threshold,
        minSceneMs: req.minSceneMs,
      });
      this.update(job.id, { progress: 0.5 });
      const now = Date.now();
      const rows: Marker[] = [];
      for (let i = 0; i < boundaries.length; i++) {
        const b = boundaries[i]!;
        const thumbnailPath = path.join(this.paths.assetsDir, `${asset.id}-scene-${i}.png`);
        try {
          // Grab the frame just after the cut so the thumb shows the new scene.
          await generateThumbnail(asset.srcPath, thumbnailPath, b.timeMs + 50);
        } catch {
          /* thumbnails are best-effort */
        }
        rows.push({
          id: crypto.randomUUID(),
          projectId,
          assetId: asset.id,
          kind: 'scene',
          startMs: b.timeMs,
          endMs: b.timeMs,
          label: null,
          dataJson: JSON.stringify({ score: b.score, thumbnailPath }),
          createdAt: now,
          updatedAt: now,
        });
        this.update(job.id, { progress: 0.5 + (0.5 * (i + 1)) / boundaries.length });
      }
      this.markers.deleteWhere(projectId, 'scene', asset.id);
      this.markers.insertMany(rows);
    });
  }

  startHighlights(projectId: string, req: HighlightsRequest): Job {
    this.projects.mustGet(projectId);
    const asset = this.assets.get(req.assetId);
    if (!asset) throw new BadRequestException(`Unknown asset ${req.assetId}`);
    return this.enqueue(projectId, 'highlights', req, async (job) => {
      const rms = await measureAudioRms(asset.srcPath, 1000);
      this.update(job.id, { progress: 0.6 });

      const sceneBoundaries = this.markers
        .list(projectId, { kind: 'scene', assetId: asset.id })
        .map((m) => ({
          timeMs: m.startMs,
          score: (JSON.parse(m.dataJson) as { score?: number }).score ?? 0.5,
        }));

      const timeline = this.timelines.load(projectId);
      const subtitleTrackIds = new Set(
        timeline.tracks.filter((t) => t.kind === 'subtitle').map((t) => t.id),
      );
      const speechTimeline = timeline.clips
        .filter((c) => subtitleTrackIds.has(c.trackId) && c.text)
        .map((c) => ({ startMs: c.startMs, endMs: c.startMs + c.durationMs }));
      const speech = timelineRangesToAssetRanges(timeline, asset.id, speechTimeline);

      const regions = scoreHighlights({
        durationMs: asset.durationMs,
        windowMs: req.windowMs,
        topN: req.topN,
        rms,
        sceneBoundaries,
        speech,
      });

      const now = Date.now();
      const rows: Marker[] = regions.map((r) => ({
        id: crypto.randomUUID(),
        projectId,
        assetId: asset.id,
        kind: 'highlight',
        startMs: r.startMs,
        endMs: r.endMs,
        label: r.reasons.join(', ') || null,
        dataJson: JSON.stringify({ score: r.score, reasons: r.reasons }),
        createdAt: now,
        updatedAt: now,
      }));
      this.markers.deleteWhere(projectId, 'highlight', asset.id);
      this.markers.insertMany(rows);
    });
  }

  startChapters(projectId: string, req: ChaptersRequest): Job {
    this.projects.mustGet(projectId);
    return this.enqueue(projectId, 'chapters', req, async (job) => {
      const timeline = this.timelines.load(projectId);

      // Scene boundaries mapped from asset time to timeline time through clips.
      const sceneBoundaries: number[] = [];
      for (const m of this.markers.list(projectId, { kind: 'scene' })) {
        if (!m.assetId) continue;
        for (const clip of timeline.clips) {
          if (clip.assetId !== m.assetId) continue;
          if (m.startMs >= clip.inMs && m.startMs < clip.inMs + clip.durationMs) {
            sceneBoundaries.push(clip.startMs + (m.startMs - clip.inMs));
          }
        }
      }

      const segments: ChapterSegment[] = this.transcripts
        .listByProject(projectId)
        .flatMap((t) => JSON.parse(t.segmentsJson) as ChapterSegment[]);

      const chapters = generateChapters({
        durationMs: timelineDurationMs(timeline),
        sceneBoundaries,
        segments,
        minChapterMs: req.minChapterMs,
        maxChapters: req.maxChapters,
      });
      this.update(job.id, { progress: 0.8 });

      const now = Date.now();
      const rows: Marker[] = chapters.map((c) => ({
        id: crypto.randomUUID(),
        projectId,
        assetId: null,
        kind: 'chapter',
        startMs: c.startMs,
        endMs: c.startMs,
        label: c.title,
        dataJson: '{}',
        createdAt: now,
        updatedAt: now,
      }));
      this.markers.deleteWhere(projectId, 'chapter');
      this.markers.insertMany(rows);
    });
  }

  startMetadata(projectId: string, req: MetadataRequest): Job {
    const project = this.projects.mustGet(projectId);
    return this.enqueue(projectId, 'metadata', req, async (job) => {
      const segments: ChapterSegment[] = this.transcripts
        .listByProject(projectId)
        .flatMap((t) => JSON.parse(t.segmentsJson) as ChapterSegment[]);
      if (segments.length === 0) {
        throw new Error('No transcript yet — transcribe an asset first');
      }
      this.update(job.id, { progress: 0.2 });
      const metadata = await generateMetadata(segments, this.paths.modelsDir, {
        fields: req.fields,
      });

      const settings = JSON.parse(project.settingsJson) as Record<string, unknown>;
      const existing = (settings.metadata ?? {}) as Record<string, unknown>;
      const fields = req.fields;
      const merged = fields
        ? {
            ...existing,
            ...Object.fromEntries(fields.map((f) => [f, metadata[f]])),
            keywords: metadata.keywords,
            source: metadata.source,
            generatedAt: metadata.generatedAt,
          }
        : metadata;
      this.projectRepo.setSettings(projectId, JSON.stringify({ ...settings, metadata: merged }));
    });
  }

  startTranscribe(projectId: string, req: TranscribeRequest): Job {
    this.projects.mustGet(projectId);
    const asset = this.assets.get(req.assetId);
    if (!asset) throw new BadRequestException(`Unknown asset ${req.assetId}`);
    return this.enqueue(projectId, 'transcribe', req, async (job, signal) => {
      const wavPath = path.join(this.paths.tmpDir, `${job.id}.wav`);
      await extractWav16kMono(asset.srcPath, wavPath);
      const { segments, words } = await transcribeWav(
        wavPath,
        this.paths.modelsDir,
        req.modelId ?? DEFAULT_WHISPER_MODEL,
        (p) => this.update(job.id, { progress: p }),
        signal,
      );
      this.transcripts.upsert({
        projectId,
        assetId: asset.id,
        language: null,
        segmentsJson: JSON.stringify(segments),
        wordsJson: JSON.stringify(words),
      });
      const clips = segmentsToSubtitleClips(segments, req.trackId);
      const timeline = this.timelines.load(projectId);
      if (!timeline.tracks.some((t) => t.id === req.trackId)) {
        throw new Error(`Track ${req.trackId} no longer exists`);
      }
      const withoutOld = timeline.clips.filter((c) => c.trackId !== req.trackId);
      this.timelines.saveAll(projectId, {
        ...timeline,
        clips: [...withoutOld, ...clips],
      });
    });
  }

  startExport(projectId: string, settings: ExportSettings): Job {
    this.projects.mustGet(projectId);
    return this.enqueue(projectId, 'export', settings, async (job, signal) => {
      const timeline = this.timelines.load(projectId);
      const assetMap = new Map<string, Asset>(
        this.assets.listByProject(projectId).map((a) => [a.id, a]),
      );
      const subtitleTrackIds = new Set(
        timeline.tracks.filter((t) => t.kind === 'subtitle' && !t.muted).map((t) => t.id),
      );
      // Karaoke word timings come from any transcript in the project; MVP
      // subtitle placement keeps clip times aligned with transcript times.
      const allWords: AssWord[] = this.transcripts
        .listByProject(projectId)
        .flatMap((t) => JSON.parse(t.wordsJson) as AssWord[]);
      const subEvents = timeline.clips
        .filter((c) => subtitleTrackIds.has(c.trackId) && c.text)
        .sort((a, b) => a.startMs - b.startMs)
        .map((c) => {
          const endMs = c.startMs + c.durationMs;
          return {
            startMs: c.startMs,
            endMs,
            text: c.text!,
            style: parseCaptionStyle(c.styleJson),
            words: allWords.filter((w) => w.startMs >= c.startMs && w.startMs < endMs),
          };
        });
      let subsPath: string | null = null;
      if (subEvents.length > 0) {
        subsPath = path.join(this.paths.tmpDir, `${job.id}.ass`);
        writeFileSync(
          subsPath,
          buildAss(subEvents, { playResX: settings.width, playResY: settings.height }),
        );
      }
      const totalMs = timelineDurationMs(timeline);
      const logoRegions = new Map<string, LogoRegion[]>();
      for (const m of this.markers.list(projectId, { kind: 'logo' })) {
        const region = m.assetId ? parseLogoRegion(m.dataJson) : null;
        if (!region || !m.assetId) continue;
        logoRegions.set(m.assetId, [...(logoRegions.get(m.assetId) ?? []), region]);
      }
      const args = buildExportArgs(timeline, assetMap, settings, subsPath, logoRegions);
      await runFfmpeg(
        args,
        (outMs) =>
          this.update(job.id, { progress: Math.min(1, totalMs ? outMs / totalMs : 0) }),
        signal,
      );
    });
  }

  private enqueue(
    projectId: string,
    type: Job['type'],
    payload: unknown,
    run: (job: Job, signal: AbortSignal) => Promise<void>,
  ): Job {
    const now = Date.now();
    const job: Job = {
      id: crypto.randomUUID(),
      projectId,
      type,
      status: 'queued',
      progress: 0,
      payloadJson: JSON.stringify(payload ?? {}),
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.create(job);
    this.gateway.broadcastJob(job);

    const aborter = new AbortController();
    this.aborters.set(job.id, aborter);

    const prev = this.chains.get(projectId) ?? Promise.resolve();
    const next = prev.then(async () => {
      if (aborter.signal.aborted) {
        this.update(job.id, { status: 'cancelled' });
        return;
      }
      this.update(job.id, { status: 'running' });
      try {
        await run(this.get(job.id), aborter.signal);
        this.update(job.id, { status: 'done', progress: 1 });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          this.update(job.id, { status: 'cancelled' });
        } else {
          this.update(job.id, {
            status: 'error',
            error: err instanceof Error ? err.message : String(err),
          });
        }
      } finally {
        this.aborters.delete(job.id);
      }
    });
    this.chains.set(projectId, next);
    return job;
  }

  private update(
    id: string,
    patch: Partial<Pick<Job, 'status' | 'progress' | 'error'>>,
  ): void {
    this.jobs.update(id, patch);
    const j = this.jobs.get(id);
    if (j) this.gateway.broadcastJob(j);
  }
}
