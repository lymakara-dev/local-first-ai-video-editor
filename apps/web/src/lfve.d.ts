export {};

declare global {
  interface Window {
    lfve?: {
      serverPort: number;
      openFileDialog(): Promise<string[]>;
      showItemInFolder(path: string): void;
    };
  }
}
