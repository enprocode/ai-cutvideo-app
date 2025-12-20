import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import * as path from 'path';
import * as os from 'os';
// @ts-ignore - electron-logの型定義が含まれていない場合がある
import log from 'electron-log';
import { processVideo } from '@/main/video-processor';
import { extractAudio } from '@/main/audio-extractor';
import { downloadYouTubeVideo, getYouTubeInfo } from '@/main/youtube-downloader';
import { processTextOverlay } from '@/main/text-overlay-processor';
import { BatchExportManager } from '@/main/batch-export-manager';

// electron-logの設定
log.transports.file.level = 'info';
log.transports.console.level = 'info';
log.transports.file.maxSize = 10 * 1024 * 1024; // 10MB
log.transports.file.format = '[{y}-{m}-{d} {h}:{i}:{s}.{ms}] [{level}] {text}';

let mainWindow: BrowserWindow | null = null;
const batchExportManager = new BatchExportManager();

log.info('Electronアプリを起動しています...');
log.info('Node.js version:', process.versions.node);
log.info('Electron version:', process.versions.electron);
log.info('Platform:', process.platform);
log.info('Log file location:', log.transports.file.getFile().path);

function createWindow() {
  log.info('ウィンドウを作成しています...');
  
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // レンダラープロセスのログも表示
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    log.error('ページの読み込みに失敗しました:', errorCode, errorDescription);
  });

  mainWindow.webContents.on('console-message', (event, level, message) => {
    if (level === 0) log.info('[Renderer]', message);
    else if (level === 1) log.warn('[Renderer]', message);
    else if (level === 2) log.error('[Renderer]', message);
  });

  // レンダラーのエラーもキャッチ
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    log.error('レンダラープロセスがクラッシュしました:', details);
  });

  if (process.env.NODE_ENV === 'development') {
    log.info('開発モード: http://localhost:5173 を読み込みます');
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    const rendererPath = path.join(__dirname, '../renderer/index.html');
    log.info('本番モード:', rendererPath);
    mainWindow.loadFile(rendererPath);
  }
  
  log.info('ウィンドウの作成が完了しました');
}

app.whenReady().then(() => {
  log.info('Electronアプリの準備が完了しました');
  createWindow();

  app.on('activate', () => {
    log.info('アプリがアクティブになりました');
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('ready', () => {
  log.info('アプリが準備完了しました');
});

app.on('will-quit', () => {
  log.info('アプリを終了します');
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC handlers
ipcMain.handle('process-video', async (_, inputPath: string, outputPath: string, startTime: number, endTime: number) => {
  log.info('動画処理を開始:', { inputPath, outputPath, startTime, endTime });
  try {
    const result = await processVideo(inputPath, outputPath, startTime, endTime);
    log.info('動画処理が完了しました:', result);
    return result;
  } catch (error: any) {
    log.error('動画処理エラー:', error.message);
    throw error;
  }
});

ipcMain.handle('extract-audio', async (_, videoPath: string, audioPath: string) => {
  log.info('音声抽出を開始:', { videoPath, audioPath });
  try {
    const result = await extractAudio(videoPath, audioPath);
    log.info('音声抽出が完了しました:', result);
    return result;
  } catch (error: any) {
    log.error('音声抽出エラー:', error.message);
    throw error;
  }
});

ipcMain.handle('read-audio-file', async (_, audioPath: string) => {
  const fs = require('fs');
  const audioData = fs.readFileSync(audioPath);
  // BufferをArrayBufferに変換
  return audioData.buffer.slice(audioData.byteOffset, audioData.byteOffset + audioData.byteLength);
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

// ログ管理
const logEntries: Array<{ level: string; message: string; timestamp: string }> = [];
const MAX_LOG_ENTRIES = 1000;

function addLogEntry(level: string, message: string) {
  const entry = {
    level,
    message,
    timestamp: new Date().toISOString(),
  };
  logEntries.push(entry);
  if (logEntries.length > MAX_LOG_ENTRIES) {
    logEntries.shift();
  }
  // リアルタイムでレンダラーに送信
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('log-entry', entry);
  }
}

// electron-logのhookを設定してログをキャッチ
log.hooks.push((message: any, transport: any) => {
  if (transport !== log.transports.console) {
    const level = message.level || 'info';
    const text = message.data?.map((arg: any) => 
      typeof arg === 'object' ? JSON.stringify(arg) : String(arg)
    ).join(' ') || '';
    addLogEntry(level, text);
  }
  return message;
});

ipcMain.handle('get-logs', () => {
  return logEntries;
});

ipcMain.handle('clear-logs', () => {
  logEntries.length = 0;
});

ipcMain.handle('get-log-file-path', () => {
  return log.transports.file.getFile().path;
});

ipcMain.handle('open-log-file', () => {
  const { shell } = require('electron');
  const logPath = log.transports.file.getFile().path;
  shell.showItemInFolder(logPath);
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

