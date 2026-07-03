import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Timeline } from '@lfve/core';

let app: INestApplication;
let dataDir: string;

beforeAll(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'lfve-server-'));
  process.env.LFVE_DATA_DIR = dataDir;
  const { AppModule } = await import('../src/app.module.js');
  const { WsAdapter } = await import('@nestjs/platform-ws');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useWebSocketAdapter(new WsAdapter(app));
  await app.init();
});

afterAll(async () => {
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('projects API', () => {
  it('supports the full project lifecycle', async () => {
    const http = app.getHttpServer();

    // create
    const created = await request(http).post('/projects').send({ name: 'Test' }).expect(201);
    const id = created.body.id as string;
    expect(created.body.name).toBe('Test');

    // list
    const list = await request(http).get('/projects').expect(200);
    expect(list.body.map((p: { id: string }) => p.id)).toContain(id);

    // full view creates default tracks
    const full = await request(http).get(`/projects/${id}/full`).expect(200);
    expect(full.body.project.id).toBe(id);
    expect(full.body.timeline.tracks).toHaveLength(3);
    expect(full.body.timeline.tracks.map((t: { kind: string }) => t.kind).sort()).toEqual([
      'audio',
      'subtitle',
      'video',
    ]);
    expect(full.body.assets).toEqual([]);

    // save a timeline with one subtitle clip
    const timeline = full.body.timeline as Timeline;
    const subTrack = timeline.tracks.find((t) => t.kind === 'subtitle')!;
    const withClip: Timeline = {
      ...timeline,
      clips: [
        {
          id: crypto.randomUUID(),
          trackId: subTrack.id,
          assetId: null,
          startMs: 0,
          durationMs: 1000,
          inMs: 0,
          text: 'hello',
        },
      ],
    };
    await request(http).put(`/projects/${id}/timeline`).send({ timeline: withClip }).expect(204);

    const reloaded = await request(http).get(`/projects/${id}/full`).expect(200);
    expect(reloaded.body.timeline.clips).toHaveLength(1);
    expect(reloaded.body.timeline.clips[0].text).toBe('hello');

    // rename
    await request(http).patch(`/projects/${id}`).send({ name: 'Cut 2' }).expect(200);

    // invalid bodies rejected
    await request(http).post('/projects').send({}).expect(400);
    await request(http)
      .put(`/projects/${id}/timeline`)
      .send({ timeline: { tracks: 'nope', clips: [] } })
      .expect(400);

    // delete
    await request(http).delete(`/projects/${id}`).expect(200);
    await request(http).get(`/projects/${id}/full`).expect(404);
  });
});
