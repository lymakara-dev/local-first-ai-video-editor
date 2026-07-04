import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../zod.pipe.js';
import { ProjectsService } from './projects.service.js';

const NameBody = z.object({ name: z.string().min(1).max(200) });

const MetadataBody = z.object({
  title: z.string().optional(),
  summary: z.string().optional(),
  hook: z.string().optional(),
  cta: z.string().optional(),
  keywords: z.array(z.string()).optional(),
});

@Controller('projects')
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Post()
  create(@Body(new ZodPipe(NameBody)) body: z.infer<typeof NameBody>) {
    return this.service.create(body.name);
  }

  @Patch(':id')
  rename(
    @Param('id') id: string,
    @Body(new ZodPipe(NameBody)) body: z.infer<typeof NameBody>,
  ) {
    return this.service.rename(id, body.name);
  }

  @Delete(':id')
  delete(@Param('id') id: string) {
    this.service.delete(id);
    return { ok: true };
  }

  @Get(':id/full')
  full(@Param('id') id: string) {
    return this.service.full(id);
  }

  @Patch(':id/metadata')
  patchMetadata(
    @Param('id') id: string,
    @Body(new ZodPipe(MetadataBody)) body: z.infer<typeof MetadataBody>,
  ) {
    return this.service.patchMetadata(id, body);
  }
}
