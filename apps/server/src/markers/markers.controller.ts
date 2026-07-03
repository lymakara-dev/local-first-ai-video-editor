import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { MarkerKindSchema } from '@lfve/core';
import { MarkerRepo } from '@lfve/db';
import { ZodPipe } from '../zod.pipe.js';
import { ProjectsService } from '../projects/projects.service.js';

const ListQuery = z.object({
  kind: MarkerKindSchema.optional(),
  assetId: z.string().optional(),
});

const PatchBody = z.object({
  label: z.string().nullable().optional(),
  startMs: z.number().int().nonnegative().optional(),
  endMs: z.number().int().nonnegative().optional(),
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
