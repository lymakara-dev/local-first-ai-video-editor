import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { BrowserWindow, app, dialog, ipcMain, shell } from 'electron';

const isDev = process.env.LFVE_DEV === '1';
let serverChild: ChildProcess | null = null;
let serverPort = 0;

/**
 * Start the local NestJS service as a plain Node child process and wait for
 * it to print its bound port. In dev the orchestrator already runs the
 * server and hands us the port via LFVE_SERVER_PORT.
 */
function startServer(): Promise<number> {
  if (process.env.LFVE_SERVER_PORT) {
    return Promise.resolve(Number(process.env.LFVE_SERVER_PORT));
  }
  const entry = path.join(__dirname, '..', '..', 'server', 'dist', 'main.js');
  return new Promise((resolve, reject) => {
    serverChild = spawn('node', [entry], {
      env: { ...process.env, LFVE_PORT: '0' },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let buffer = '';
    const timeout = setTimeout(
      () => reject(new Error('Local server did not start within 30s')),
      30000,
    );
    serverChild.stdout!.on('data', (d: Buffer) => {
      buffer += d.toString();
      const m = /LFVE_SERVER_PORT=(\d+)/.exec(buffer);
      if (m) {
        clearTimeout(timeout);
        resolve(Number(m[1]));
      }
    });
    serverChild.on('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Local server exited early with code ${code}`));
    });
  });
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#0f1115',
    title: 'LFVE',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    void win.loadURL('http://localhost:5173');
  } else {
    void win.loadFile(path.join(__dirname, '..', '..', 'web', 'dist', 'index.html'));
  }
}

ipcMain.on('lfve:port', (event) => {
  event.returnValue = serverPort;
});

ipcMain.handle('dialog:open', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'Media',
        extensions: ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'mp3', 'wav', 'm4a', 'ogg', 'flac'],
      },
    ],
  });
  return result.canceled ? [] : result.filePaths;
});

ipcMain.handle('dialog:save', async (_event, defaultName: string) => {
  const result = await dialog.showSaveDialog({
    defaultPath: typeof defaultName === 'string' ? defaultName : 'export.mp4',
    filters: [{ name: 'MP4 video', extensions: ['mp4'] }],
  });
  return result.canceled ? null : result.filePath;
});

ipcMain.on('shell:reveal', (_event, filePath: string) => {
  if (typeof filePath === 'string') shell.showItemInFolder(filePath);
});

app
  .whenReady()
  .then(async () => {
    serverPort = await startServer();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  })
  .catch((err) => {
    dialog.showErrorBox('LFVE failed to start', String(err));
    app.quit();
  });

app.on('before-quit', () => {
  serverChild?.kill();
});

app.on('window-all-closed', () => {
  app.quit();
});
