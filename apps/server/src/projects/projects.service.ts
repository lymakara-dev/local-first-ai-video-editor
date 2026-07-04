import { Injectable, NotFoundException } from '@nestjs/common';
import type { Asset, Project, Timeline, Track } from '@lfve/core';
import { AssetRepo, ProjectRepo, TimelineRepo } from '@lfve/db';

export interface ProjectFull {
  project: Project;
  assets: Asset[];
  timeline: Timeline;
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly projects: ProjectRepo,
    private readonly assets: AssetRepo,
    private readonly timelines: TimelineRepo,
  ) {}

  list(): Project[] {
    return this.projects.list();
  }

  create(name: string): Project {
    return this.projects.create(name);
  }

  rename(id: string, name: string): Project {
    this.mustGet(id);
    this.projects.rename(id, name);
    return this.mustGet(id);
  }

  delete(id: string): void {
    this.mustGet(id);
    this.projects.delete(id);
  }

  full(id: string): ProjectFull {
    const project = this.mustGet(id);
    let timeline = this.timelines.load(id);
    if (timeline.tracks.length === 0) {
      const defaults: Track[] = (['video', 'audio', 'subtitle'] as const).map(
        (kind, i) => ({
          id: crypto.randomUUID(),
          projectId: id,
          kind,
          name: `${kind[0]!.toUpperCase()}${kind.slice(1)} 1`,
          sortOrder: i,
          muted: false,
          locked: false,
        }),
      );
      timeline = { tracks: defaults, clips: [] };
      this.timelines.saveAll(id, timeline);
    }
    return { project, assets: this.assets.listByProject(id), timeline };
  }

  mustGet(id: string): Project {
    const p = this.projects.get(id);
    if (!p) throw new NotFoundException(`Project ${id} not found`);
    return p;
  }

  /** Merge manual edits into settings_json.metadata. */
  patchMetadata(id: string, patch: Record<string, unknown>): Project {
    const p = this.mustGet(id);
    const settings = JSON.parse(p.settingsJson) as Record<string, unknown>;
    const metadata = { ...((settings.metadata ?? {}) as Record<string, unknown>), ...patch };
    this.projects.setSettings(id, JSON.stringify({ ...settings, metadata }));
    return this.mustGet(id);
  }
}
