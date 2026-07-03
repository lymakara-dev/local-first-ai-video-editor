import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Asset, ExportSettings, Job } from '@lfve/core';
import { timelineDurationMs } from '@lfve/core';
import { AssetRepo, JobRepo, TimelineRepo } from '@lfve/db';
import {
  buildExportArgs,
  extractWav16kMono,
  runFfmpeg,
  segmentsToSrt,
} from '@lfve/video';
import { DEFAULT_WHISPER_MODEL, segmentsToSubtitleClips, transcribeWav } from '@lfve/ai';
import { PATHS, type DataPaths } from '../paths.js';
import { ProjectsService } from '../projects/projects.service.js';
import { JobsGateway } from './jobs.gateway.js';

export interface TranscribeRequest {
  assetId: string;
  trackId: string;
  modelId?: string;
}

@Injectable()
export class JobsService {
  private readonly aborters = new Map<string, AbortController>();
  private readonly chains = new Map<string, Promise<void>>();

  constructor(
    private readonly jobs: JobRepo,
    private readonly assets: AssetRepo,
    private readonly timelines: TimelineRepo,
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

  startTranscribe(projectId: string, req: TranscribeRequest): Job {
    this.projects.mustGet(projectId);
    const asset = this.assets.get(req.assetId);
    if (!asset) throw new BadRequestException(`Unknown asset ${req.assetId}`);
    return this.enqueue(projectId, 'transcribe', req, async (job, signal) => {
      const wavPath = path.join(this.paths.tmpDir, `${job.id}.wav`);
      await extractWav16kMono(asset.srcPath, wavPath);
      const segments = await transcribeWav(
        wavPath,
        this.paths.modelsDir,
        req.modelId ?? DEFAULT_WHISPER_MODEL,
        (p) => this.update(job.id, { progress: p }),
        signal,
      );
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
      const subs = timeline.clips
        .filter((c) => subtitleTrackIds.has(c.trackId) && c.text)
        .sort((a, b) => a.startMs - b.startMs)
        .map((c) => ({ startMs: c.startMs, endMs: c.startMs + c.durationMs, text: c.text! }));
      let srtPath: string | null = null;
      if (subs.length > 0) {
        srtPath = path.join(this.paths.tmpDir, `${job.id}.srt`);
        writeFileSync(srtPath, segmentsToSrt(subs));
      }
      const totalMs = timelineDurationMs(timeline);
      const args = buildExportArgs(timeline, assetMap, settings, srtPath);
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
