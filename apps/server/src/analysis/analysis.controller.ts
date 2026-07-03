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
}
