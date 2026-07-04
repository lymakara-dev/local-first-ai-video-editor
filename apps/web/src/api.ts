import type {
  Asset,
  ExportSettings,
  Job,
  Marker,
  MarkerKind,
  Project,
  Timeline,
  Transcript,
} from '@lfve/core';

const port = typeof window !== 'undefined' && window.lfve ? window.lfve.serverPort : 5174;
export const BASE = `http://127.0.0.1:${port}`;
export const WS_URL = `ws://127.0.0.1:${port}/ws`;

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = (await res.json()) as { message?: string };
      if (body.message) message = String(body.message);
    } catch {
      /* keep statusText */
    }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface ProjectFull {
  project: Project;
  assets: Asset[];
  timeline: Timeline;
}

export const listProjects = () => req<Project[]>('/projects');
export const createProject = (name: string) =>
  req<Project>('/projects', { method: 'POST', body: JSON.stringify({ name }) });
export const renameProject = (id: string, name: string) =>
  req<Project>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
export const deleteProject = (id: string) =>
  req<{ ok: boolean }>(`/projects/${id}`, { method: 'DELETE' });
export const getFull = (id: string) => req<ProjectFull>(`/projects/${id}/full`);
export const importAsset = (projectId: string, srcPath: string) =>
  req<Asset>(`/projects/${projectId}/assets`, {
    method: 'POST',
    body: JSON.stringify({ srcPath }),
  });
export const saveTimeline = (projectId: string, timeline: Timeline) =>
  req<void>(`/projects/${projectId}/timeline`, {
    method: 'PUT',
    body: JSON.stringify({ timeline }),
  });
export const startTranscribe = (projectId: string, assetId: string, trackId: string) =>
  req<{ jobId: string }>(`/projects/${projectId}/transcribe`, {
    method: 'POST',
    body: JSON.stringify({ assetId, trackId }),
  });
export const startExport = (projectId: string, settings: Partial<ExportSettings>) =>
  req<{ jobId: string; outputPath: string }>(`/projects/${projectId}/export`, {
    method: 'POST',
    body: JSON.stringify({ settings }),
  });
export const cancelJob = (jobId: string) =>
  req<void>(`/jobs/${jobId}/cancel`, { method: 'POST' });
export const getJob = (jobId: string) => req<Job>(`/jobs/${jobId}`);
export const listJobs = (projectId: string) => req<Job[]>(`/projects/${projectId}/jobs`);
export const retryJob = (jobId: string) =>
  req<{ jobId: string }>(`/jobs/${jobId}/retry`, { method: 'POST' });

export const startSilenceAnalysis = (
  projectId: string,
  assetId: string,
  opts: { thresholdDb?: number; minDurationMs?: number } = {},
) =>
  req<{ jobId: string }>(`/projects/${projectId}/analyze/silence`, {
    method: 'POST',
    body: JSON.stringify({ assetId, ...opts }),
  });
export const listMarkers = (
  projectId: string,
  filter: { kind?: MarkerKind; assetId?: string } = {},
) => {
  const q = new URLSearchParams();
  if (filter.kind) q.set('kind', filter.kind);
  if (filter.assetId) q.set('assetId', filter.assetId);
  const qs = q.toString();
  return req<Marker[]>(`/projects/${projectId}/markers${qs ? `?${qs}` : ''}`);
};
export const startScenesAnalysis = (
  projectId: string,
  assetId: string,
  opts: { threshold?: number; minSceneMs?: number } = {},
) =>
  req<{ jobId: string }>(`/projects/${projectId}/analyze/scenes`, {
    method: 'POST',
    body: JSON.stringify({ assetId, ...opts }),
  });
export const startHighlightsAnalysis = (
  projectId: string,
  assetId: string,
  opts: { windowMs?: number; topN?: number } = {},
) =>
  req<{ jobId: string }>(`/projects/${projectId}/analyze/highlights`, {
    method: 'POST',
    body: JSON.stringify({ assetId, ...opts }),
  });
export const startChaptersAnalysis = (
  projectId: string,
  opts: { minChapterMs?: number; maxChapters?: number } = {},
) =>
  req<{ jobId: string }>(`/projects/${projectId}/analyze/chapters`, {
    method: 'POST',
    body: JSON.stringify(opts),
  });
export const chaptersExportUrl = (projectId: string, format: 'txt' | 'json') =>
  `${BASE}/projects/${projectId}/chapters/export?format=${format}`;
export const createMarker = (
  projectId: string,
  marker: {
    kind: MarkerKind;
    assetId?: string | null;
    startMs: number;
    endMs: number;
    label?: string | null;
    dataJson?: string;
  },
) =>
  req<Marker>(`/projects/${projectId}/markers`, {
    method: 'POST',
    body: JSON.stringify(marker),
  });
export const markerThumbnailUrl = (markerId: string) =>
  `${BASE}/markers/${markerId}/thumbnail`;
export const patchMarker = (
  id: string,
  patch: { label?: string | null; startMs?: number; endMs?: number; dataJson?: string },
) => req<Marker>(`/markers/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
export const deleteMarker = (id: string) =>
  req<void>(`/markers/${id}`, { method: 'DELETE' });

export interface TranscriptSegmentDto {
  startMs: number;
  endMs: number;
  text: string;
}
export const getTranscript = (projectId: string, assetId: string) =>
  req<Transcript>(`/projects/${projectId}/transcript/${assetId}`);
export const patchTranscript = (
  projectId: string,
  assetId: string,
  patch: {
    language?: string | null;
    segments?: TranscriptSegmentDto[];
    words?: TranscriptSegmentDto[];
  },
) =>
  req<Transcript>(`/projects/${projectId}/transcript/${assetId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
export const transcriptExportUrl = (
  projectId: string,
  assetId: string,
  format: 'srt' | 'vtt' | 'txt',
) => `${BASE}/projects/${projectId}/transcript/${assetId}/export?format=${format}`;

export type MetadataField = 'title' | 'summary' | 'hook' | 'cta';
export interface ProjectMetadata {
  title?: string;
  summary?: string;
  hook?: string;
  cta?: string;
  keywords?: string[];
  source?: 'llm' | 'heuristic';
  generatedAt?: number;
}
export const startMetadataAnalysis = (
  projectId: string,
  opts: { fields?: MetadataField[] } = {},
) =>
  req<{ jobId: string }>(`/projects/${projectId}/analyze/metadata`, {
    method: 'POST',
    body: JSON.stringify(opts),
  });
export const patchProjectMetadata = (
  projectId: string,
  patch: Partial<Pick<ProjectMetadata, MetadataField | 'keywords'>>,
) =>
  req<Project>(`/projects/${projectId}/metadata`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const mediaUrl = (assetId: string) => `${BASE}/media/${assetId}`;
export const thumbnailUrl = (assetId: string) => `${BASE}/media/${assetId}/thumbnail`;
