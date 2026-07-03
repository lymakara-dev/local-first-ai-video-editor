import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Asset, Clip, Timeline, Track } from '@lfve/core';
import { AssetRepo, JobRepo, ProjectRepo, TimelineRepo, openDatabase } from './index.js';
import type Database from 'better-sqlite3';

let dir: string;
let db: Database.Database;
let projects: ProjectRepo;
let assets: AssetRepo;
let timelines: TimelineRepo;
let jobs: JobRepo;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'lfve-db-'));
  db = openDatabase(path.join(dir, 'test.db'));
  projects = new ProjectRepo(db);
  assets = new AssetRepo(db);
  timelines = new TimelineRepo(db);
  jobs = new JobRepo(db);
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
