export {};

declare global {
  interface Window {
    lfve?: {
      serverPort: number;
      openFileDialog(): Promise<string[]>;
      saveFileDialog(defaultName: string): Promise<string | null>;
      showItemInFolder(path: string): void;
    };
  }
}
