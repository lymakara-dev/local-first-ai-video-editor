import { Body, Controller, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ZodPipe } from '../zod.pipe.js';
import { JobsService } from '../jobs/jobs.service.js';

const SilenceBody = z.object({
  assetId: z.string(),
  thresholdDb: z.number().min(-90).max(0).optional(),
  minDurationMs: z.number().int().positive().optional(),
});

const ScenesBody = z.object({
  assetId: z.string(),
  threshold: z.number().min(0).max(1).optional(),
  minSceneMs: z.number().int().positive().optional(),
});

const HighlightsBody = z.object({
  assetId: z.string(),
  windowMs: z.number().int().positive().optional(),
  topN: z.number().int().positive().max(50).optional(),
});

const ChaptersBody = z.object({
  minChapterMs: z.number().int().positive().optional(),
  maxChapters: z.number().int().positive().max(100).optional(),
});

const MetadataBody = z.object({
  fields: z.array(z.enum(['title', 'summary', 'hook', 'cta'])).optional(),
});

@ApiTags('analysis')
@Controller()
export class AnalysisController {
  constructor(private readonly jobs: JobsService) {}

  @Post('projects/:id/analyze/silence')
  @ApiOperation({ summary: 'Detect silent ranges in an asset; results become silence markers' })
  silence(
    @Param('id') projectId: string,
    @Body(new ZodPipe(SilenceBody)) body: z.infer<typeof SilenceBody>,
  ) {
    const job = this.jobs.startSilence(projectId, body);
    return { jobId: job.id };
  }

  @Post('projects/:id/analyze/scenes')
  @ApiOperation({ summary: 'Detect scene changes in a video asset; results become scene markers' })
  scenes(
    @Param('id') projectId: string,
    @Body(new ZodPipe(ScenesBody)) body: z.infer<typeof ScenesBody>,
  ) {
    const job = this.jobs.startScenes(projectId, body);
    return { jobId: job.id };
  }

  @Post('projects/:id/analyze/highlights')
  @ApiOperation({ summary: 'Score highlight regions from loudness, cuts and speech density' })
  highlights(
    @Param('id') projectId: string,
    @Body(new ZodPipe(HighlightsBody)) body: z.infer<typeof HighlightsBody>,
  ) {
    const job = this.jobs.startHighlights(projectId, body);
    return { jobId: job.id };
  }

  @Post('projects/:id/analyze/chapters')
  @ApiOperation({ summary: 'Generate chapter markers from scenes and transcript pauses' })
  chapters(
    @Param('id') projectId: string,
    @Body(new ZodPipe(ChaptersBody)) body: z.infer<typeof ChaptersBody>,
  ) {
    const job = this.jobs.startChapters(projectId, body);
    return { jobId: job.id };
  }

  @Post('projects/:id/analyze/metadata')
  @ApiOperation({ summary: 'Generate title/summary/hook/CTA/keywords from the transcript' })
  metadata(
    @Param('id') projectId: string,
    @Body(new ZodPipe(MetadataBody)) body: z.infer<typeof MetadataBody>,
  ) {
    const job = this.jobs.startMetadata(projectId, body);
    return { jobId: job.id };
  }
}
