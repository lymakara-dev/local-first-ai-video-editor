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
