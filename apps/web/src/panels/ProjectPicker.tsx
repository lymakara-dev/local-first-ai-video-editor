import { useEffect, useState } from 'react';
import { Button, Input } from '@lfve/ui';
import { useEditor } from '../store.js';

export function ProjectPicker() {
  const projects = useEditor((s) => s.projects);
  const refreshProjects = useEditor((s) => s.refreshProjects);
  const createProject = useEditor((s) => s.createProject);
  const openProject = useEditor((s) => s.openProject);
  const deleteProject = useEditor((s) => s.deleteProject);
  const toast = useEditor((s) => s.toast);
  const [name, setName] = useState('');

  useEffect(() => {
    refreshProjects().catch((err: Error) =>
      toast('error', `Cannot reach local server: ${err.message}`),
    );
  }, [refreshProjects, toast]);

  return (
    <div className="picker">
      <div className="picker__card">
        <h1 className="picker__title">LFVE</h1>
        <p className="picker__tagline">Local-first AI video editor</p>
        <form
          className="picker__new"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) {
              void createProject(name.trim()).catch((err: Error) =>
                toast('error', err.message),
              );
            }
          }}
        >
          <Input
            placeholder="New project name…"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button variant="primary" type="submit" disabled={!name.trim()}>
            Create
          </Button>
        </form>
        <div className="picker__list">
          {projects.map((p) => (
            <div key={p.id} className="picker__item">
              <button className="picker__open" onClick={() => void openProject(p.id)}>
                <span className="picker__name">{p.name}</span>
                <span className="picker__date">
                  {new Date(p.updatedAt).toLocaleString()}
                </span>
              </button>
              <Button
                variant="ghost"
                onClick={() => {
                  if (confirm(`Delete project "${p.name}"?`)) void deleteProject(p.id);
                }}
              >
                ✕
              </Button>
            </div>
          ))}
          {projects.length === 0 && (
            <div className="picker__empty">No projects yet — create one above.</div>
          )}
        </div>
      </div>
    </div>
  );
}
