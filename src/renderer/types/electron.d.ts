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
  analyzeWithGemini: (transcription: any[], apiKey: string, videoDescription?: string) => Promise<any>;
  getGeminiRateLimitStats: () => Promise<any>;
  splitSubtitle: (text: string, apiKey: string, maxLength?: number) => Promise<string[]>;
  saveTranscription: (transcription: any[], videoPath: string) => Promise<{ success: boolean; filePath?: string; message?: string }>;
  loadTranscription: () => Promise<{ success: boolean; videoPath?: string; transcription?: any[]; filePath?: string; message?: string }>;
  createProject: (projectName: string) => Promise<{ success: boolean; projectPath?: string; projectInfo?: any; message?: string }>;
  selectProject: () => Promise<{ success: boolean; projectPath?: string; projectInfo?: any; message?: string }>;
  getProjectFolders: (projectPath: string) => Promise<{ success: boolean; folders?: { videos: string; transcriptions: string; analysis: string; exports: string }; message?: string }>;
  onTranscriptionProgress: (callback: (progress: any) => void) => void;
  onClipsAIProgress: (callback: (progress: any) => void) => void;
  onClipsAIBatchProgress: (callback: (progress: any) => void) => void;
  getSystemFonts: () => Promise<{ success: boolean; fonts: string[]; error?: string }>;
  findClipsWithClipsAI: (videoPath: string, minDuration: number, maxDuration: number) => Promise<{
    clips: Array<{ id: number; start_time: number; end_time: number; duration: number; text: string }>;
    transcription: Array<{ text: string; start: number; end: number }>;
  }>;
  batchCreateClipsWithClipsAI: (videoPath: string, clips: any[], outputDir: string, aspectRatio?: number[], filenameTemplate?: string) => Promise<string[]>;
  toggleFullscreen: () => Promise<boolean>;
  setFullscreen: (fullscreen: boolean) => Promise<boolean>;
  isFullscreen: () => Promise<boolean>;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

