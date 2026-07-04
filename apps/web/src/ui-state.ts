/** Persisted editor-chrome state (panel collapse, column visibility). */

export type PanelId =
  | 'media'
  | 'scenes'
  | 'chapters'
  | 'metadata'
  | 'inspector'
  | 'highlights'
  | 'transcript';

export interface UiState {
  collapsedPanels: Partial<Record<PanelId, boolean>>;
  leftOpen: boolean;
  rightOpen: boolean;
}

export const UI_STATE_KEY = 'lfve.ui.v1';

export const DEFAULT_UI_STATE: UiState = {
  collapsedPanels: {},
  leftOpen: true,
  rightOpen: true,
};

function defaultStorage(): Storage | null {
  return typeof window !== 'undefined' ? window.localStorage : null;
}

export function loadUiState(storage: Storage | null = defaultStorage()): UiState {
  try {
    const raw = storage?.getItem(UI_STATE_KEY);
    if (!raw) return DEFAULT_UI_STATE;
    const parsed = JSON.parse(raw) as Partial<UiState>;
    return {
      collapsedPanels:
        typeof parsed.collapsedPanels === 'object' && parsed.collapsedPanels !== null
          ? parsed.collapsedPanels
          : DEFAULT_UI_STATE.collapsedPanels,
      leftOpen: typeof parsed.leftOpen === 'boolean' ? parsed.leftOpen : DEFAULT_UI_STATE.leftOpen,
      rightOpen:
        typeof parsed.rightOpen === 'boolean' ? parsed.rightOpen : DEFAULT_UI_STATE.rightOpen,
    };
  } catch {
    return DEFAULT_UI_STATE;
  }
}

export function saveUiState(state: UiState, storage: Storage | null = defaultStorage()): void {
  try {
    storage?.setItem(UI_STATE_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable — state simply won't persist */
  }
}
