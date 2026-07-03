import type { Timeline } from '@lfve/core';

export interface Command {
  label: string;
  do(t: Timeline): Timeline;
}

interface Applied {
  command: Command;
  /** Timeline as it was before the command ran. */
  before: Timeline;
}

export function makeCommand(label: string, fn: (t: Timeline) => Timeline): Command {
  return { label, do: fn };
}

/**
 * Undo/redo stacks over immutable timelines. Undo restores the snapshot
 * captured when the command was applied; redo re-runs the command.
 */
export class History {
  private undoStack: Applied[] = [];
  private redoStack: Applied[] = [];

  apply(t: Timeline, command: Command): Timeline {
    this.undoStack.push({ command, before: t });
    this.redoStack = [];
    return command.do(t);
  }

  undo(t: Timeline): Timeline {
    const entry = this.undoStack.pop();
    if (!entry) return t;
    this.redoStack.push(entry);
    return entry.before;
  }

  redo(t: Timeline): Timeline {
    const entry = this.redoStack.pop();
    if (!entry) return t;
    this.undoStack.push(entry);
    return entry.command.do(entry.before);
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
