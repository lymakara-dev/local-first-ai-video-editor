/** Ordered migrations; index+1 becomes PRAGMA user_version after applying. */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    settings_json TEXT NOT NULL DEFAULT '{}'
  );

  CREATE TABLE assets (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('video','audio')),
    src_path TEXT NOT NULL,
    duration_ms INTEGER NOT NULL,
    width INTEGER,
    height INTEGER,
    fps REAL,
    codec_json TEXT NOT NULL DEFAULT '{}',
    thumbnail_path TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE tracks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('video','audio','subtitle')),
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    muted INTEGER NOT NULL DEFAULT 0,
    locked INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE clips (
    id TEXT PRIMARY KEY,
    track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    asset_id TEXT REFERENCES assets(id) ON DELETE CASCADE,
    start_ms INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL,
    in_ms INTEGER NOT NULL DEFAULT 0,
    text TEXT
  );

  CREATE TABLE jobs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('transcribe','export')),
    status TEXT NOT NULL CHECK (status IN ('queued','running','done','error','cancelled')),
    progress REAL NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL DEFAULT '{}',
    error TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE INDEX idx_assets_project ON assets(project_id);
  CREATE INDEX idx_tracks_project ON tracks(project_id);
  CREATE INDEX idx_clips_track ON clips(track_id);
  CREATE INDEX idx_jobs_project ON jobs(project_id);
  `,
  `
  CREATE TABLE markers (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    asset_id TEXT REFERENCES assets(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('silence','scene','highlight','chapter')),
    start_ms INTEGER NOT NULL,
    end_ms INTEGER NOT NULL,
    label TEXT,
    data_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX idx_markers_project_kind ON markers(project_id, kind);
  CREATE INDEX idx_markers_asset ON markers(asset_id);

  -- Rebuild jobs without the type CHECK; the Zod enum is the validator now.
  CREATE TABLE jobs_new (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','running','done','error','cancelled')),
    progress REAL NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL DEFAULT '{}',
    error TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  INSERT INTO jobs_new SELECT * FROM jobs;
  DROP TABLE jobs;
  ALTER TABLE jobs_new RENAME TO jobs;
  CREATE INDEX idx_jobs_project ON jobs(project_id);
  `,
  `
  CREATE TABLE transcripts (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    language TEXT,
    segments_json TEXT NOT NULL DEFAULT '[]',
    words_json TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(project_id, asset_id)
  );
  CREATE INDEX idx_transcripts_project ON transcripts(project_id);
  `,
  `
  ALTER TABLE clips ADD COLUMN style_json TEXT;
  `,
  `
  -- Rebuild markers without the kind CHECK; the Zod enum is the validator now.
  CREATE TABLE markers_new (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    asset_id TEXT REFERENCES assets(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    start_ms INTEGER NOT NULL,
    end_ms INTEGER NOT NULL,
    label TEXT,
    data_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  INSERT INTO markers_new SELECT * FROM markers;
  DROP TABLE markers;
  ALTER TABLE markers_new RENAME TO markers;
  CREATE INDEX idx_markers_project_kind ON markers(project_id, kind);
  CREATE INDEX idx_markers_asset ON markers(asset_id);
  `,
];
