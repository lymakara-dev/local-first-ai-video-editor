import { createReadStream, existsSync } from 'node:fs';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { Marker } from '@lfve/core';
import { MarkerKindSchema } from '@lfve/core';
import { MarkerRepo } from '@lfve/db';
import { ZodPipe } from '../zod.pipe.js';
import { ProjectsService } from '../projects/projects.service.js';

const ListQuery = z.object({
  kind: MarkerKindSchema.optional(),
  assetId: z.string().optional(),
});

const CreateBody = z.object({
  kind: MarkerKindSchema,
  assetId: z.string().nullable().default(null),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  label: z.string().nullable().default(null),
  dataJson: z.string().default('{}'),
});

const PatchBody = z.object({
  label: z.string().nullable().optional(),
  startMs: z.number().int().nonnegative().optional(),
  endMs: z.number().int().nonnegative().optional(),
  dataJson: z.string().optional(),
});

@ApiTags('markers')
@Controller()
export class MarkersController {
  constructor(
    private readonly markers: MarkerRepo,
    private readonly projects: ProjectsService,
  ) {}

  @Get('projects/:id/markers')
  @ApiOperation({ summary: 'List markers for a project, filterable by kind and asset' })
  list(
    @Param('id') projectId: string,
    @Query(new ZodPipe(ListQuery)) query: z.infer<typeof ListQuery>,
  ) {
    this.projects.mustGet(projectId);
    return this.markers.list(projectId, query);
  }

  @Post('projects/:id/markers')
  @ApiOperation({ summary: 'Create a marker (e.g. a manual scene split)' })
  create(
    @Param('id') projectId: string,
    @Body(new ZodPipe(CreateBody)) body: z.infer<typeof CreateBody>,
  ) {
    this.projects.mustGet(projectId);
    const now = Date.now();
    const marker: Marker = {
      id: crypto.randomUUID(),
      projectId,
      ...body,
      createdAt: now,
      updatedAt: now,
    };
    this.markers.insertMany([marker]);
    return marker;
  }

  @Get('markers/:id/thumbnail')
  @ApiOperation({ summary: 'Serve the thumbnail referenced by a marker dataJson.thumbnailPath' })
  thumbnail(@Param('id') id: string, @Res() res: Response) {
    const marker = this.markers.get(id);
    const thumbnailPath = marker
      ? ((JSON.parse(marker.dataJson) as { thumbnailPath?: string }).thumbnailPath ?? null)
      : null;
    if (!thumbnailPath || !existsSync(thumbnailPath)) {
      throw new NotFoundException(`No thumbnail for marker ${id}`);
    }
    res.setHeader('Content-Type', 'image/png');
    createReadStream(thumbnailPath).pipe(res);
  }

  @Get('projects/:id/chapters/export')
  @ApiOperation({ summary: 'Export chapters as YouTube-format txt or JSON' })
  exportChapters(
    @Param('id') projectId: string,
    @Query('format') format: string | undefined,
    @Res() res: Response,
  ) {
    this.projects.mustGet(projectId);
    const chapters = this.markers
      .list(projectId, { kind: 'chapter' })
      .map((m) => ({ startMs: m.startMs, title: m.label ?? 'Chapter' }));
    if (format === 'json') {
      res.setHeader('Content-Disposition', 'attachment; filename="chapters.json"');
      res.json(chapters);
      return;
    }
    const lines = chapters
      .map((c) => {
        const total = Math.floor(c.startMs / 1000);
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        const stamp =
          h > 0
            ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
            : `${m}:${String(s).padStart(2, '0')}`;
        return `${stamp} ${c.title}`;
      })
      .join('\n');
    res.setHeader('Content-Type', 'text/plain');
    res.setHeader('Content-Disposition', 'attachment; filename="chapters.txt"');
    res.send(lines + (lines ? '\n' : ''));
  }

  @Patch('markers/:id')
  @ApiOperation({ summary: 'Update a marker label or time range' })
  patch(
    @Param('id') id: string,
    @Body(new ZodPipe(PatchBody)) body: z.infer<typeof PatchBody>,
  ) {
    if (!this.markers.get(id)) throw new NotFoundException(`Marker ${id} not found`);
    this.markers.patch(id, body);
    return this.markers.get(id);
  }

  @Delete('markers/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a marker' })
  delete(@Param('id') id: string): void {
    if (!this.markers.get(id)) throw new NotFoundException(`Marker ${id} not found`);
    this.markers.delete(id);
  }
}
