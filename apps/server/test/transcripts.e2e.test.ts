import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const run = promisify(execFile);

let app: INestApplication;
let dataDir: string;
let fixtureWav: string;

beforeAll(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'lfve-transcripts-'));
  process.env.LFVE_DATA_DIR = dataDir;
  fixtureWav = path.join(dataDir, 'f.wav');
  await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', fixtureWav]);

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

describe('transcripts API', () => {
  it('upserts via PATCH, gets, and exports srt/vtt/txt', async () => {
    const http = app.getHttpServer();
    const proj = await request(http).post('/projects').send({ name: 'T' }).expect(201);
    const projectId = proj.body.id as string;
    const imported = await request(http)
      .post(`/projects/${projectId}/assets`)
      .send({ srcPath: fixtureWav })
      .expect(201);
    const assetId = imported.body.id as string;

    // no transcript yet
    await request(http).get(`/projects/${projectId}/transcript/${assetId}`).expect(404);

    // upsert (import path)
    const segments = [
      { startMs: 0, endMs: 1000, text: 'Hello world.' },
      { startMs: 1200, endMs: 2000, text: 'Second line.' },
    ];
    const words = [
      { startMs: 0, endMs: 400, text: 'Hello' },
      { startMs: 400, endMs: 1000, text: 'world.' },
    ];
    await request(http)
      .patch(`/projects/${projectId}/transcript/${assetId}`)
      .send({ language: 'en', segments, words })
      .expect(200);

    const got = await request(http)
      .get(`/projects/${projectId}/transcript/${assetId}`)
      .expect(200);
    expect(JSON.parse(got.body.segmentsJson)).toEqual(segments);
    expect(JSON.parse(got.body.wordsJson)).toEqual(words);
    expect(got.body.language).toBe('en');

    // partial patch keeps the rest
    await request(http)
      .patch(`/projects/${projectId}/transcript/${assetId}`)
      .send({ segments: [{ startMs: 0, endMs: 500, text: 'Edited.' }] })
      .expect(200);
    const after = await request(http)
      .get(`/projects/${projectId}/transcript/${assetId}`)
      .expect(200);
    expect(JSON.parse(after.body.segmentsJson)).toHaveLength(1);
    expect(JSON.parse(after.body.wordsJson)).toEqual(words);

    // exports
    const srt = await request(http)
      .get(`/projects/${projectId}/transcript/${assetId}/export?format=srt`)
      .expect(200);
    expect(srt.text).toContain('00:00:00,000 --> 00:00:00,500');
    const vtt = await request(http)
      .get(`/projects/${projectId}/transcript/${assetId}/export?format=vtt`)
      .expect(200);
    expect(vtt.text.startsWith('WEBVTT')).toBe(true);
    const txt = await request(http)
      .get(`/projects/${projectId}/transcript/${assetId}/export?format=txt`)
      .expect(200);
    expect(txt.text).toBe('Edited.\n');

    // invalid format rejected
    await request(http)
      .get(`/projects/${projectId}/transcript/${assetId}/export?format=doc`)
      .expect(400);
  }, 30000);
});

describe('chapters API', () => {
  it('generates chapter markers from a seeded transcript and exports YouTube txt', async () => {
    const http = app.getHttpServer();
    const proj = await request(http).post('/projects').send({ name: 'C' }).expect(201);
    const projectId = proj.body.id as string;
    const imported = await request(http)
      .post(`/projects/${projectId}/assets`)
      .send({ srcPath: fixtureWav })
      .expect(201);
    const assetId = imported.body.id as string;

    // put a clip on the timeline so the timeline has a duration
    const full = await request(http).get(`/projects/${projectId}/full`).expect(200);
    const audioTrack = full.body.timeline.tracks.find(
      (t: { kind: string }) => t.kind === 'audio',
    );
    await request(http)
      .put(`/projects/${projectId}/timeline`)
      .send({
        timeline: {
          ...full.body.timeline,
          clips: [
            {
              id: crypto.randomUUID(),
              trackId: audioTrack.id,
              assetId,
              startMs: 0,
              durationMs: 120000,
              inMs: 0,
              text: null,
            },
          ],
        },
      })
      .expect(204);

    await request(http)
      .patch(`/projects/${projectId}/transcript/${assetId}`)
      .send({
        segments: [
          { startMs: 0, endMs: 10000, text: 'Welcome to the demo everyone.' },
          { startMs: 11000, endMs: 30000, text: 'Still the introduction here.' },
          { startMs: 45000, endMs: 70000, text: 'Second topic starts after a pause.' },
        ],
      })
      .expect(200);

    const started = await request(http)
      .post(`/projects/${projectId}/analyze/chapters`)
      .send({ minChapterMs: 10000 })
      .expect(201);
    const res = await request(http).get(`/jobs/${started.body.jobId}`);
    expect(res.status).toBe(200);
    for (let i = 0; i < 100; i++) {
      const j = await request(http).get(`/jobs/${started.body.jobId}`).expect(200);
      if (j.body.status === 'done') break;
      if (j.body.status === 'error') throw new Error(j.body.error);
      await new Promise((r) => setTimeout(r, 50));
    }

    const markers = await request(http)
      .get(`/projects/${projectId}/markers?kind=chapter`)
      .expect(200);
    expect(markers.body.map((m: { startMs: number }) => m.startMs)).toEqual([0, 45000]);
    expect(markers.body[0].label).toContain('Welcome to the demo');
    expect(markers.body[1].label).toContain('Second topic starts');

    const txt = await request(http)
      .get(`/projects/${projectId}/chapters/export`)
      .expect(200);
    expect(txt.text).toBe(
      '0:00 Welcome to the demo everyone\n0:45 Second topic starts after a pause\n',
    );
    const json = await request(http)
      .get(`/projects/${projectId}/chapters/export?format=json`)
      .expect(200);
    expect(json.body).toHaveLength(2);
  }, 30000);
});

describe('metadata API', () => {
  it('generates heuristic metadata from the transcript and merges manual edits', async () => {
    const http = app.getHttpServer();
    const proj = await request(http).post('/projects').send({ name: 'M' }).expect(201);
    const projectId = proj.body.id as string;
    const imported = await request(http)
      .post(`/projects/${projectId}/assets`)
      .send({ srcPath: fixtureWav })
      .expect(201);
    const assetId = imported.body.id as string;

    // metadata without a transcript errors the job
    const noTx = await request(http)
      .post(`/projects/${projectId}/analyze/metadata`)
      .send({})
      .expect(201);
    for (let i = 0; i < 100; i++) {
      const j = await request(http).get(`/jobs/${noTx.body.jobId}`).expect(200);
      if (j.body.status === 'error') {
        expect(j.body.error).toContain('No transcript');
        break;
      }
      if (j.body.status === 'done') throw new Error('expected error without transcript');
      await new Promise((r) => setTimeout(r, 50));
    }

    await request(http)
      .patch(`/projects/${projectId}/transcript/${assetId}`)
      .send({
        segments: [
          { startMs: 0, endMs: 5000, text: 'Today we build a rocket engine from scratch.' },
          { startMs: 5000, endMs: 10000, text: 'The rocket engine burns clean fuel.' },
        ],
      })
      .expect(200);

    const started = await request(http)
      .post(`/projects/${projectId}/analyze/metadata`)
      .send({})
      .expect(201);
    for (let i = 0; i < 100; i++) {
      const j = await request(http).get(`/jobs/${started.body.jobId}`).expect(200);
      if (j.body.status === 'done') break;
      if (j.body.status === 'error') throw new Error(j.body.error);
      await new Promise((r) => setTimeout(r, 50));
    }

    const full = await request(http).get(`/projects/${projectId}/full`).expect(200);
    const metadata = JSON.parse(full.body.project.settingsJson).metadata;
    expect(metadata.source).toBe('heuristic'); // no LLM cached in test env
    expect(metadata.title.toLowerCase()).toContain('rocket');
    expect(metadata.hook).toBe('Today we build a rocket engine from scratch.');
    expect(metadata.keywords).toContain('rocket');

    // manual edit merges without clobbering
    await request(http)
      .patch(`/projects/${projectId}/metadata`)
      .send({ title: 'My custom title' })
      .expect(200);
    const after = await request(http).get(`/projects/${projectId}/full`).expect(200);
    const edited = JSON.parse(after.body.project.settingsJson).metadata;
    expect(edited.title).toBe('My custom title');
    expect(edited.hook).toBe('Today we build a rocket engine from scratch.');
  }, 30000);
});
