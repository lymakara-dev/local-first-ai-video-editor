import type { Provider } from '@nestjs/common';
import {
  AssetRepo,
  JobRepo,
  MarkerRepo,
  ProjectRepo,
  TimelineRepo,
  TranscriptRepo,
  openDatabase,
} from '@lfve/db';
import type Database from 'better-sqlite3';
import { PATHS, resolveDataPaths, type DataPaths } from './paths.js';

export const DB = 'DB';

export const dataProviders: Provider[] = [
  { provide: PATHS, useFactory: resolveDataPaths },
  {
    provide: DB,
    useFactory: (p: DataPaths) => openDatabase(p.dbFile),
    inject: [PATHS],
  },
  { provide: ProjectRepo, useFactory: (db: Database.Database) => new ProjectRepo(db), inject: [DB] },
  { provide: AssetRepo, useFactory: (db: Database.Database) => new AssetRepo(db), inject: [DB] },
  { provide: TimelineRepo, useFactory: (db: Database.Database) => new TimelineRepo(db), inject: [DB] },
  { provide: JobRepo, useFactory: (db: Database.Database) => new JobRepo(db), inject: [DB] },
  { provide: MarkerRepo, useFactory: (db: Database.Database) => new MarkerRepo(db), inject: [DB] },
  { provide: TranscriptRepo, useFactory: (db: Database.Database) => new TranscriptRepo(db), inject: [DB] },
];
