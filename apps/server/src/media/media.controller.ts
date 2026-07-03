import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { Controller, Get, NotFoundException, Param, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AssetRepo } from '@lfve/db';
import { PATHS, type DataPaths } from '../paths.js';
import { Inject } from '@nestjs/common';

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.png': 'image/png',
};

/** Streams asset media to the renderer with HTTP Range support for seeking. */
@Controller('media')
export class MediaController {
  constructor(
    private readonly assets: AssetRepo,
    @Inject(PATHS) private readonly paths: DataPaths,
  ) {}

  @Get(':assetId')
  stream(@Param('assetId') assetId: string, @Req() req: Request, @Res() res: Response) {
    const asset = this.assets.get(assetId);
    if (!asset || !existsSync(asset.srcPath)) {
      throw new NotFoundException(`Asset ${assetId} not found`);
    }
    this.sendFile(asset.srcPath, req, res);
  }

  @Get(':assetId/thumbnail')
  thumbnail(
    @Param('assetId') assetId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const asset = this.assets.get(assetId);
    if (!asset?.thumbnailPath || !existsSync(asset.thumbnailPath)) {
      throw new NotFoundException(`No thumbnail for asset ${assetId}`);
    }
    this.sendFile(asset.thumbnailPath, req, res);
  }

  private sendFile(filePath: string, req: Request, res: Response): void {
    const { size } = statSync(filePath);
    const mime = MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', mime);

    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      const start = range[1] ? parseInt(range[1], 10) : size - parseInt(range[2]!, 10);
      const end = range[1] && range[2] ? parseInt(range[2], 10) : size - 1;
      if (start >= size || end >= size || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${size}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      res.setHeader('Content-Length', end - start + 1);
      createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.setHeader('Content-Length', size);
      createReadStream(filePath).pipe(res);
    }
  }
}
