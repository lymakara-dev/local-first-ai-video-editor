import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Asset, Clip, Marker, Timeline, Track } from '@lfve/core';
import {
  AssetRepo,
  JobRepo,
  MarkerRepo,
  ProjectRepo,
  TimelineRepo,
  TranscriptRepo,
  openDatabase,
} from './index.js';
import { MIGRATIONS } from './migrations.js';
import BetterSqlite3 from 'better-sqlite3';
import type Database from 'better-sqlite3';

let dir: string;
let db: Database.Database;
let projects: ProjectRepo;
let assets: AssetRepo;
let timelines: TimelineRepo;
let jobs: JobRepo;
let markers: MarkerRepo;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'lfve-db-'));
  db = openDatabase(path.join(dir, 'test.db'));
  projects = new ProjectRepo(db);
  assets = new AssetRepo(db);
  timelines = new TimelineRepo(db);
  jobs = new JobRepo(db);
  markers = new MarkerRepo(db);
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

function makeTrack(id: string, projectId: string, kind: Track['kind'], sortOrder: number): Track {
  return { id, projectId, kind, name: `${kind} 1`, sortOrder, muted: false, locked: false };
}

function makeClip(id: string, trackId: string, startMs: number): Clip {
  return { id, trackId, assetId: null, startMs, durationMs: 1000, inMs: 0, text: 'hi' };
}

describe('ProjectRepo', () => {
  it('creates, lists, gets, renames and deletes projects', () => {
    const p = projects.create('My Movie');
    expect(p.name).toBe('My Movie');
    expect(projects.list().map((x) => x.id)).toEqual([p.id]);
    projects.rename(p.id, 'Cut 2');
    expect(projects.get(p.id)?.name).toBe('Cut 2');
    projects.delete(p.id);
    expect(projects.get(p.id)).toBeNull();
    expect(projects.list()).toEqual([]);
  });

  it('setSettings persists settings_json', () => {
    const p = projects.create('P');
    projects.setSettings(p.id, '{"metadata":{"title":"T"}}');
    expect(projects.get(p.id)?.settingsJson).toBe('{"metadata":{"title":"T"}}');
  });
});

describe('TimelineRepo', () => {
  it('saves and loads tracks + clips preserving order and text', () => {
    const p = projects.create('P');
    const t: Timeline = {
      tracks: [
        makeTrack('t1', p.id, 'video', 0),
        makeTrack('t2', p.id, 'audio', 1),
        makeTrack('t3', p.id, 'subtitle', 2),
      ],
      clips: [makeClip('c1', 't1', 0), makeClip('c2', 't1', 2000), makeClip('c3', 't3', 500)],
    };
    timelines.saveAll(p.id, t);
    const loaded = timelines.load(p.id);
    expect(loaded.tracks.map((x) => x.id)).toEqual(['t1', 't2', 't3']);
    expect(loaded.clips.map((x) => x.id).sort()).toEqual(['c1', 'c2', 'c3']);
    expect(loaded.clips.find((c) => c.id === 'c3')?.text).toBe('hi');
    expect(loaded.tracks[0]?.muted).toBe(false);
  });

  it('round-trips clip styleJson (migration 004)', () => {
    const p = projects.create('P');
    const styled = {
      ...makeClip('c1', 't1', 0),
      styleJson: '{"animation":"karaoke"}',
    };
    timelines.saveAll(p.id, { tracks: [makeTrack('t1', p.id, 'subtitle', 0)], clips: [styled] });
    const loaded = timelines.load(p.id);
    expect(loaded.clips[0]?.styleJson).toBe('{"animation":"karaoke"}');
  });

  it('saveAll replaces previous state without duplicates', () => {
    const p = projects.create('P');
    const t1: Timeline = { tracks: [makeTrack('t1', p.id, 'video', 0)], clips: [makeClip('c1', 't1', 0)] };
    timelines.saveAll(p.id, t1);
    const t2: Timeline = { tracks: [makeTrack('t1', p.id, 'video', 0)], clips: [makeClip('c9', 't1', 100)] };
    timelines.saveAll(p.id, t2);
    const loaded = timelines.load(p.id);
    expect(loaded.clips.map((c) => c.id)).toEqual(['c9']);
    expect(loaded.tracks).toHaveLength(1);
  });
});

describe('AssetRepo', () => {
  it('inserts, lists, gets and deletes assets', () => {
    const p = projects.create('P');
    const a: Asset = {
      id: 'a1', projectId: p.id, kind: 'video', srcPath: '/tmp/x.mp4',
      durationMs: 5000, width: 1920, height: 1080, fps: 30,
      codecJson: '{}', thumbnailPath: null, createdAt: Date.now(),
    };
    assets.insert(a);
    expect(assets.listByProject(p.id)).toHaveLength(1);
    expect(assets.get('a1')?.width).toBe(1920);
    assets.delete('a1');
    expect(assets.get('a1')).toBeNull();
  });
});

describe('JobRepo', () => {
  it('creates, updates and reads jobs', () => {
    const p = projects.create('P');
    jobs.create({
      id: 'j1', projectId: p.id, type: 'export', status: 'queued', progress: 0,
      payloadJson: '{}', error: null, createdAt: Date.now(), updatedAt: Date.now(),
    });
    jobs.update('j1', { status: 'running', progress: 0.5 });
    const j = jobs.get('j1');
    expect(j?.status).toBe('running');
    expect(j?.progress).toBe(0.5);
    expect(jobs.listByProject(p.id)).toHaveLength(1);
  });
});

function makeMarker(id: string, projectId: string, over: Partial<Marker> = {}): Marker {
  const now = Date.now();
  return {
    id, projectId, assetId: null, kind: 'silence', startMs: 100, endMs: 500,
    label: null, dataJson: '{}', createdAt: now, updatedAt: now, ...over,
  };
}

describe('MarkerRepo', () => {
  it('inserts many, lists with kind/asset filters ordered by start', () => {
    const p = projects.create('P');
    assets.insert({
      id: 'a1', projectId: p.id, kind: 'video', srcPath: '/x.mp4', durationMs: 1,
      width: null, height: null, fps: null, codecJson: '{}', thumbnailPath: null,
      createdAt: Date.now(),
    });
    markers.insertMany([
      makeMarker('m2', p.id, { assetId: 'a1', startMs: 900, endMs: 1200 }),
      makeMarker('m1', p.id, { assetId: 'a1', startMs: 100, endMs: 500 }),
      makeMarker('m3', p.id, { kind: 'chapter', startMs: 0, endMs: 0, label: 'Intro' }),
    ]);
    expect(markers.list(p.id).map((m) => m.id)).toEqual(['m3', 'm1', 'm2']);
    expect(markers.list(p.id, { kind: 'silence' }).map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(markers.list(p.id, { assetId: 'a1' })).toHaveLength(2);
    expect(markers.list(p.id, { kind: 'chapter' })[0]?.label).toBe('Intro');
  });

  it('patches label and times, deletes single markers', () => {
    const p = projects.create('P');
    markers.insertMany([makeMarker('m1', p.id)]);
    markers.patch('m1', { label: 'quiet', startMs: 50 });
    const m = markers.get('m1');
    expect(m?.label).toBe('quiet');
    expect(m?.startMs).toBe(50);
    expect(m?.endMs).toBe(500);
    markers.delete('m1');
    expect(markers.get('m1')).toBeNull();
  });

  it('deleteWhere clears a kind scoped to an asset for re-analysis', () => {
    const p = projects.create('P');
    assets.insert({
      id: 'a1', projectId: p.id, kind: 'audio', srcPath: '/x.wav', durationMs: 1,
      width: null, height: null, fps: null, codecJson: '{}', thumbnailPath: null,
      createdAt: Date.now(),
    });
    markers.insertMany([
      makeMarker('m1', p.id, { assetId: 'a1' }),
      makeMarker('m2', p.id, { assetId: 'a1', kind: 'scene' }),
      makeMarker('m3', p.id, { kind: 'chapter' }),
    ]);
    markers.deleteWhere(p.id, 'silence', 'a1');
    expect(markers.list(p.id).map((m) => m.id).sort()).toEqual(['m2', 'm3']);
  });

  it('cascades on project and asset delete', () => {
    const p = projects.create('P');
    assets.insert({
      id: 'a1', projectId: p.id, kind: 'audio', srcPath: '/x.wav', durationMs: 1,
      width: null, height: null, fps: null, codecJson: '{}', thumbnailPath: null,
      createdAt: Date.now(),
    });
    markers.insertMany([
      makeMarker('m1', p.id, { assetId: 'a1' }),
      makeMarker('m2', p.id, { kind: 'chapter' }),
    ]);
    assets.delete('a1');
    expect(markers.list(p.id).map((m) => m.id)).toEqual(['m2']);
    projects.delete(p.id);
    expect(markers.list(p.id)).toEqual([]);
  });

  it('stores logo markers with a region dataJson', () => {
    const p = projects.create('P');
    assets.insert({
      id: 'a1', projectId: p.id, kind: 'video', srcPath: '/x.mp4', durationMs: 60000,
      width: 1920, height: 1080, fps: 30, codecJson: '{}', thumbnailPath: null,
      createdAt: Date.now(),
    });
    markers.insertMany([
      makeMarker('m1', p.id, {
        assetId: 'a1', kind: 'logo', startMs: 0, endMs: 60000,
        dataJson: JSON.stringify({ x: 0.8, y: 0.05, w: 0.15, h: 0.1, method: 'delogo' }),
      }),
    ]);
    const found = markers.list(p.id, { kind: 'logo', assetId: 'a1' });
    expect(found).toHaveLength(1);
    expect(JSON.parse(found[0]!.dataJson).method).toBe('delogo');
    markers.patch('m1', { dataJson: JSON.stringify({ x: 0.8, y: 0.05, w: 0.15, h: 0.1, method: 'blur' }) });
    expect(JSON.parse(markers.get('m1')!.dataJson).method).toBe('blur');
  });
});

describe('TranscriptRepo', () => {
  function seedAsset(projectId: string, id = 'a1') {
    assets.insert({
      id, projectId, kind: 'audio', srcPath: '/x.wav', durationMs: 1,
      width: null, height: null, fps: null, codecJson: '{}', thumbnailPath: null,
      createdAt: Date.now(),
    });
  }

  it('upserts one transcript per (project, asset)', () => {
    const p = projects.create('P');
    seedAsset(p.id);
    const transcripts = new TranscriptRepo(db);
    const first = transcripts.upsert({
      projectId: p.id, assetId: 'a1', language: 'en',
      segmentsJson: '[{"startMs":0}]', wordsJson: '[]',
    });
    const second = transcripts.upsert({
      projectId: p.id, assetId: 'a1', language: 'en',
      segmentsJson: '[{"startMs":5}]', wordsJson: '[{"startMs":5}]',
    });
    expect(second.id).toBe(first.id);
    const loaded = transcripts.get(p.id, 'a1');
    expect(loaded?.segmentsJson).toBe('[{"startMs":5}]');
    expect(transcripts.listByProject(p.id)).toHaveLength(1);
  });

  it('cascades with the asset and project', () => {
    const p = projects.create('P');
    seedAsset(p.id);
    const transcripts = new TranscriptRepo(db);
    transcripts.upsert({
      projectId: p.id, assetId: 'a1', language: null, segmentsJson: '[]', wordsJson: '[]',
    });
    assets.delete('a1');
    expect(transcripts.get(p.id, 'a1')).toBeNull();
  });
});

describe('migration 002', () => {
  it('upgrades a v1 database preserving jobs and allowing new job types', () => {
    const file = path.join(dir, 'v1.db');
    const raw = new BetterSqlite3(file);
    raw.pragma('journal_mode = WAL');
    raw.exec(MIGRATIONS[0]!);
    raw.pragma('user_version = 1');
    raw.prepare(
      `INSERT INTO projects (id, name, created_at, updated_at, settings_json) VALUES ('p1','P',1,1,'{}')`,
    ).run();
    raw.prepare(
      `INSERT INTO jobs (id, project_id, type, status, progress, payload_json, created_at, updated_at)
       VALUES ('j1','p1','export','done',1,'{}',1,1)`,
    ).run();
    raw.close();

    const upgraded = openDatabase(file);
    const j = new JobRepo(upgraded);
    expect(j.get('j1')?.type).toBe('export');
    j.create({
      id: 'j2', projectId: 'p1', type: 'silence', status: 'queued', progress: 0,
      payloadJson: '{}', error: null, createdAt: Date.now(), updatedAt: Date.now(),
    });
    expect(j.get('j2')?.type).toBe('silence');
    new MarkerRepo(upgraded).insertMany([makeMarker('m1', 'p1')]);
    expect(new MarkerRepo(upgraded).list('p1')).toHaveLength(1);
    upgraded.close();
  });
});

describe('cascade delete', () => {
  it('deleting a project removes tracks, clips, assets and jobs', () => {
    const p = projects.create('P');
    timelines.saveAll(p.id, {
      tracks: [makeTrack('t1', p.id, 'video', 0)],
      clips: [makeClip('c1', 't1', 0)],
    });
    assets.insert({
      id: 'a1', projectId: p.id, kind: 'audio', srcPath: '/x.wav', durationMs: 1,
      width: null, height: null, fps: null, codecJson: '{}', thumbnailPath: null,
      createdAt: Date.now(),
    });
    jobs.create({
      id: 'j1', projectId: p.id, type: 'transcribe', status: 'queued', progress: 0,
      payloadJson: '{}', error: null, createdAt: Date.now(), updatedAt: Date.now(),
    });
    projects.delete(p.id);
    expect(timelines.load(p.id)).toEqual({ tracks: [], clips: [] });
    expect(assets.listByProject(p.id)).toEqual([]);
    expect(jobs.listByProject(p.id)).toEqual([]);
  });
});
