import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import type { Asset } from '@lfve/core';
import { AssetRepo } from '@lfve/db';
import { generateThumbnail, probeMedia } from '@lfve/video';
import { ZodPipe } from '../zod.pipe.js';
import { ProjectsService } from '../projects/projects.service.js';
import { PATHS, type DataPaths } from '../paths.js';

const ImportBody = z.object({ srcPath: z.string().min(1) });

@Controller()
export class AssetsController {
  constructor(
    private readonly assets: AssetRepo,
    private readonly projects: ProjectsService,
    @Inject(PATHS) private readonly paths: DataPaths,
  ) {}

  @Post('projects/:id/assets')
  async import(
    @Param('id') projectId: string,
    @Body(new ZodPipe(ImportBody)) body: z.infer<typeof ImportBody>,
  ): Promise<Asset> {
    this.projects.mustGet(projectId);
    if (!existsSync(body.srcPath)) {
      throw new BadRequestException(`File not found: ${body.srcPath}`);
    }
    let info;
    try {
      info = await probeMedia(body.srcPath);
    } catch (err) {
      throw new BadRequestException(
        `Not a decodable media file: ${err instanceof Error ? err.message : err}`,
      );
    }
    const id = crypto.randomUUID();
    let thumbnailPath: string | null = null;
    if (info.kind === 'video') {
      thumbnailPath = path.join(this.paths.assetsDir, `${id}.png`);
      const at = Math.min(1000, Math.max(0, info.durationMs / 2));
      try {
        await generateThumbnail(body.srcPath, thumbnailPath, at);
      } catch {
        thumbnailPath = null;
      }
    }
    const asset: Asset = {
      id,
      projectId,
      kind: info.kind,
      srcPath: body.srcPath,
      durationMs: info.durationMs,
      width: info.width,
      height: info.height,
      fps: info.fps,
      codecJson: info.codecJson,
      thumbnailPath,
      createdAt: Date.now(),
    };
    this.assets.insert(asset);
    return asset;
  }

  @Delete('assets/:id')
  delete(@Param('id') id: string) {
    this.assets.delete(id);
    return { ok: true };
  }
}
