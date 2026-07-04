# Collapsible Panels + Responsive Editor Layout — Design

Approved 2026-07-04. Scope: apps/web layout + `@lfve/ui` Panel; no server changes.

## Problem

The editor's side columns are fixed (`270px 1fr 280px`) and stack 4+ always-open
panels, which is cramped on small windows: the Media panel gets squeezed behind
a scrollbar and the toolbar can overflow. Nothing can be collapsed or hidden.

## Design

**Panel collapse.** `Panel` (`@lfve/ui`) gains optional `collapsed?: boolean`
and `onToggleCollapsed?: () => void`. When provided, a chevron (▸/▾) renders
before the title, the header is clickable to toggle, and the body is not
rendered while collapsed — a collapsed panel is just its header bar. Panels
that omit the props are unchanged. The shared package stays controlled/stateless.

**UI state + persistence.** `apps/web/src/ui-state.ts` exports pure
`loadUiState()` / `saveUiState(state)` guarding localStorage with try/catch
(key `lfve.ui.v1`). Store additions: `collapsedPanels: Record<string, boolean>`,
`leftOpen`, `rightOpen` (all persisted); `togglePanel(id)`, `toggleLeft()`,
`toggleRight()`. Panel ids: `media`, `scenes`, `chapters`, `metadata`,
`inspector`, `highlights`, `transcript`.

**Column toggles.** Two toolbar IconButtons (◧/◨, `active` when open) show/hide
each side column entirely so preview + timeline get the full width.

**Responsive.** `.editor__main` uses `minmax(220px, 280px) minmax(0, 1fr)
minmax(230px, 300px)`, with side tracks dropped when a column is hidden.
Below 1100px window width (`matchMedia`, transient `narrow` flag in the store)
columns default to hidden; the same toolbar toggles open them as overlay
drawers over the preview edge (transient open state, not persisted, so the
wide-mode preference survives). Toolbar wraps (`flex-wrap`); the keyboard-hint
text hides below 900px.

## Testing

- Vitest: `ui-state.ts` round-trip, corrupt JSON → defaults, storage unavailable → no throw.
- Runtime verification via the project verify skill: collapse/expand each panel,
  hide/show columns, reload persistence, resize to <1100px for drawer behavior.
