import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { TranscriptRepo } from '@lfve/db';
import { segmentsToSrt, segmentsToTxt, segmentsToVtt } from '@lfve/video';
import { ZodPipe } from '../zod.pipe.js';
import { ProjectsService } from '../projects/projects.service.js';

const SegmentSchema = z.object({
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  text: z.string(),
});

const PatchBody = z.object({
  language: z.string().nullable().optional(),
  segments: z.array(SegmentSchema).optional(),
  words: z.array(SegmentSchema).optional(),
});

const ExportQuery = z.object({
  format: z.enum(['srt', 'vtt', 'txt']).default('srt'),
});

const MIME = { srt: 'application/x-subrip', vtt: 'text/vtt', txt: 'text/plain' } as const;

@ApiTags('transcripts')
@Controller()
export class TranscriptsController {
  constructor(
    private readonly transcripts: TranscriptRepo,
    private readonly projects: ProjectsService,
  ) {}

  @Get('projects/:id/transcript/:assetId')
  @ApiOperation({ summary: 'Get the transcript (segments + words) for an asset' })
  get(@Param('id') projectId: string, @Param('assetId') assetId: string) {
    this.projects.mustGet(projectId);
    const t = this.transcripts.get(projectId, assetId);
    if (!t) throw new NotFoundException(`No transcript for asset ${assetId}`);
    return t;
  }

  @Patch('projects/:id/transcript/:assetId')
  @ApiOperation({ summary: 'Upsert transcript content (also the import path)' })
  patch(
    @Param('id') projectId: string,
    @Param('assetId') assetId: string,
    @Body(new ZodPipe(PatchBody)) body: z.infer<typeof PatchBody>,
  ) {
    this.projects.mustGet(projectId);
    const existing = this.transcripts.get(projectId, assetId);
    return this.transcripts.upsert({
      projectId,
      assetId,
      language: body.language !== undefined ? body.language : (existing?.language ?? null),
      segmentsJson: body.segments
        ? JSON.stringify(body.segments)
        : (existing?.segmentsJson ?? '[]'),
      wordsJson: body.words ? JSON.stringify(body.words) : (existing?.wordsJson ?? '[]'),
    });
  }

  @Get('projects/:id/transcript/:assetId/export')
  @ApiOperation({ summary: 'Export the transcript as srt, vtt or txt' })
  export(
    @Param('id') projectId: string,
    @Param('assetId') assetId: string,
    @Query(new ZodPipe(ExportQuery)) query: z.infer<typeof ExportQuery>,
    @Res() res: Response,
  ) {
    this.projects.mustGet(projectId);
    const t = this.transcripts.get(projectId, assetId);
    if (!t) throw new NotFoundException(`No transcript for asset ${assetId}`);
    const segments = JSON.parse(t.segmentsJson) as {
      startMs: number;
      endMs: number;
      text: string;
    }[];
    const body =
      query.format === 'vtt'
        ? segmentsToVtt(segments)
        : query.format === 'txt'
          ? segmentsToTxt(segments)
          : segmentsToSrt(segments);
    res.setHeader('Content-Type', MIME[query.format]);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="transcript-${assetId}.${query.format}"`,
    );
    res.send(body);
  }
}
