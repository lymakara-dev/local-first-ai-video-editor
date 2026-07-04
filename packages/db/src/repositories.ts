import type Database from 'better-sqlite3';
import type { Asset, Clip, Job, Marker, Project, Timeline, Track, Transcript } from '@lfve/core';

type Row = Record<string, unknown>;

function rowToProject(r: Row): Project {
  return {
    id: r.id as string,
    name: r.name as string,
    createdAt: r.created_at as number,
    updatedAt: r.updated_at as number,
    settingsJson: r.settings_json as string,
  };
}

function rowToAsset(r: Row): Asset {
  return {
    id: r.id as string,
    projectId: r.project_id as string,
    kind: r.kind as Asset['kind'],
    srcPath: r.src_path as string,
    durationMs: r.duration_ms as number,
    width: (r.width ?? null) as number | null,
    height: (r.height ?? null) as number | null,
    fps: (r.fps ?? null) as number | null,
    codecJson: r.codec_json as string,
    thumbnailPath: (r.thumbnail_path ?? null) as string | null,
    createdAt: r.created_at as number,
  };
}

function rowToTrack(r: Row): Track {
  return {
    id: r.id as string,
    projectId: r.project_id as string,
    kind: r.kind as Track['kind'],
    name: r.name as string,
    sortOrder: r.sort_order as number,
    muted: r.muted === 1,
    locked: r.locked === 1,
  };
}

function rowToClip(r: Row): Clip {
  return {
    id: r.id as string,
    trackId: r.track_id as string,
    assetId: (r.asset_id ?? null) as string | null,
    startMs: r.start_ms as number,
    durationMs: r.duration_ms as number,
    inMs: r.in_ms as number,
    text: (r.text ?? null) as string | null,
    styleJson: (r.style_json ?? null) as string | null,
  };
}

function rowToJob(r: Row): Job {
  return {
    id: r.id as string,
    projectId: r.project_id as string,
    type: r.type as Job['type'],
    status: r.status as Job['status'],
    progress: r.progress as number,
    payloadJson: r.payload_json as string,
    error: (r.error ?? null) as string | null,
    createdAt: r.created_at as number,
    updatedAt: r.updated_at as number,
  };
}

export class ProjectRepo {
  constructor(private db: Database.Database) {}

  create(name: string): Project {
    const now = Date.now();
    const p: Project = {
      id: crypto.randomUUID(),
      name,
      createdAt: now,
      updatedAt: now,
      settingsJson: '{}',
    };
    this.db
      .prepare(
        'INSERT INTO projects (id, name, created_at, updated_at, settings_json) VALUES (?, ?, ?, ?, ?)',
      )
      .run(p.id, p.name, p.createdAt, p.updatedAt, p.settingsJson);
    return p;
  }

  list(): Project[] {
    return (
      this.db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all() as Row[]
    ).map(rowToProject);
  }

  get(id: string): Project | null {
    const r = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as
      | Row
      | undefined;
    return r ? rowToProject(r) : null;
  }

  rename(id: string, name: string): void {
    this.db
      .prepare('UPDATE projects SET name = ?, updated_at = ? WHERE id = ?')
      .run(name, Date.now(), id);
  }

  touch(id: string): void {
    this.db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(Date.now(), id);
  }

  setSettings(id: string, settingsJson: string): void {
    this.db
      .prepare('UPDATE projects SET settings_json = ?, updated_at = ? WHERE id = ?')
      .run(settingsJson, Date.now(), id);
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  }
}

export class AssetRepo {
  constructor(private db: Database.Database) {}

  insert(a: Asset): void {
    this.db
      .prepare(
        `INSERT INTO assets (id, project_id, kind, src_path, duration_ms, width, height, fps, codec_json, thumbnail_path, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        a.id,
        a.projectId,
        a.kind,
        a.srcPath,
        a.durationMs,
        a.width,
        a.height,
        a.fps,
        a.codecJson,
        a.thumbnailPath,
        a.createdAt,
      );
  }

  listByProject(projectId: string): Asset[] {
    return (
      this.db
        .prepare('SELECT * FROM assets WHERE project_id = ? ORDER BY created_at')
        .all(projectId) as Row[]
    ).map(rowToAsset);
  }

  get(id: string): Asset | null {
    const r = this.db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as
      | Row
      | undefined;
    return r ? rowToAsset(r) : null;
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM assets WHERE id = ?').run(id);
  }
}

export class TimelineRepo {
  constructor(private db: Database.Database) {}

  load(projectId: string): Timeline {
    const tracks = (
      this.db
        .prepare('SELECT * FROM tracks WHERE project_id = ? ORDER BY sort_order')
        .all(projectId) as Row[]
    ).map(rowToTrack);
    const clips = (
      this.db
        .prepare(
          `SELECT clips.* FROM clips
           JOIN tracks ON tracks.id = clips.track_id
           WHERE tracks.project_id = ?
           ORDER BY clips.start_ms`,
        )
        .all(projectId) as Row[]
    ).map(rowToClip);
    return { tracks, clips };
  }

  saveAll(projectId: string, t: Timeline): void {
    const run = this.db.transaction(() => {
      this.db.prepare('DELETE FROM tracks WHERE project_id = ?').run(projectId);
      const insTrack = this.db.prepare(
        `INSERT INTO tracks (id, project_id, kind, name, sort_order, muted, locked)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const tr of t.tracks) {
        insTrack.run(
          tr.id,
          projectId,
          tr.kind,
          tr.name,
          tr.sortOrder,
          tr.muted ? 1 : 0,
          tr.locked ? 1 : 0,
        );
      }
      const insClip = this.db.prepare(
        `INSERT INTO clips (id, track_id, asset_id, start_ms, duration_ms, in_ms, text, style_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const c of t.clips) {
        insClip.run(
          c.id,
          c.trackId,
          c.assetId,
          c.startMs,
          c.durationMs,
          c.inMs,
          c.text,
          c.styleJson ?? null,
        );
      }
    });
    run();
  }
}

function rowToMarker(r: Row): Marker {
  return {
    id: r.id as string,
    projectId: r.project_id as string,
    assetId: (r.asset_id ?? null) as string | null,
    kind: r.kind as Marker['kind'],
    startMs: r.start_ms as number,
    endMs: r.end_ms as number,
    label: (r.label ?? null) as string | null,
    dataJson: r.data_json as string,
    createdAt: r.created_at as number,
    updatedAt: r.updated_at as number,
  };
}

export class MarkerRepo {
  constructor(private db: Database.Database) {}

  insertMany(markers: Marker[]): void {
    const ins = this.db.prepare(
      `INSERT INTO markers (id, project_id, asset_id, kind, start_ms, end_ms, label, data_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const run = this.db.transaction(() => {
      for (const m of markers) {
        ins.run(
          m.id,
          m.projectId,
          m.assetId,
          m.kind,
          m.startMs,
          m.endMs,
          m.label,
          m.dataJson,
          m.createdAt,
          m.updatedAt,
        );
      }
    });
    run();
  }

  list(projectId: string, filter: { kind?: Marker['kind']; assetId?: string } = {}): Marker[] {
    let sql = 'SELECT * FROM markers WHERE project_id = ?';
    const params: unknown[] = [projectId];
    if (filter.kind) {
      sql += ' AND kind = ?';
      params.push(filter.kind);
    }
    if (filter.assetId) {
      sql += ' AND asset_id = ?';
      params.push(filter.assetId);
    }
    sql += ' ORDER BY start_ms';
    return (this.db.prepare(sql).all(...params) as Row[]).map(rowToMarker);
  }

  get(id: string): Marker | null {
    const r = this.db.prepare('SELECT * FROM markers WHERE id = ?').get(id) as Row | undefined;
    return r ? rowToMarker(r) : null;
  }

  patch(
    id: string,
    patch: Partial<Pick<Marker, 'label' | 'startMs' | 'endMs' | 'dataJson'>>,
  ): void {
    const existing = this.get(id);
    if (!existing) return;
    this.db
      .prepare(
        'UPDATE markers SET label = ?, start_ms = ?, end_ms = ?, data_json = ?, updated_at = ? WHERE id = ?',
      )
      .run(
        patch.label !== undefined ? patch.label : existing.label,
        patch.startMs ?? existing.startMs,
        patch.endMs ?? existing.endMs,
        patch.dataJson ?? existing.dataJson,
        Date.now(),
        id,
      );
  }

  delete(id: string): void {
    this.db.prepare('DELETE FROM markers WHERE id = ?').run(id);
  }

  /** Delete all markers of a kind (optionally scoped to one asset), e.g. before re-analysis. */
  deleteWhere(projectId: string, kind: Marker['kind'], assetId?: string): void {
    if (assetId) {
      this.db
        .prepare('DELETE FROM markers WHERE project_id = ? AND kind = ? AND asset_id = ?')
        .run(projectId, kind, assetId);
    } else {
      this.db
        .prepare('DELETE FROM markers WHERE project_id = ? AND kind = ?')
        .run(projectId, kind);
    }
  }
}

function rowToTranscript(r: Row): Transcript {
  return {
    id: r.id as string,
    projectId: r.project_id as string,
    assetId: r.asset_id as string,
    language: (r.language ?? null) as string | null,
    segmentsJson: r.segments_json as string,
    wordsJson: r.words_json as string,
    createdAt: r.created_at as number,
    updatedAt: r.updated_at as number,
  };
}

export class TranscriptRepo {
  constructor(private db: Database.Database) {}

  /** Insert or replace the transcript for (project, asset). */
  upsert(t: Omit<Transcript, 'id' | 'createdAt' | 'updatedAt'>): Transcript {
    const existing = this.get(t.projectId, t.assetId);
    const now = Date.now();
    if (existing) {
      this.db
        .prepare(
          'UPDATE transcripts SET language = ?, segments_json = ?, words_json = ?, updated_at = ? WHERE id = ?',
        )
        .run(t.language, t.segmentsJson, t.wordsJson, now, existing.id);
      return { ...existing, ...t, updatedAt: now };
    }
    const row: Transcript = {
      id: crypto.randomUUID(),
      ...t,
      createdAt: now,
      updatedAt: now,
    };
    this.db
      .prepare(
        `INSERT INTO transcripts (id, project_id, asset_id, language, segments_json, words_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        row.projectId,
        row.assetId,
        row.language,
        row.segmentsJson,
        row.wordsJson,
        row.createdAt,
        row.updatedAt,
      );
    return row;
  }

  get(projectId: string, assetId: string): Transcript | null {
    const r = this.db
      .prepare('SELECT * FROM transcripts WHERE project_id = ? AND asset_id = ?')
      .get(projectId, assetId) as Row | undefined;
    return r ? rowToTranscript(r) : null;
  }

  listByProject(projectId: string): Transcript[] {
    return (
      this.db
        .prepare('SELECT * FROM transcripts WHERE project_id = ? ORDER BY created_at')
        .all(projectId) as Row[]
    ).map(rowToTranscript);
  }
}

export class JobRepo {
  constructor(private db: Database.Database) {}

  create(j: Job): void {
    this.db
      .prepare(
        `INSERT INTO jobs (id, project_id, type, status, progress, payload_json, error, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        j.id,
        j.projectId,
        j.type,
        j.status,
        j.progress,
        j.payloadJson,
        j.error,
        j.createdAt,
        j.updatedAt,
      );
  }

  update(
    id: string,
    patch: Partial<Pick<Job, 'status' | 'progress' | 'error'>>,
  ): void {
    const existing = this.get(id);
    if (!existing) return;
    this.db
      .prepare('UPDATE jobs SET status = ?, progress = ?, error = ?, updated_at = ? WHERE id = ?')
      .run(
        patch.status ?? existing.status,
        patch.progress ?? existing.progress,
        patch.error !== undefined ? patch.error : existing.error,
        Date.now(),
        id,
      );
  }

  get(id: string): Job | null {
    const r = this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as Row | undefined;
    return r ? rowToJob(r) : null;
  }

  listByProject(projectId: string): Job[] {
    return (
      this.db
        .prepare('SELECT * FROM jobs WHERE project_id = ? ORDER BY created_at DESC')
        .all(projectId) as Row[]
    ).map(rowToJob);
  }
}
