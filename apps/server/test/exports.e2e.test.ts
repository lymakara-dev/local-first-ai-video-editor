import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Timeline } from '@lfve/core';
import { probeMedia } from '@lfve/video';

let app: INestApplication;
let dataDir: string;
let fixtureMp4: string;

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: 'ignore' });
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
    p.on('error', reject);
  });
}

beforeAll(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'lfve-export-'));
  process.env.LFVE_DATA_DIR = dataDir;
  fixtureMp4 = path.join(dataDir, 'fixture.mp4');
  await run('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
    fixtureMp4,
  ]);
  const { AppModule } = await import('../src/app.module.js');
  const { WsAdapter } = await import('@nestjs/platform-ws');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useWebSocketAdapter(new WsAdapter(app));
  await app.init();
}, 60000);

afterAll(async () => {
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('export API', () => {
  it('renders a 9:16 fill export to a custom outputPath', async () => {
    const http = app.getHttpServer();
    const proj = await request(http).post('/projects').send({ name: 'E' }).expect(201);
    const projectId = proj.body.id as string;
    const imported = await request(http)
      .post(`/projects/${projectId}/assets`)
      .send({ srcPath: fixtureMp4 })
      .expect(201);
    const assetId = imported.body.id as string;

    const full = await request(http).get(`/projects/${projectId}/full`).expect(200);
    const timeline = full.body.timeline as Timeline;
    const videoTrack = timeline.tracks.find((t) => t.kind === 'video')!;
    const withClip: Timeline = {
      ...timeline,
      clips: [
        {
          id: crypto.randomUUID(),
          trackId: videoTrack.id,
          assetId,
          startMs: 0,
          durationMs: 1000,
          inMs: 0,
          text: null,
        },
      ],
    };
    await request(http)
      .put(`/projects/${projectId}/timeline`)
      .send({ timeline: withClip })
      .expect(204);

    // custom location in a directory that does not exist yet
    const outputPath = path.join(dataDir, 'custom', 'out', 'tiktok.mp4');
    const started = await request(http)
      .post(`/projects/${projectId}/export`)
      .send({ settings: { width: 720, height: 1280, fit: 'fill', outputPath } })
      .expect(201);
    expect(started.body.outputPath).toBe(outputPath);

    for (let i = 0; i < 300; i++) {
      const j = await request(http).get(`/jobs/${started.body.jobId}`).expect(200);
      if (j.body.status === 'done') break;
      if (j.body.status === 'error') throw new Error(j.body.error);
      await new Promise((r) => setTimeout(r, 100));
    }

    expect(existsSync(outputPath)).toBe(true);
    const meta = await probeMedia(outputPath);
    expect(meta.width).toBe(720);
    expect(meta.height).toBe(1280);

    // non-mp4 custom path is rejected up front
    await request(http)
      .post(`/projects/${projectId}/export`)
      .send({ settings: { outputPath: path.join(dataDir, 'nope.avi') } })
      .expect(400);
  }, 60000);

  it('exports with a logo region marker and allows patching its dataJson', async () => {
    const http = app.getHttpServer();
    const proj = await request(http).post('/projects').send({ name: 'L' }).expect(201);
    const projectId = proj.body.id as string;
    const imported = await request(http)
      .post(`/projects/${projectId}/assets`)
      .send({ srcPath: fixtureMp4 })
      .expect(201);
    const assetId = imported.body.id as string;

    const created = await request(http)
      .post(`/projects/${projectId}/markers`)
      .send({
        kind: 'logo',
        assetId,
        startMs: 0,
        endMs: 2000,
        dataJson: JSON.stringify({ x: 0.7, y: 0.1, w: 0.2, h: 0.2, method: 'delogo' }),
      })
      .expect(201);

    // dataJson is patchable (used to switch a region's method).
    const patched = await request(http)
      .patch(`/markers/${created.body.id}`)
      .send({ dataJson: JSON.stringify({ x: 0.7, y: 0.1, w: 0.2, h: 0.2, method: 'blur' }) })
      .expect(200);
    expect(JSON.parse(patched.body.dataJson as string).method).toBe('blur');

    const full = await request(http).get(`/projects/${projectId}/full`).expect(200);
    const timeline = full.body.timeline as Timeline;
    const videoTrack = timeline.tracks.find((t) => t.kind === 'video')!;
    const withClip: Timeline = {
      ...timeline,
      clips: [
        {
          id: crypto.randomUUID(),
          trackId: videoTrack.id,
          assetId,
          startMs: 0,
          durationMs: 1000,
          inMs: 0,
          text: null,
        },
      ],
    };
    await request(http)
      .put(`/projects/${projectId}/timeline`)
      .send({ timeline: withClip })
      .expect(204);

    const outputPath = path.join(dataDir, 'delogo-out.mp4');
    const started = await request(http)
      .post(`/projects/${projectId}/export`)
      .send({ settings: { width: 640, height: 360, outputPath } })
      .expect(201);

    for (let i = 0; i < 300; i++) {
      const j = await request(http).get(`/jobs/${started.body.jobId}`).expect(200);
      if (j.body.status === 'done') break;
      if (j.body.status === 'error') throw new Error(j.body.error);
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(existsSync(outputPath)).toBe(true);
  }, 60000);
});
