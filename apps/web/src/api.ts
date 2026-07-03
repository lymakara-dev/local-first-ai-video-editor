import type { Asset, ExportSettings, Job, Project, Timeline } from '@lfve/core';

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

export const mediaUrl = (assetId: string) => `${BASE}/media/${assetId}`;
export const thumbnailUrl = (assetId: string) => `${BASE}/media/${assetId}/thumbnail`;
