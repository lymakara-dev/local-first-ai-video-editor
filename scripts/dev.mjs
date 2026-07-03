#!/usr/bin/env node
/**
 * Dev orchestrator: builds workspace TS in watch mode, runs the local
 * server + Vite dev server, then launches Electron pointed at both.
 */
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_PORT = 5174;
const VITE_PORT = 5173;

const children = [];
let shuttingDown = false;

function run(name, cmd, args, env = {}) {
  const child = spawn(cmd, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const prefix = `[${name}]`;
  const pipe = (stream, out) =>
    stream.on('data', (d) => {
      for (const line of d.toString().split('\n')) {
        if (line.trim()) out.write(`${prefix} ${line}\n`);
      }
    });
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`${prefix} exited with code ${code}; shutting down.`);
      shutdown(code ?? 1);
    }
  });
  children.push(child);
  return child;
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const c of children) c.kill();
  setTimeout(() => process.exit(code), 300);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

function waitForPort(port, timeoutMs = 60000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const socket = net.connect(port, '127.0.0.1');
      socket.once('connect', () => {
        socket.destroy();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - started > timeoutMs) {
          reject(new Error(`Timed out waiting for port ${port}`));
        } else {
          setTimeout(tryOnce, 400);
        }
      });
    };
    tryOnce();
  });
}

console.log('[dev] building workspace…');
const build = spawnSync('pnpm', ['exec', 'tsc', '-b', 'tsconfig.build.json'], {
  cwd: root,
  stdio: 'inherit',
});
if (build.status !== 0) process.exit(build.status ?? 1);

run('tsc', 'pnpm', ['exec', 'tsc', '-b', 'tsconfig.build.json', '--watch', '--preserveWatchOutput']);
run('server', 'node', ['--watch', 'apps/server/dist/main.js'], {
  LFVE_PORT: String(SERVER_PORT),
});
run('web', 'pnpm', ['--filter', '@lfve/web', 'exec', 'vite', '--port', String(VITE_PORT)]);

await Promise.all([waitForPort(SERVER_PORT), waitForPort(VITE_PORT)]);
console.log('[dev] server + web ready, launching electron…');
run('electron', 'pnpm', ['--filter', '@lfve/desktop', 'exec', 'electron', '.'], {
  LFVE_DEV: '1',
  LFVE_SERVER_PORT: String(SERVER_PORT),
});
