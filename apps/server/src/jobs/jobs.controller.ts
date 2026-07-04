import { mkdirSync } from 'node:fs';
import path from 'node:path';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import { ExportSettingsSchema } from '@lfve/core';
import { ZodPipe } from '../zod.pipe.js';
import { PATHS, type DataPaths } from '../paths.js';
import { JobsService } from './jobs.service.js';

const TranscribeBody = z.object({
  assetId: z.string(),
  trackId: z.string(),
  modelId: z.string().optional(),
});

const ExportBody = z.object({
  settings: ExportSettingsSchema.partial().default({}),
});

@Controller()
export class JobsController {
  constructor(
    private readonly service: JobsService,
    @Inject(PATHS) private readonly paths: DataPaths,
  ) {}

  @Post('projects/:id/transcribe')
  transcribe(
    @Param('id') projectId: string,
    @Body(new ZodPipe(TranscribeBody)) body: z.infer<typeof TranscribeBody>,
  ) {
    const job = this.service.startTranscribe(projectId, body);
    return { jobId: job.id };
  }

  @Post('projects/:id/export')
  export(
    @Param('id') projectId: string,
    @Body(new ZodPipe(ExportBody)) body: z.infer<typeof ExportBody>,
  ) {
    const s = body.settings;
    if (s.outputPath !== undefined && !s.outputPath.toLowerCase().endsWith('.mp4')) {
      throw new BadRequestException('outputPath must end with .mp4');
    }
    const settings = ExportSettingsSchema.parse({
      width: s.width ?? 1920,
      height: s.height ?? 1080,
      fps: s.fps ?? 30,
      crf: s.crf ?? 20,
      preset: s.preset ?? 'medium',
      fit: s.fit ?? 'fit',
      outputPath:
        s.outputPath ?? path.join(this.paths.exportsDir, `export-${Date.now()}.mp4`),
    });
    mkdirSync(path.dirname(settings.outputPath), { recursive: true });
    const job = this.service.startExport(projectId, settings);
    return { jobId: job.id, outputPath: settings.outputPath };
  }

  @Get('projects/:id/jobs')
  listByProject(@Param('id') projectId: string) {
    return this.service.listByProject(projectId);
  }

  @Get('jobs/:id')
  get(@Param('id') id: string) {
    return this.service.get(id);
  }

  @Post('jobs/:id/retry')
  retry(@Param('id') id: string) {
    const job = this.service.retry(id);
    return { jobId: job.id };
  }

  @Post('jobs/:id/cancel')
  @HttpCode(204)
  cancel(@Param('id') id: string): void {
    this.service.cancel(id);
  }
}
