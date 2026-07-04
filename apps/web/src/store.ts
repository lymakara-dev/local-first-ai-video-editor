import { create } from 'zustand';
import type {
  Asset,
  ExportSettings,
  Job,
  LogoRegion,
  Marker,
  MsRange,
  Project,
  Timeline,
  Transcript,
} from '@lfve/core';
import {
  POP_CAPTION_STYLE,
  assetRangesToTimelineRanges,
  buildPopCaptionClips,
  keepOnlyRanges,
  parseLogoRegion,
  rippleDeleteRanges,
  wordsToPopGroups,
} from '@lfve/core';
import type { ToastItem } from '@lfve/ui';
import * as api from './api.js';
import { History, makeCommand } from './history.js';
import { loadUiState, saveUiState, type PanelId } from './ui-state.js';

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
  markers: Marker[];
  showSilence: boolean;
  showHighlights: boolean;
  /** Pending "remove silences" proposal shown as a banner until accepted. */
  silenceRemoval: { assetId: string; ranges: MsRange[]; totalMs: number } | null;
  transcripts: Record<string, Transcript>;

  /** Editor chrome: panel collapse + side-column visibility (persisted). */
  collapsedPanels: Partial<Record<PanelId, boolean>>;
  leftOpen: boolean;
  rightOpen: boolean;
  /** Window below the responsive breakpoint; columns become overlay drawers. */
  narrow: boolean;
  narrowLeft: boolean;
  narrowRight: boolean;
  togglePanel(id: PanelId): void;
  toggleLeft(): void;
  toggleRight(): void;
  setNarrow(narrow: boolean): void;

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

  refreshMarkers(): Promise<void>;
  analyzeSilence(assetId: string, opts?: { thresholdDb?: number; minDurationMs?: number }): Promise<string | null>;
  analyzeScenes(assetId: string, opts?: { threshold?: number; minSceneMs?: number }): Promise<void>;
  analyzeHighlights(assetId: string, opts?: { windowMs?: number; topN?: number }): Promise<void>;
  keepOnlyHighlights(assetId: string): void;
  toggleShowHighlights(): void;
  analyzeChapters(opts?: { minChapterMs?: number; maxChapters?: number }): Promise<void>;
  addChapterAtPlayhead(): Promise<void>;
  analyzeMetadata(fields?: api.MetadataField[]): Promise<void>;
  saveMetadata(patch: Partial<Pick<api.ProjectMetadata, api.MetadataField>>): Promise<void>;
  loadTranscript(assetId: string): Promise<void>;
  editTranscriptSegment(assetId: string, index: number, text: string): Promise<void>;
  replaceInTranscript(assetId: string, find: string, replace: string): Promise<void>;
  renameMarker(id: string, label: string): Promise<void>;
  autoPopCaptions(assetId: string): void;
  splitSceneAtPlayhead(assetId: string): Promise<void>;
  toggleShowSilence(): void;
  proposeSilenceRemoval(assetId: string, paddingMs?: number): void;
  acceptSilenceRemoval(): void;
  cancelSilenceRemoval(): void;
  deleteMarker(id: string): Promise<void>;
  addLogoRegion(assetId: string, region: LogoRegion): Promise<void>;
  setLogoRegionMethod(markerId: string, method: LogoRegion['method']): Promise<void>;

  onJob(job: Job): void;
  transcribe(assetId: string): Promise<void>;
  exportVideo(settings: Partial<ExportSettings>): Promise<void>;
  cancelJob(jobId: string): Promise<void>;
  toast(kind: ToastItem['kind'], message: string): void;
}

const emptyTimeline: Timeline = { tracks: [], clips: [] };
const initialUi = loadUiState();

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
    markers: [],
    showSilence: true,
    showHighlights: true,
    silenceRemoval: null,
    transcripts: {},

    collapsedPanels: initialUi.collapsedPanels,
    leftOpen: initialUi.leftOpen,
    rightOpen: initialUi.rightOpen,
    narrow: false,
    narrowLeft: false,
    narrowRight: false,

    togglePanel(id) {
      set((s) => {
        const collapsedPanels = { ...s.collapsedPanels, [id]: !s.collapsedPanels[id] };
        saveUiState({ collapsedPanels, leftOpen: s.leftOpen, rightOpen: s.rightOpen });
        return { collapsedPanels };
      });
    },

    toggleLeft() {
      set((s) => {
        if (s.narrow) return { narrowLeft: !s.narrowLeft, narrowRight: false };
        const leftOpen = !s.leftOpen;
        saveUiState({ collapsedPanels: s.collapsedPanels, leftOpen, rightOpen: s.rightOpen });
        return { leftOpen };
      });
    },

    toggleRight() {
      set((s) => {
        if (s.narrow) return { narrowRight: !s.narrowRight, narrowLeft: false };
        const rightOpen = !s.rightOpen;
        saveUiState({ collapsedPanels: s.collapsedPanels, leftOpen: s.leftOpen, rightOpen });
        return { rightOpen };
      });
    },

    setNarrow(narrow) {
      set({ narrow, narrowLeft: false, narrowRight: false });
    },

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
        markers: [],
        silenceRemoval: null,
      });
      void get().refreshMarkers();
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
        markers: [],
        silenceRemoval: null,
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
      set({ project: full.project, assets: full.assets, timeline: full.timeline });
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

    async refreshMarkers() {
      const { project } = get();
      if (!project) return;
      set({ markers: await api.listMarkers(project.id) });
    },

    async analyzeSilence(assetId, opts = {}) {
      const { project } = get();
      if (!project) return null;
      try {
        const res = await api.startSilenceAnalysis(project.id, assetId, opts);
        return res.jobId;
      } catch (err) {
        get().toast('error', (err as Error).message);
        return null;
      }
    },

    async analyzeScenes(assetId, opts = {}) {
      const { project } = get();
      if (!project) return;
      try {
        await api.startScenesAnalysis(project.id, assetId, opts);
        get().toast('info', 'Scene detection started');
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    async analyzeHighlights(assetId, opts = {}) {
      const { project } = get();
      if (!project) return;
      try {
        await api.startHighlightsAnalysis(project.id, assetId, opts);
        get().toast('info', 'Highlight detection started');
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    /** Ripple away everything except this asset's highlight regions. Undoable. */
    keepOnlyHighlights(assetId) {
      const { markers, timeline } = get();
      const assetRanges = markers
        .filter((m) => m.kind === 'highlight' && m.assetId === assetId)
        .map((m) => ({ startMs: m.startMs, endMs: m.endMs }));
      const ranges = assetRangesToTimelineRanges(timeline, assetId, assetRanges);
      if (ranges.length === 0) {
        get().toast('info', 'No highlights on the timeline for this asset');
        return;
      }
      get().applyCommand('Keep only highlights', (t) => keepOnlyRanges(t, ranges));
      set({ selection: [] });
      get().toast('success', 'Timeline trimmed to highlights — export as usual');
    },

    toggleShowHighlights() {
      set((s) => ({ showHighlights: !s.showHighlights }));
    },

    async analyzeChapters(opts = {}) {
      const { project } = get();
      if (!project) return;
      try {
        await api.startChaptersAnalysis(project.id, opts);
        get().toast('info', 'Chapter generation started');
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    async addChapterAtPlayhead() {
      const { project, playheadMs } = get();
      if (!project) return;
      try {
        const marker = await api.createMarker(project.id, {
          kind: 'chapter',
          startMs: Math.round(playheadMs),
          endMs: Math.round(playheadMs),
          label: 'New chapter',
        });
        set((s) => ({ markers: [...s.markers, marker] }));
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    async analyzeMetadata(fields) {
      const { project } = get();
      if (!project) return;
      try {
        await api.startMetadataAnalysis(project.id, fields ? { fields } : {});
        get().toast('info', 'Metadata generation started');
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    async saveMetadata(patch) {
      const { project } = get();
      if (!project) return;
      try {
        const updated = await api.patchProjectMetadata(project.id, patch);
        set({ project: updated });
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    async loadTranscript(assetId) {
      const { project } = get();
      if (!project) return;
      try {
        const t = await api.getTranscript(project.id, assetId);
        set((s) => ({ transcripts: { ...s.transcripts, [assetId]: t } }));
      } catch {
        set((s) => {
          const next = { ...s.transcripts };
          delete next[assetId];
          return { transcripts: next };
        });
      }
    },

    /** Edit one segment's text: persists to the transcript and syncs the matching subtitle clip. */
    async editTranscriptSegment(assetId, index, text) {
      const { project, transcripts } = get();
      const t = transcripts[assetId];
      if (!project || !t) return;
      const segments = JSON.parse(t.segmentsJson) as api.TranscriptSegmentDto[];
      const target = segments[index];
      if (!target || target.text === text) return;
      const oldText = target.text;
      const nextSegments = segments.map((s, i) => (i === index ? { ...s, text } : s));
      get().applyCommand('Edit transcript', (tl) => ({
        ...tl,
        clips: tl.clips.map((c) =>
          c.text?.trim() === oldText.trim() && c.startMs === target.startMs
            ? { ...c, text }
            : c,
        ),
      }));
      try {
        const updated = await api.patchTranscript(project.id, assetId, {
          segments: nextSegments,
        });
        set((s) => ({ transcripts: { ...s.transcripts, [assetId]: updated } }));
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    /** Case-sensitive replace-all across segments, words and subtitle clips. One undo step. */
    async replaceInTranscript(assetId, find, replace) {
      const { project, transcripts } = get();
      const t = transcripts[assetId];
      if (!project || !t || !find) return;
      const rep = (s: string) => s.split(find).join(replace);
      const segments = (JSON.parse(t.segmentsJson) as api.TranscriptSegmentDto[]).map(
        (s) => ({ ...s, text: rep(s.text) }),
      );
      const words = (JSON.parse(t.wordsJson) as api.TranscriptSegmentDto[]).map((w) => ({
        ...w,
        text: rep(w.text),
      }));
      get().applyCommand('Replace in transcript', (tl) => ({
        ...tl,
        clips: tl.clips.map((c) => (c.text ? { ...c, text: rep(c.text) } : c)),
      }));
      try {
        const updated = await api.patchTranscript(project.id, assetId, { segments, words });
        set((s) => ({ transcripts: { ...s.transcripts, [assetId]: updated } }));
        get().toast('success', `Replaced "${find}" everywhere`);
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    async renameMarker(id, label) {
      try {
        const updated = await api.patchMarker(id, { label });
        set((s) => ({ markers: s.markers.map((m) => (m.id === id ? updated : m)) }));
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    /** Rebuild the subtitle track as short pop-styled caption clips from the
     *  asset's transcript words. One undo step. */
    autoPopCaptions(assetId) {
      const { transcripts, timeline } = get();
      const transcript = transcripts[assetId];
      if (!transcript) {
        get().toast('error', 'No transcript — run CC (transcribe) on this asset first');
        return;
      }
      const words = JSON.parse(transcript.wordsJson) as {
        startMs: number;
        endMs: number;
        text: string;
      }[];
      if (words.length === 0) {
        get().toast('error', 'No word timings in this transcript');
        return;
      }
      const subTrack = timeline.tracks.find((t) => t.kind === 'subtitle');
      if (!subTrack) {
        get().toast('error', 'No subtitle track in this project');
        return;
      }
      const groups = wordsToPopGroups(words);
      const clips = buildPopCaptionClips(groups, subTrack.id, JSON.stringify(POP_CAPTION_STYLE));
      if (clips.length === 0) {
        get().toast('info', 'No captions could be generated from this transcript');
        return;
      }
      const replaced = timeline.clips.filter((c) => c.trackId === subTrack.id).length;
      get().applyCommand('Pop captions', (t) => ({
        ...t,
        clips: [...t.clips.filter((c) => c.trackId !== subTrack.id), ...clips],
      }));
      get().setSelection([]);
      get().toast(
        'success',
        `Replaced ${replaced} caption${replaced === 1 ? '' : 's'} with ${clips.length} pop clips — Ctrl+Z to revert`,
      );
    },

    /** Manual scene split: add a boundary at the playhead's position inside this asset. */
    async splitSceneAtPlayhead(assetId) {
      const { project, timeline, playheadMs } = get();
      if (!project) return;
      const clip = timeline.clips.find(
        (c) =>
          c.assetId === assetId &&
          playheadMs > c.startMs &&
          playheadMs < c.startMs + c.durationMs,
      );
      if (!clip) {
        get().toast('info', 'Playhead is not over a clip of this asset');
        return;
      }
      const assetMs = Math.round(clip.inMs + (playheadMs - clip.startMs));
      try {
        const marker = await api.createMarker(project.id, {
          kind: 'scene',
          assetId,
          startMs: assetMs,
          endMs: assetMs,
        });
        set((s) => ({ markers: [...s.markers, marker] }));
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    toggleShowSilence() {
      set((s) => ({ showSilence: !s.showSilence }));
    },

    proposeSilenceRemoval(assetId, paddingMs = 100) {
      const { markers, timeline } = get();
      const assetRanges = markers
        .filter((m) => m.kind === 'silence' && m.assetId === assetId)
        .map((m) => ({ startMs: m.startMs + paddingMs, endMs: m.endMs - paddingMs }))
        .filter((r) => r.endMs > r.startMs);
      const ranges = assetRangesToTimelineRanges(timeline, assetId, assetRanges);
      if (ranges.length === 0) {
        get().toast('info', 'No removable silences on the timeline for this asset');
        return;
      }
      const totalMs = ranges.reduce((sum, r) => sum + (r.endMs - r.startMs), 0);
      set({ silenceRemoval: { assetId, ranges, totalMs } });
    },

    acceptSilenceRemoval() {
      const proposal = get().silenceRemoval;
      if (!proposal) return;
      get().applyCommand('Remove silences', (t) => rippleDeleteRanges(t, proposal.ranges));
      set({ silenceRemoval: null, selection: [] });
      get().toast(
        'success',
        `Removed ${proposal.ranges.length} silent region${proposal.ranges.length === 1 ? '' : 's'}`,
      );
    },

    cancelSilenceRemoval() {
      set({ silenceRemoval: null });
    },

    async deleteMarker(id) {
      try {
        await api.deleteMarker(id);
        set((s) => ({ markers: s.markers.filter((m) => m.id !== id) }));
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    async addLogoRegion(assetId, region) {
      const { project, assets } = get();
      const asset = assets.find((a) => a.id === assetId);
      if (!project || !asset) return;
      try {
        const marker = await api.createMarker(project.id, {
          kind: 'logo',
          assetId,
          startMs: 0,
          endMs: asset.durationMs,
          dataJson: JSON.stringify(region),
        });
        set((s) => ({ markers: [...s.markers, marker] }));
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    async setLogoRegionMethod(markerId, method) {
      const m = get().markers.find((x) => x.id === markerId);
      const region = m ? parseLogoRegion(m.dataJson) : null;
      if (!region) return;
      try {
        const updated = await api.patchMarker(markerId, {
          dataJson: JSON.stringify({ ...region, method }),
        });
        set((s) => ({ markers: s.markers.map((x) => (x.id === markerId ? updated : x)) }));
      } catch (err) {
        get().toast('error', (err as Error).message);
      }
    },

    onJob(job) {
      const prev = get().jobs[job.id];
      set((s) => ({ jobs: { ...s.jobs, [job.id]: job } }));
      if (prev?.status !== 'done' && job.status === 'done') {
        if (job.type === 'transcribe') {
          void get().refreshFull();
          const payload = JSON.parse(job.payloadJson) as { assetId?: string };
          if (payload.assetId) void get().loadTranscript(payload.assetId);
          get().toast('success', 'Subtitles generated');
        } else if (
          job.type === 'silence' ||
          job.type === 'scenes' ||
          job.type === 'highlights' ||
          job.type === 'chapters'
        ) {
          void get().refreshMarkers();
          const label = {
            silence: 'Silence analysis',
            scenes: 'Scene detection',
            highlights: 'Highlight detection',
            chapters: 'Chapter generation',
          }[job.type];
          get().toast('success', `${label} complete`);
        } else if (job.type === 'metadata') {
          void get().refreshFull();
          get().toast('success', 'Metadata generated');
        } else if (job.type === 'export') {
          get().toast('success', 'Export complete');
        } else {
          get().toast('success', `${job.type} complete`);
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

/** Collapse props for a `Panel`, keyed by its stable id. */
export function usePanelCollapse(id: PanelId) {
  const collapsed = useEditor((s) => !!s.collapsedPanels[id]);
  const togglePanel = useEditor((s) => s.togglePanel);
  return { collapsed, onToggleCollapsed: () => togglePanel(id) };
}
