export interface ElectronAPI {
  processVideo: (inputPath: string, outputPath: string, startTime: number, endTime: number, exportSettings?: any) => Promise<string>;
  extractAudio: (videoPath: string, audioPath: string) => Promise<string>;
  readAudioFile: (audioPath: string) => Promise<ArrayBuffer>;
  downloadYouTube: (url: string, outputPath?: string) => Promise<string>;
  onYouTubeDownloadProgress: (callback: (progress: any) => void) => void;
  getYouTubeInfo: (url: string) => Promise<{ title: string; duration: number; thumbnail: string }>;
  selectVideoFile: () => Promise<string | null>;
  processTextOverlay: (inputPath: string, outputPath: string, textOverlayConfig: any) => Promise<string>;
  batchExportAdd: (tasks: any[]) => Promise<void>;
  batchExportStart: () => Promise<void>;
  batchExportStop: () => Promise<void>;
  batchExportGetStatus: () => Promise<any>;
  onBatchExportProgress: (callback: (progress: any) => void) => void;
  onBatchExportComplete: (callback: (result: any) => void) => void;
  onBatchExportError: (callback: (error: any) => void) => void;
  getLogs: () => Promise<any[]>;
  clearLogs: () => Promise<void>;
  getLogFilePath: () => Promise<string>;
  openLogFile: () => Promise<void>;
  onLog: (callback: (logEntry: any) => void) => void;
  getTempPath: (filename: string) => Promise<string>;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

