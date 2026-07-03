import { create } from 'zustand';
import type { Asset, ExportSettings, Job, Project, Timeline } from '@lfve/core';
import type { ToastItem } from '@lfve/ui';
import * as api from './api.js';
import { History, makeCommand } from './history.js';

const history = new History();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

export interface EditorState {
  projects: Project[];
  project: Project | null;
  assets: Asset[];
  timeline: Timeline;
  selection: string[];
  playheadMs: number;
  playing: boolean;
  zoom: number; // pixels per second
  snap: boolean;
  jobs: Record<string, Job>;
  lastExport: { jobId: string; outputPath: string } | null;
  toasts: ToastItem[];
  canUndo: boolean;
  canRedo: boolean;

  refreshProjects(): Promise<void>;
  createProject(name: string): Promise<void>;
  openProject(id: string): Promise<void>;
  deleteProject(id: string): Promise<void>;
  closeProject(): void;
  importFiles(paths: string[]): Promise<void>;
  refreshFull(): Promise<void>;

  applyCommand(label: string, fn: (t: Timeline) => Timeline): void;
  previewTimeline(t: Timeline): void;
  commitDrag(label: string, before: Timeline, fn: (t: Timeline) => Timeline): void;
  undo(): void;
  redo(): void;

  setSelection(ids: string[]): void;
  setPlayhead(ms: number): void;
  setPlaying(playing: boolean): void;
  setZoom(zoom: number): void;
  toggleSnap(): void;

  onJob(job: Job): void;
  transcribe(assetId: string): Promise<void>;
  exportVideo(settings: Partial<ExportSettings>): Promise<void>;
  cancelJob(jobId: string): Promise<void>;
  toast(kind: ToastItem['kind'], message: string): void;
}

const emptyTimeline: Timeline = { tracks: [], clips: [] };

export const useEditor = create<EditorState>((set, get) => {
  function scheduleSave() {
    const { project } = get();
    if (!project) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const { project: p, timeline } = get();
      if (!p) return;
      api.saveTimeline(p.id, timeline).catch((err: Error) => {
        get().toast('error', `Save failed: ${err.message}`);
      });
    }, 500);
  }

  function setTimeline(timeline: Timeline) {
    set({ timeline, canUndo: history.canUndo(), canRedo: history.canRedo() });
    scheduleSave();
  }

  return {
    projects: [],
    project: null,
    assets: [],
    timeline: emptyTimeline,
    selection: [],
    playheadMs: 0,
    playing: false,
    zoom: 80,
    snap: true,
    jobs: {},
    lastExport: null,
    toasts: [],
    canUndo: false,
    canRedo: false,

    async refreshProjects() {
      set({ projects: await api.listProjects() });
    },

    async createProject(name) {
      const p = await api.createProject(name);
      await get().openProject(p.id);
    },

    async openProject(id) {
      const full = await api.getFull(id);
      history.clear();
      set({
        project: full.project,
        assets: full.assets,
        timeline: full.timeline,
        selection: [],
        playheadMs: 0,
        playing: false,
        canUndo: false,
        canRedo: false,
        lastExport: null,
      });
    },

    async deleteProject(id) {
      await api.deleteProject(id);
      await get().refreshProjects();
    },

    closeProject() {
      history.clear();
      set({
        project: null,
        assets: [],
        timeline: emptyTimeline,
        selection: [],
        playing: false,
      });
      void get().refreshProjects();
    },

    async importFiles(paths) {
      const { project } = get();
      if (!project) return;
      for (const p of paths) {
        try {
          const asset = await api.importAsset(project.id, p);
          set((s) => ({ assets: [...s.assets, asset] }));
        } catch (err) {
          get().toast('error', `Import failed: ${(err as Error).message}`);
        }
      }
    },

    async refreshFull() {
      const { project } = get();
      if (!project) return;
      const full = await api.getFull(project.id);
      set({ assets: full.assets, timeline: full.timeline });
    },

    applyCommand(label, fn) {
      setTimeline(history.apply(get().timeline, makeCommand(label, fn)));
    },

    previewTimeline(t) {
      set({ timeline: t });
    },

    commitDrag(label, before, fn) {
      setTimeline(history.apply(before, makeCommand(label, fn)));
    },

    undo() {
      setTimeline(history.undo(get().timeline));
    },

    redo() {
      setTimeline(history.redo(get().timeline));
    },

    setSelection(ids) {
      set({ selection: ids });
    },

    setPlayhead(ms) {
      set({ playheadMs: Math.max(0, ms) });
    },

    setPlaying(playing) {
      set({ playing });
    },

    setZoom(zoom) {
      set({ zoom: Math.min(600, Math.max(8, zoom)) });
    },

    toggleSnap() {
      set((s) => ({ snap: !s.snap }));
    },

    onJob(job) {
      const prev = get().jobs[job.id];
      set((s) => ({ jobs: { ...s.jobs, [job.id]: job } }));
      if (prev?.status !== 'done' && job.status === 'done') {
        if (job.type === 'transcribe') {
          void get().refreshFull();
          get().toast('success', 'Subtitles generated');
        } else {
          get().toast('success', 'Export complete');
        }
      }
      if (prev?.status !== 'error' && job.status === 'error') {
        get().toast('error', `${job.type} failed: ${job.error ?? 'unknown error'}`);
      }
    },

    async transcribe(assetId) {
      const { project, timeline } = get();
      if (!project) return;
      const subTrack = timeline.tracks.find((t) => t.kind === 'subtitle');
      if (!subTrack) {
        get().toast('error', 'No subtitle track in this project');
        return;
      }
      try {
        await api.startTranscribe(project.id, assetId, subTrack.id);
        get().toast('info', 'Transcription started (model downloads on first run)');
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    async exportVideo(settings) {
      const { project } = get();
      if (!project) return;
      try {
        const res = await api.startExport(project.id, settings);
        set({ lastExport: res });
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    async cancelJob(jobId) {
      try {
        await api.cancelJob(jobId);
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    toast(kind, message) {
      const id = crypto.randomUUID();
      set((s) => ({ toasts: [...s.toasts, { id, kind, message }] }));
      setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, 5000);
    },
  };
});
