import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  log: (level: string, message: string, args: any[]) => {
    // レンダラーからのログをIPC経由でメインプロセスに送信
    ipcRenderer.invoke('log', level, message, args);
  },
  getLogs: () => ipcRenderer.invoke('get-logs'),
  clearLogs: () => ipcRenderer.invoke('clear-logs'),
  getLogFilePath: () => ipcRenderer.invoke('get-log-file-path'),
  openLogFile: () => ipcRenderer.invoke('open-log-file'),
  onLog: (callback: (logEntry: any) => void) => {
    ipcRenderer.on('log-entry', (_, logEntry) => callback(logEntry));
  },
  processVideo: (inputPath: string, outputPath: string, startTime: number, endTime: number, exportSettings?: any) =>
    ipcRenderer.invoke('process-video', inputPath, outputPath, startTime, endTime, exportSettings),
  extractAudio: (videoPath: string, audioPath: string) =>
    ipcRenderer.invoke('extract-audio', videoPath, audioPath),
  readAudioFile: (audioPath: string) =>
    ipcRenderer.invoke('read-audio-file', audioPath),
  transcribeAudio: (audioPath: string, language?: string) =>
    ipcRenderer.invoke('transcribe-audio', audioPath, language),
  downloadYouTube: (url: string, outputPath?: string) =>
    ipcRenderer.invoke('download-youtube', url, outputPath),
  onYouTubeDownloadProgress: (callback: (progress: any) => void) => {
    ipcRenderer.on('youtube-download-progress', (_, progress) => callback(progress));
  },
  getYouTubeInfo: (url: string) =>
    ipcRenderer.invoke('get-youtube-info', url),
  getYouTubeSubtitles: (url: string, languages?: string[]) =>
    ipcRenderer.invoke('get-youtube-subtitles', url, languages),
  downloadYouTubeSegment: (url: string, startTime: number, endTime: number, outputPath?: string) =>
    ipcRenderer.invoke('download-youtube-segment', url, startTime, endTime, outputPath),
  onYouTubeSegmentDownloadProgress: (callback: (progress: any) => void) => {
    ipcRenderer.on('youtube-segment-download-progress', (_, progress) => callback(progress));
  },
  selectVideoFile: () =>
    ipcRenderer.invoke('select-video-file'),
  selectSavePath: (defaultFilename: string) =>
    ipcRenderer.invoke('select-save-path', defaultFilename),
  processTextOverlay: (inputPath: string, outputPath: string, textOverlayConfig: any) =>
    ipcRenderer.invoke('process-text-overlay', inputPath, outputPath, textOverlayConfig),
  batchExportAdd: (tasks: any[]) =>
    ipcRenderer.invoke('batch-export-add', tasks),
  batchExportStart: () =>
    ipcRenderer.invoke('batch-export-start'),
  batchExportStop: () =>
    ipcRenderer.invoke('batch-export-stop'),
  batchExportGetStatus: () =>
    ipcRenderer.invoke('batch-export-get-status'),
  onBatchExportProgress: (callback: (progress: any) => void) => {
    ipcRenderer.on('batch-export-progress', (_, progress) => callback(progress));
  },
  onBatchExportComplete: (callback: (result: any) => void) => {
    ipcRenderer.on('batch-export-complete', (_, result) => callback(result));
  },
  onBatchExportError: (callback: (error: any) => void) => {
    ipcRenderer.on('batch-export-error', (_, error) => callback(error));
  },
  getTempPath: (filename: string) =>
    ipcRenderer.invoke('get-temp-path', filename),
  analyzeWithGemini: (transcription: any[], apiKey: string, videoDescription?: string) =>
    ipcRenderer.invoke('analyze-with-gemini', transcription, apiKey, videoDescription),
        getGeminiRateLimitStats: () =>
          ipcRenderer.invoke('get-gemini-rate-limit-stats'),
        splitSubtitle: (text: string, apiKey: string, maxLength?: number) =>
          ipcRenderer.invoke('split-subtitle', text, apiKey, maxLength),
  saveTranscription: (transcription: any[], videoPath: string) =>
    ipcRenderer.invoke('save-transcription', transcription, videoPath),
  loadTranscription: () =>
    ipcRenderer.invoke('load-transcription'),
  createProject: (projectName: string) =>
    ipcRenderer.invoke('create-project', projectName),
  selectProject: () =>
    ipcRenderer.invoke('select-project'),
  getProjectFolders: (projectPath: string) =>
    ipcRenderer.invoke('get-project-folders', projectPath),
  onTranscriptionProgress: (callback: (progress: any) => void) => {
    ipcRenderer.on('transcription-progress', (_, progress) => callback(progress));
  },
  onClipsAIProgress: (callback: (progress: any) => void) => {
    ipcRenderer.on('clipsai-progress', (_, progress) => callback(progress));
  },
  onClipsAIBatchProgress: (callback: (progress: any) => void) => {
    ipcRenderer.on('clipsai-batch-progress', (_, progress) => callback(progress));
  },
  getSystemFonts: () => ipcRenderer.invoke('get-system-fonts'),
  findClipsWithClipsAI: (videoPath: string, minDuration: number, maxDuration: number) =>
    ipcRenderer.invoke('clipsai-find-clips', videoPath, minDuration, maxDuration),
  batchCreateClipsWithClipsAI: (videoPath: string, clips: any[], outputDir: string, aspectRatio?: number[], filenameTemplate?: string) =>
    ipcRenderer.invoke('clipsai-batch-create-clips', videoPath, clips, outputDir, aspectRatio, filenameTemplate),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  setFullscreen: (fullscreen: boolean) => ipcRenderer.invoke('set-fullscreen', fullscreen),
  isFullscreen: () => ipcRenderer.invoke('is-fullscreen'),
});

