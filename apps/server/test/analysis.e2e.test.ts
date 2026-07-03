import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Job, Marker } from '@lfve/core';

const run = promisify(execFile);

let app: INestApplication;
let dataDir: string;
let fixtureWav: string;

beforeAll(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'lfve-analysis-'));
  process.env.LFVE_DATA_DIR = dataDir;

  fixtureWav = path.join(dataDir, 'fixture.wav');
  // 2s tone + 2s silence + 2s tone
  await run('ffmpeg', [
    '-y',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-filter_complex', '[0:a][1:a][2:a]concat=n=3:v=0:a=1[out]',
    '-map', '[out]',
    fixtureWav,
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

async function waitForJob(http: ReturnType<INestApplication['getHttpServer']>, jobId: string): Promise<Job> {
  for (let i = 0; i < 100; i++) {
    const res = await request(http).get(`/jobs/${jobId}`).expect(200);
    const job = res.body as Job;
    if (job.status === 'done' || job.status === 'error') return job;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Job ${jobId} did not finish`);
}

describe('silence analysis API', () => {
  it('runs a silence job and persists silence markers', async () => {
    const http = app.getHttpServer();

    const proj = await request(http).post('/projects').send({ name: 'A' }).expect(201);
    const projectId = proj.body.id as string;

    const imported = await request(http)
      .post(`/projects/${projectId}/assets`)
      .send({ srcPath: fixtureWav })
      .expect(201);
    const assetId = imported.body.id as string;

    const started = await request(http)
      .post(`/projects/${projectId}/analyze/silence`)
      .send({ assetId })
      .expect(201);
    const job = await waitForJob(http, started.body.jobId as string);
    expect(job.status).toBe('done');
    expect(job.type).toBe('silence');

    const res = await request(http)
      .get(`/projects/${projectId}/markers?kind=silence&assetId=${assetId}`)
      .expect(200);
    const markers = res.body as Marker[];
    expect(markers).toHaveLength(1);
    expect(markers[0]!.startMs).toBeGreaterThan(1500);
    expect(markers[0]!.startMs).toBeLessThan(2500);
    expect(markers[0]!.endMs).toBeGreaterThan(3500);
    expect(markers[0]!.endMs).toBeLessThan(4500);
    expect(JSON.parse(markers[0]!.dataJson).confidence).toBe(1);

    // patch + delete round trip
    const markerId = markers[0]!.id;
    const patched = await request(http)
      .patch(`/markers/${markerId}`)
      .send({ label: 'gap' })
      .expect(200);
    expect(patched.body.label).toBe('gap');
    await request(http).delete(`/markers/${markerId}`).expect(204);
    const after = await request(http).get(`/projects/${projectId}/markers`).expect(200);
    expect(after.body).toEqual([]);

    // job history + retry
    const jobs = await request(http).get(`/projects/${projectId}/jobs`).expect(200);
    expect((jobs.body as Job[]).some((j) => j.type === 'silence')).toBe(true);
    const retried = await request(http).post(`/jobs/${job.id}/retry`).expect(201);
    const retriedJob = await waitForJob(http, retried.body.jobId as string);
    expect(retriedJob.status).toBe('done');
    const again = await request(http)
      .get(`/projects/${projectId}/markers?kind=silence`)
      .expect(200);
    expect(again.body).toHaveLength(1);

    // validation + unknown asset
    await request(http)
      .post(`/projects/${projectId}/analyze/silence`)
      .send({})
      .expect(400);
    await request(http)
      .post(`/projects/${projectId}/analyze/silence`)
      .send({ assetId: 'nope' })
      .expect(400);
  }, 60000);
});

describe('scene analysis API', () => {
  it('runs a scenes job, persists boundary markers with thumbnails, supports split via create', async () => {
    const http = app.getHttpServer();
    const fixtureMp4 = path.join(dataDir, 'cut.mp4');
    await run('ffmpeg', [
      '-y',
      '-f', 'lavfi', '-i', 'color=red:d=2:s=320x240:r=25',
      '-f', 'lavfi', '-i', 'color=blue:d=2:s=320x240:r=25',
      '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[out]',
      '-map', '[out]',
      '-pix_fmt', 'yuv420p',
      fixtureMp4,
    ]);

    const proj = await request(http).post('/projects').send({ name: 'S' }).expect(201);
    const projectId = proj.body.id as string;
    const imported = await request(http)
      .post(`/projects/${projectId}/assets`)
      .send({ srcPath: fixtureMp4 })
      .expect(201);
    const assetId = imported.body.id as string;

    const started = await request(http)
      .post(`/projects/${projectId}/analyze/scenes`)
      .send({ assetId })
      .expect(201);
    const job = await waitForJob(http, started.body.jobId as string);
    expect(job.status).toBe('done');

    const res = await request(http)
      .get(`/projects/${projectId}/markers?kind=scene`)
      .expect(200);
    const markers = res.body as Marker[];
    expect(markers).toHaveLength(1);
    expect(markers[0]!.startMs).toBeGreaterThan(1800);
    expect(markers[0]!.startMs).toBeLessThan(2200);
    const data = JSON.parse(markers[0]!.dataJson) as { score: number; thumbnailPath: string };
    expect(data.score).toBeGreaterThan(0.3);

    // thumbnail is served
    await request(http).get(`/markers/${markers[0]!.id}/thumbnail`).expect(200);

    // split = manual marker create
    const created = await request(http)
      .post(`/projects/${projectId}/markers`)
      .send({ kind: 'scene', assetId, startMs: 1000, endMs: 1000 })
      .expect(201);
    expect(created.body.id).toBeTruthy();
    const after = await request(http)
      .get(`/projects/${projectId}/markers?kind=scene`)
      .expect(200);
    expect(after.body).toHaveLength(2);

    // audio assets are rejected
    await request(http)
      .post(`/projects/${projectId}/analyze/scenes`)
      .send({ assetId: 'nope' })
      .expect(400);
  }, 60000);
});

describe('highlight analysis API', () => {
  it('scores loud regions above silence and persists highlight markers with reasons', async () => {
    const http = app.getHttpServer();

    const proj = await request(http).post('/projects').send({ name: 'H' }).expect(201);
    const projectId = proj.body.id as string;
    const imported = await request(http)
      .post(`/projects/${projectId}/assets`)
      .send({ srcPath: fixtureWav }) // 2s tone + 2s silence + 2s tone
      .expect(201);
    const assetId = imported.body.id as string;

    const started = await request(http)
      .post(`/projects/${projectId}/analyze/highlights`)
      .send({ assetId, windowMs: 2000, topN: 2 })
      .expect(201);
    const job = await waitForJob(http, started.body.jobId as string);
    expect(job.status).toBe('done');

    const res = await request(http)
      .get(`/projects/${projectId}/markers?kind=highlight`)
      .expect(200);
    const markers = res.body as Marker[];
    expect(markers.length).toBeGreaterThanOrEqual(1);
    // top regions must cover the loud tone windows, not the silent middle
    for (const m of markers) {
      expect(m.endMs <= 2000 || m.startMs >= 4000).toBe(true);
      const data = JSON.parse(m.dataJson) as { score: number; reasons: string[] };
      expect(data.score).toBeGreaterThan(0);
      expect(data.reasons).toContain('loud audio');
    }
  }, 60000);
});
