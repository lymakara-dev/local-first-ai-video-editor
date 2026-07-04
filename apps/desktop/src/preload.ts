import { contextBridge, ipcRenderer } from 'electron';

const serverPort = ipcRenderer.sendSync('lfve:port') as number;

contextBridge.exposeInMainWorld('lfve', {
  serverPort,
  openFileDialog: (): Promise<string[]> => ipcRenderer.invoke('dialog:open'),
  saveFileDialog: (defaultName: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:save', defaultName),
  showItemInFolder: (filePath: string): void => {
    ipcRenderer.send('shell:reveal', filePath);
  },
});
