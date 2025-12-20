import { contextBridge, ipcRenderer } from 'electron';
// @ts-ignore - electron-logの型定義が含まれていない場合がある
import log from 'electron-log';

contextBridge.exposeInMainWorld('electronAPI', {
  log: (level: string, message: string, args: any[]) => {
    // レンダラーからのログをメインプロセスで記録
    if (level === 'info') log.info(message, ...args);
    else if (level === 'error') log.error(message, ...args);
    else if (level === 'warn') log.warn(message, ...args);
    else if (level === 'debug') log.debug(message, ...args);
  },
  getLogs: () => ipcRenderer.invoke('get-logs'),
  clearLogs: () => ipcRenderer.invoke('clear-logs'),
  getLogFilePath: () => ipcRenderer.invoke('get-log-file-path'),
  openLogFile: () => ipcRenderer.invoke('open-log-file'),
  onLog: (callback: (logEntry: any) => void) => {
    ipcRenderer.on('log-entry', (_, logEntry) => callback(logEntry));
  },
  processVideo: (inputPath: string, outputPath: string, startTime: number, endTime: number) =>
    ipcRenderer.invoke('process-video', inputPath, outputPath, startTime, endTime),
  extractAudio: (videoPath: string, audioPath: string) =>
    ipcRenderer.invoke('extract-audio', videoPath, audioPath),
  readAudioFile: (audioPath: string) =>
    ipcRenderer.invoke('read-audio-file', audioPath),
  downloadYouTube: (url: string) =>
    ipcRenderer.invoke('download-youtube', url),
  getYouTubeInfo: (url: string) =>
    ipcRenderer.invoke('get-youtube-info', url),
  selectVideoFile: () =>
    ipcRenderer.invoke('select-video-file'),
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
});

