import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Param,
  Put,
} from '@nestjs/common';
import { z } from 'zod';
import { TimelineSchema, timelineIsValid } from '@lfve/core';
import { TimelineRepo } from '@lfve/db';
import { ZodPipe } from '../zod.pipe.js';
import { ProjectsService } from '../projects/projects.service.js';

const SaveBody = z.object({ timeline: TimelineSchema });

@Controller()
export class TimelineController {
  constructor(
    private readonly timelines: TimelineRepo,
    private readonly projects: ProjectsService,
  ) {}

  @Put('projects/:id/timeline')
  @HttpCode(204)
  save(
    @Param('id') id: string,
    @Body(new ZodPipe(SaveBody)) body: z.infer<typeof SaveBody>,
  ): void {
    this.projects.mustGet(id);
    const timeline = {
      ...body.timeline,
      tracks: body.timeline.tracks.map((t) => ({ ...t, projectId: id })),
    };
    if (!timelineIsValid(timeline)) {
      throw new BadRequestException('Timeline has overlapping clips on a track');
    }
    this.timelines.saveAll(id, timeline);
  }
}
