import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import * as path from 'path';
import * as os from 'os';
import { processVideo } from './video-processor';
import { extractAudio } from './audio-extractor';
import { downloadYouTubeVideo, getYouTubeInfo } from './youtube-downloader';
import { processTextOverlay } from './text-overlay-processor';
import { BatchExportManager } from './batch-export-manager';

let mainWindow: BrowserWindow | null = null;
const batchExportManager = new BatchExportManager();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC handlers
ipcMain.handle('process-video', async (_, inputPath: string, outputPath: string, startTime: number, endTime: number) => {
  return await processVideo(inputPath, outputPath, startTime, endTime);
});

ipcMain.handle('extract-audio', async (_, videoPath: string, audioPath: string) => {
  return await extractAudio(videoPath, audioPath);
});

ipcMain.handle('download-youtube', async (_, url: string) => {
  try {
    const outputPath = path.join(os.tmpdir(), `youtube_${Date.now()}.mp4`);
    const downloadedPath = await downloadYouTubeVideo(url, outputPath);
    return downloadedPath;
  } catch (error: any) {
    throw new Error(`YouTube動画のダウンロードに失敗しました: ${error.message}`);
  }
});

ipcMain.handle('get-youtube-info', async (_, url: string) => {
  try {
    return await getYouTubeInfo(url);
  } catch (error: any) {
    throw new Error(`YouTube情報の取得に失敗しました: ${error.message}`);
  }
});

ipcMain.handle('select-video-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    properties: ['openFile'],
    filters: [
      { name: '動画ファイル', extensions: ['mp4', 'avi', 'mov', 'mkv', 'webm'] }
    ]
  });
  
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

ipcMain.handle('process-text-overlay', async (_, inputPath: string, outputPath: string, textOverlayConfig: any) => {
  return await processTextOverlay(inputPath, outputPath, textOverlayConfig);
});

ipcMain.handle('batch-export-add', async (_, tasks: any[]) => {
  return batchExportManager.addTasks(tasks);
});

ipcMain.handle('batch-export-start', async () => {
  return batchExportManager.start();
});

ipcMain.handle('batch-export-stop', async () => {
  return batchExportManager.stop();
});

ipcMain.handle('batch-export-get-status', async () => {
  return batchExportManager.getStatus();
});

// 進捗通知のイベント送信
batchExportManager.on('progress', (progress) => {
  mainWindow?.webContents.send('batch-export-progress', progress);
});

batchExportManager.on('complete', (result) => {
  mainWindow?.webContents.send('batch-export-complete', result);
});

batchExportManager.on('error', (error) => {
  mainWindow?.webContents.send('batch-export-error', error);
});

