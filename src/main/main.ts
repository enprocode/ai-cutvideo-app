// パスエイリアスの解決を最初に設定（他のimportより前に）
import * as path from 'path';
// 実行時はdist/main/main.jsから実行されるため、distディレクトリを基準にする
const projectRoot = path.resolve(__dirname, '../..');

// module-aliasがインストールされている場合のみ使用
let moduleAlias: any = null;
try {
  // require.resolveでモジュールの存在を確認
  require.resolve('module-alias');
  // @ts-ignore - module-aliasの型定義が含まれていない場合がある
  moduleAlias = require('module-alias');
  moduleAlias.addAliases({
    '@': path.join(projectRoot, 'dist'),
  });
} catch (error) {
  // module-aliasがインストールされていない場合は、Node.jsのrequireを拡張
  const Module = require('module');
  const originalRequire = Module.prototype.require;
  Module.prototype.require = function(id: string) {
    if (id.startsWith('@/')) {
      const aliasPath = id.replace('@/', '');
      const resolvedPath = path.join(projectRoot, 'dist', aliasPath);
      return originalRequire.call(this, resolvedPath);
    }
    return originalRequire.call(this, id);
  };
}

import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import * as os from 'os';
import * as fs from 'fs/promises';
import * as fsSync from 'fs';
// @ts-ignore - electron-logの型定義が含まれていない場合がある
import log from 'electron-log';
import { startPythonServer, stopPythonServer, callPythonAPI, isServerReady } from './python-server';
import { BatchExportManager } from './batch-export-manager';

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

  // 開発モードの判定（NODE_ENVが設定されていない場合も開発モードとみなす）
  const isDevelopment = process.env.NODE_ENV !== 'production';

  // ラップトップの一般的な画面サイズに合わせて設定
  // 全画面表示オプションを追加（デフォルトはfalse、ユーザーが切り替え可能）
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    show: false, // 最初は非表示にして、読み込み完了後に表示
    fullscreen: false, // 全画面表示（デフォルトはfalse）
    fullscreenable: true, // 全画面表示を許可
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // 開発環境ではViteの開発サーバー(http://localhost)からローカル動画ファイル(file://)への
      // アクセスを許可するために無効化。本番ビルドはfile://から読み込むため既定値(true)のまま安全に動作する
      webSecurity: !isDevelopment,
    },
  });

  // プログレスバーを表示
  mainWindow.setProgressBar(0.1);

  // ウィンドウが準備できたら表示
  mainWindow.once('ready-to-show', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.setProgressBar(-1); // プログレスバーを非表示
    }
  });

  // レンダラープロセスのログも表示
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    log.error('ページの読み込みに失敗しました:', errorCode, errorDescription);
  });

  mainWindow.webContents.on('console-message', (event, level, message) => {
    // 開発環境ではCSP警告をフィルタリング（Viteの開発サーバーはunsafe-evalを使用）
    if (isDevelopment && typeof message === 'string' && message.includes('Content Security Policy')) {
      return; // CSP警告を表示しない
    }
    if (level === 0) log.info('[Renderer]', message);
    else if (level === 1) log.warn('[Renderer]', message);
    else if (level === 2) log.error('[Renderer]', message);
  });

  // レンダラーのエラーもキャッチ
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    log.error('レンダラープロセスがクラッシュしました:', details);
  });

  // レンダラーのJavaScriptエラーをキャッチ
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    log.error('ページの読み込みに失敗しました:', { errorCode, errorDescription, validatedURL });
    if (mainWindow) {
      mainWindow.setProgressBar(-1); // エラー時はプログレスバーを非表示
    }
  });

  // ページの読み込み進捗をプログレスバーに反映
  mainWindow.webContents.on('did-start-loading', () => {
    if (mainWindow) {
      mainWindow.setProgressBar(0.2);
    }
  });

  mainWindow.webContents.on('did-frame-finish-load', () => {
    if (mainWindow) {
      mainWindow.setProgressBar(0.5);
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (mainWindow) {
      mainWindow.setProgressBar(0.8);
      setTimeout(() => {
        if (mainWindow) {
          mainWindow.setProgressBar(-1); // 読み込み完了後、プログレスバーを非表示
        }
      }, 500);
    }
  });

  // レンダラーのJavaScriptエラーをキャッチ
  mainWindow.webContents.on('unresponsive', () => {
    log.warn('レンダラープロセスが応答しなくなりました');
  });

  mainWindow.webContents.on('crashed', (event, killed) => {
    log.error('レンダラープロセスがクラッシュしました:', { killed });
  });

  // Viteサーバーが起動するまでポーリングで確認
  const checkViteServer = async (retries = 30) => {
    try {
      const http = require('http');
      const checkServer = () => {
        return new Promise<boolean>((resolve) => {
          const req = http.get('http://localhost:5173', (res: any) => {
            resolve(true);
          });
          req.on('error', () => {
            resolve(false);
          });
          req.setTimeout(1000, () => {
            req.destroy();
            resolve(false);
          });
        });
      };
      
      const isReady = await checkServer();
      if (isReady) {
        log.info('Viteサーバーが起動しました');
        mainWindow?.setProgressBar(0.7);
        mainWindow?.loadURL('http://localhost:5173').catch((error) => {
          log.error('Viteサーバーへの接続に失敗しました:', error);
          mainWindow?.setProgressBar(-1);
        });
      } else if (retries > 0) {
        log.info(`Viteサーバーの起動を待っています... (残り${retries}回)`);
        // プログレスバーを更新（待機中）
        const progress = 0.3 + (30 - retries) * 0.01;
        mainWindow?.setProgressBar(Math.min(progress, 0.6));
        setTimeout(() => checkViteServer(retries - 1), 1000);
      } else {
        log.warn('Viteサーバーが起動しませんでした。フォールバック: ビルド済みファイルを読み込みます');
        mainWindow?.setProgressBar(0.7);
        const rendererPath = path.join(__dirname, '../renderer/index.html');
        mainWindow?.loadFile(rendererPath).catch((err) => {
          log.error('ファイルの読み込みにも失敗しました:', err);
          mainWindow?.setProgressBar(-1);
        });
      }
    } catch (error) {
      log.error('Viteサーバーの確認中にエラーが発生しました:', error);
      mainWindow?.setProgressBar(0.7);
      const rendererPath = path.join(__dirname, '../renderer/index.html');
      mainWindow?.loadFile(rendererPath).catch((err) => {
        log.error('ファイルの読み込みにも失敗しました:', err);
        mainWindow?.setProgressBar(-1);
      });
    }
  };
  
  if (isDevelopment) {
    log.info('開発モード: http://localhost:5173 を読み込みます');
    if (mainWindow) {
      mainWindow.webContents.openDevTools();
      
      // まずローディング画面を表示（開発環境ではsrc/renderer/loading.htmlを使用）
      const projectRoot = path.resolve(__dirname, '../..');
      const loadingPath = path.join(projectRoot, 'src/renderer/loading.html');
      log.info('ローディング画面を表示:', loadingPath);
      
      // ローディング画面を読み込んでから、Viteサーバーのチェックを開始
      mainWindow.loadFile(loadingPath).then(() => {
        log.info('ローディング画面の読み込みが完了しました');
        // ローディング画面が読み込まれた後、少し待ってからViteサーバーをチェック
        setTimeout(() => {
          checkViteServer();
        }, 500);
      }).catch((error) => {
        log.error('ローディング画面の読み込みに失敗しました:', error);
        // ローディング画面が読み込めない場合、直接Viteサーバーをチェック
        checkViteServer();
      });
    }
  } else {
    // 本番モード: まずローディング画面を表示
    if (mainWindow) {
      const loadingPath = path.join(__dirname, '../renderer/loading.html');
      log.info('ローディング画面を表示:', loadingPath);
      mainWindow.loadFile(loadingPath).then(() => {
        // ローディング画面が読み込まれた後、メインアプリを読み込む
        setTimeout(() => {
          if (mainWindow) {
            const rendererPath = path.join(__dirname, '../renderer/index.html');
            log.info('本番モード:', rendererPath);
            mainWindow.setProgressBar(0.7);
            mainWindow.loadFile(rendererPath).catch((error) => {
              log.error('ファイルの読み込みに失敗しました:', error);
              if (mainWindow) {
                mainWindow.setProgressBar(-1);
              }
            });
          }
        }, 1000);
    }).catch((error) => {
      log.error('ローディング画面の読み込みに失敗しました:', error);
      // ローディング画面が読み込めない場合、直接メインアプリを読み込む
      if (mainWindow) {
        const rendererPath = path.join(__dirname, '../renderer/index.html');
        log.info('本番モード:', rendererPath);
        mainWindow.setProgressBar(0.7);
        mainWindow.loadFile(rendererPath).catch((err) => {
          log.error('ファイルの読み込みに失敗しました:', err);
          if (mainWindow) {
            mainWindow.setProgressBar(-1);
          }
        });
      }
    });
    }
  }
  
  log.info('ウィンドウの作成が完了しました');
}

app.whenReady().then(async () => {
  log.info('Electronアプリの準備が完了しました');
  
  // Pythonサーバーを起動
  try {
    await startPythonServer();
    log.info('Pythonバックエンドサーバーが起動しました');
  } catch (error: any) {
    log.error('Pythonサーバーの起動に失敗しました:', error);
    // サーバーが起動しなくてもアプリは起動する（旧実装にフォールバック）
  }
  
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

app.on('window-all-closed', async () => {
  // Pythonサーバーを停止
  await stopPythonServer();
  
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', async () => {
  // Pythonサーバーを停止
  await stopPythonServer();
});

// IPC handlers
ipcMain.handle('get-temp-path', async (_, filename: string) => {
  return path.join(os.tmpdir(), filename);
});

ipcMain.handle('analyze-with-gemini', async (_, transcription: any[], apiKey: string, videoDescription?: string) => {
  try {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }
    log.info('Gemini分析を開始:', { segments: transcription.length });
    const result = await callPythonAPI('/api/gemini/analyze', 'POST', {
      transcription,
      api_key: apiKey,
      video_description: videoDescription
    });
    log.info('Gemini分析が完了しました:', { highlights: result.result?.highlights?.length || 0 });
    return result.result;
  } catch (error: any) {
    log.error('Gemini分析エラー:', error);
    throw new Error(`Gemini分析に失敗しました: ${error.message}`);
  }
});

ipcMain.handle('clipsai-find-clips', async (_, videoPath: string, minDuration: number, maxDuration: number) => {
  try {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }
    log.info('Clips AIクリップ検出を開始:', { videoPath, minDuration, maxDuration });
    
    // WebSocket経由でクリップ検出（進捗通知付き）
    return new Promise((resolve, reject) => {
      const WebSocket = require('ws');
      const ws = new WebSocket(`ws://127.0.0.1:8000/ws/clipsai/find-clips`);
      
      ws.on('open', () => {
        log.info('Clips AI WebSocket接続が確立されました');
        // リクエストを送信
        ws.send(JSON.stringify({
          video_path: videoPath,
          min_clip_duration: minDuration,
          max_clip_duration: maxDuration
        }));
      });
      
      ws.on('message', (data: Buffer) => {
        try {
          const message = JSON.parse(data.toString());
          
          if (message.type === 'progress') {
            // 進捗情報をフロントエンドに送信
            if (mainWindow) {
              mainWindow.webContents.send('clipsai-progress', {
                percent: message.percent || 0,
                message: message.message || '処理中...'
              });
            }
          } else if (message.type === 'complete') {
            if (message.clips) {
              log.info('Clips AIクリップ検出が完了しました:', { 
                clips: message.clips.length,
                transcription: message.transcription?.length || 0
              });
              ws.close();
              resolve({
                clips: message.clips,
                transcription: message.transcription || []
              });
            } else {
              log.error('クリップ検出完了しましたが、クリップが取得できませんでした');
              ws.close();
              reject(new Error('クリップ検出完了しましたが、クリップが取得できませんでした'));
            }
          } else if (message.type === 'error') {
            log.error('Clips AIクリップ検出エラー:', message.error);
            ws.close();
            reject(new Error(message.error || 'クリップ検出に失敗しました'));
          }
        } catch (error: any) {
          log.error('WebSocketメッセージの解析エラー:', error);
          ws.close();
          reject(new Error(`メッセージ解析エラー: ${error.message}`));
        }
      });
      
      ws.on('error', (error: any) => {
        log.error('WebSocketエラー:', error);
        reject(new Error(`WebSocket接続エラー: ${error.message}`));
      });
      
      ws.on('close', () => {
        log.info('Clips AI WebSocket接続が閉じられました');
      });
    });
  } catch (error: any) {
    log.error('Clips AIクリップ検出エラー:', error);
    throw new Error(`クリップ検出に失敗しました: ${error.message}`);
  }
});

ipcMain.handle('clipsai-batch-create-clips', async (_, videoPath: string, clips: any[], outputDir: string, aspectRatio?: number[], filenameTemplate?: string) => {
  try {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }
    log.info('Clips AIバッチクリップ作成を開始:', { videoPath, clipsCount: clips.length, outputDir });
    
    // WebSocket経由でバッチクリップ作成（進捗通知付き）
    return new Promise((resolve, reject) => {
      const WebSocket = require('ws');
      const ws = new WebSocket(`ws://127.0.0.1:8000/ws/clipsai/batch-create-clips`);
      
      ws.on('open', () => {
        log.info('Clips AIバッチ作成WebSocket接続が確立されました');
        // リクエストを送信
        ws.send(JSON.stringify({
          video_path: videoPath,
          clips: clips,
          output_dir: outputDir,
          aspect_ratio: aspectRatio,
          filename_template: filenameTemplate || "clip_{id:03d}_{start:.1f}s-{end:.1f}s.mp4"
        }));
      });
      
      ws.on('message', (data: Buffer) => {
        try {
          const message = JSON.parse(data.toString());
          
          if (message.type === 'progress') {
            // 進捗情報をフロントエンドに送信
            if (mainWindow) {
              mainWindow.webContents.send('clipsai-batch-progress', {
                percent: message.percent || 0,
                message: message.message || '処理中...',
                completed: message.completed || 0,
                total: message.total || 0,
                current: message.current || ''
              });
            }
          } else if (message.type === 'complete') {
            if (message.paths) {
              log.info('Clips AIバッチクリップ作成が完了しました:', { count: message.count });
              ws.close();
              resolve(message.paths);
            } else {
              log.error('バッチクリップ作成完了しましたが、パスが取得できませんでした');
              ws.close();
              reject(new Error('バッチクリップ作成完了しましたが、パスが取得できませんでした'));
            }
          } else if (message.type === 'error') {
            log.error('Clips AIバッチクリップ作成エラー:', message.error);
            ws.close();
            reject(new Error(message.error || 'バッチクリップ作成に失敗しました'));
          }
        } catch (error: any) {
          log.error('WebSocketメッセージの解析エラー:', error);
          ws.close();
          reject(new Error(`メッセージ解析エラー: ${error.message}`));
        }
      });
      
      ws.on('error', (error: any) => {
        log.error('WebSocketエラー:', error);
        reject(new Error(`WebSocket接続エラー: ${error.message}`));
      });
      
      ws.on('close', () => {
        log.info('Clips AIバッチ作成WebSocket接続が閉じられました');
      });
    });
  } catch (error: any) {
    log.error('Clips AIバッチクリップ作成エラー:', error);
    throw new Error(`バッチクリップ作成に失敗しました: ${error.message}`);
  }
});

// エラーログの頻度制限（同じエラーを繰り返しログに出力しない）
let lastRateLimitErrorTime = 0;
const RATE_LIMIT_ERROR_LOG_INTERVAL = 10000; // 10秒ごとに1回だけログに出力

  ipcMain.handle('split-subtitle', async (_, text: string, apiKey: string, maxLength?: number) => {
    log.info('字幕分割リクエスト:', { textLength: text.length, maxLength });
    try {
      if (!isServerReady()) {
        throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
      }
      
      const result = await callPythonAPI('/api/gemini/split-subtitle', 'POST', {
        text,
        api_key: apiKey,
        max_length: maxLength || 50
      });
      
      return result.segments;
    } catch (error: any) {
      log.error('字幕分割エラー:', error.message);
      throw error;
    }
  });

  ipcMain.handle('get-gemini-rate-limit-stats', async () => {
  try {
    if (!isServerReady()) {
      // サーバーが起動していない場合はデフォルト値を返す（エラーログは出さない）
      return {
        requests_this_minute: 0,
        requests_today: 0,
        tokens_this_minute: 0,
        max_rpm: 15,
        max_tpm: 32000,
        max_rpd: 1500,
        remaining_today: 1500,
        remaining_tpm: 32000
      };
    }
    const result = await callPythonAPI('/api/gemini/rate-limit-stats', 'GET');
    lastRateLimitErrorTime = 0; // 成功したらエラー時間をリセット
    return result.stats;
  } catch (error: any) {
    // エラーログの頻度を制限（10秒に1回だけ）
    const now = Date.now();
    if (now - lastRateLimitErrorTime > RATE_LIMIT_ERROR_LOG_INTERVAL) {
      log.warn('Geminiレート制限統計取得エラー（Pythonサーバーが起動していない可能性があります）:', error.message);
      lastRateLimitErrorTime = now;
    }
    // エラーが発生した場合はデフォルト値を返す
    return {
      requests_this_minute: 0,
      requests_today: 0,
      tokens_this_minute: 0,
      max_rpm: 15,
      max_tpm: 32000,
      max_rpd: 1500,
      remaining_today: 1500,
      remaining_tpm: 32000
    };
  }
});

ipcMain.handle('process-video', async (_, inputPath: string, outputPath: string, startTime: number, endTime: number, exportSettings?: any) => {
  log.info('動画処理を開始:', { inputPath, outputPath, startTime, endTime, exportSettings });
  try {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }
    const result = await callPythonAPI('/api/video/process', 'POST', {
      input_path: inputPath,
      output_path: outputPath,
      start_time: startTime,
      end_time: endTime,
      resolution: exportSettings?.resolution || '1080p',
      bitrate: exportSettings?.bitrate || '5000k',
      framerate: exportSettings?.framerate || 30,
      audio_quality: exportSettings?.audioQuality || 128
    });
    log.info('動画処理が完了しました:', result.path);
    return result.path;
  } catch (error: any) {
    log.error('動画処理エラー:', error.message);
    throw error;
  }
});

ipcMain.handle('extract-audio', async (_, videoPath: string, audioPath: string) => {
  log.info('音声抽出を開始:', { videoPath, audioPath });
  try {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }
    const result = await callPythonAPI('/api/video/extract-audio', 'POST', {
      video_path: videoPath,
      audio_path: audioPath
    });
    log.info('音声抽出が完了しました:', result.path);
    return result.path;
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

ipcMain.handle('transcribe-audio', async (_, audioPath: string, language?: string) => {
  log.info('文字起こしを開始:', { audioPath, language });
  try {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }
    
    // WebSocket経由で文字起こし（進捗通知付き）
    return new Promise((resolve, reject) => {
      const WebSocket = require('ws');
      const ws = new WebSocket(`ws://127.0.0.1:8000/ws/transcribe`);
      
      ws.on('open', () => {
        log.info('文字起こしWebSocket接続が確立されました');
        ws.send(JSON.stringify({
          audio_path: audioPath,
          language: language || 'ja'
        }));
      });
      
      ws.on('message', (data: Buffer) => {
        try {
          const message = JSON.parse(data.toString());
          
          if (message.type === 'progress') {
            // 進捗情報をフロントエンドに送信
            const progress = message.data;
            if (mainWindow) {
              mainWindow.webContents.send('transcription-progress', {
                percent: progress.percent || 0,
                percentStr: progress.percent_str || '0%',
                message: progress.message || '文字起こし中...',
                status: progress.status
              });
            }
          } else if (message.type === 'complete') {
            if (message.segments) {
              log.info('文字起こしが完了しました:', { segments: message.segments.length });
              ws.close();
              resolve(message.segments);
            } else {
              log.error('文字起こし完了しましたが、セグメントが取得できませんでした');
              ws.close();
              reject(new Error('文字起こし完了しましたが、セグメントが取得できませんでした'));
            }
          } else if (message.type === 'error') {
            log.error('文字起こしエラー:', message.error);
            ws.close();
            reject(new Error(message.error));
          }
        } catch (error: any) {
          log.error('WebSocketメッセージの解析エラー:', error);
        }
      });
      
      ws.on('error', (error: Error) => {
        log.error('WebSocketエラー:', error);
        reject(new Error(`WebSocket接続エラー: ${error.message}`));
      });
      
      ws.on('close', () => {
        log.info('文字起こしWebSocket接続が閉じられました');
      });
    });
  } catch (error: any) {
    log.error('文字起こしエラー:', error.message);
    // Pythonサーバーがクラッシュした可能性がある場合は、再起動を試みる
    if (error.message.includes('socket hang up') || error.message.includes('ECONNRESET')) {
      log.warn('Pythonサーバーがクラッシュした可能性があります。再起動を試みます...');
      try {
        await stopPythonServer();
        await new Promise(resolve => setTimeout(resolve, 2000)); // 2秒待機
        await startPythonServer();
        log.info('Pythonサーバーを再起動しました');
      } catch (restartError: any) {
        log.error('Pythonサーバーの再起動に失敗しました:', restartError.message);
      }
    }
    throw error;
  }
});

ipcMain.handle('download-youtube', async (_, url: string, outputPath?: string) => {
  try {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }
    const finalOutputPath = outputPath || path.join(os.tmpdir(), `youtube_${Date.now()}.mp4`);
    log.info('YouTube動画のダウンロードを開始:', { url, outputPath: finalOutputPath });
    
    // WebSocket経由でダウンロード（進捗通知付き）
    return new Promise((resolve, reject) => {
      const WebSocket = require('ws');
      const ws = new WebSocket(`ws://127.0.0.1:8000/ws/youtube/download`);
      
      ws.on('open', () => {
        log.info('WebSocket接続が確立されました');
        ws.send(JSON.stringify({
          url,
          output_path: finalOutputPath
        }));
      });
      
      ws.on('message', (data: Buffer) => {
        try {
          const message = JSON.parse(data.toString());
          
          if (message.type === 'progress') {
            // 進捗情報をフロントエンドに送信
            const progress = message.data;
            if (mainWindow) {
              // エンコード進捗の場合
              if (progress.status === 'encoding' || progress.status === 'encoding_finished') {
                mainWindow.webContents.send('youtube-download-progress', {
                  percent: progress.percent || 0,
                  percentStr: progress.percent_str || 'エンコード中...',
                  speed: 'N/A',
                  status: progress.status,
                  message: progress.message || 'エンコード処理中...'
                });
              } else {
                // ダウンロード進捗の場合
                mainWindow.webContents.send('youtube-download-progress', {
                  percent: progress.percent || 0,
                  percentStr: progress.percent_str || '0%',
                  speed: progress.speed || 'N/A',
                  status: progress.status
                });
              }
            }
          } else if (message.type === 'complete') {
            if (message.path) {
              log.info('YouTubeダウンロード完了:', message.path);
              ws.close();
              resolve(message.path);
            } else {
              log.error('YouTubeダウンロード完了しましたが、ファイルパスが取得できませんでした');
              ws.close();
              reject(new Error('ダウンロード完了しましたが、ファイルパスが取得できませんでした'));
            }
          } else if (message.type === 'error') {
            log.error('YouTubeダウンロードエラー:', message.error);
            ws.close();
            reject(new Error(message.error));
          }
        } catch (error: any) {
          log.error('WebSocketメッセージの解析エラー:', error);
        }
      });
      
      ws.on('error', (error: Error) => {
        log.error('WebSocketエラー:', error);
        reject(new Error(`WebSocket接続エラー: ${error.message}`));
      });
      
      ws.on('close', () => {
        log.info('WebSocket接続が閉じられました');
      });
    });
  } catch (error: any) {
    log.error('YouTube動画のダウンロードエラー:', error);
    throw new Error(`YouTube動画のダウンロードに失敗しました: ${error.message}`);
  }
});

ipcMain.handle('get-youtube-info', async (_, url: string) => {
  log.info('YouTube情報の取得を開始:', url);
  try {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }
    const result = await callPythonAPI('/api/youtube/info', 'POST', { url });
    log.info('YouTube情報の取得が完了しました:', result.info.title);
    return result.info;
  } catch (error: any) {
    log.error('YouTube情報の取得に失敗しました:', error);
    if (error.message) {
      log.error('エラーメッセージ:', error.message);
    }
    if (error.stack) {
      log.error('エラースタック:', error.stack);
    }
    throw new Error(`YouTube情報の取得に失敗しました: ${error.message}`);
  }
});

ipcMain.handle('get-youtube-subtitles', async (_, url: string, languages?: string[]) => {
  log.info('YouTube字幕の取得を開始:', url);
  try {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }
    const result = await callPythonAPI('/api/youtube/subtitles', 'POST', { 
      url,
      languages: languages || ['ja', 'en']
    });
    log.info('YouTube字幕の取得が完了しました:', { segments: result.segments?.length || 0 });
    return result;
  } catch (error: any) {
    log.error('YouTube字幕の取得に失敗しました:', error);
    throw new Error(`YouTube字幕の取得に失敗しました: ${error.message}`);
  }
});

ipcMain.handle('download-youtube-segment', async (_, url: string, startTime: number, endTime: number, outputPath?: string) => {
  try {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }
    const finalOutputPath = outputPath || path.join(os.tmpdir(), `youtube_segment_${Date.now()}.mp4`);
    log.info('YouTube動画のセグメントダウンロードを開始:', { url, startTime, endTime, outputPath: finalOutputPath });
    
    // WebSocket経由でダウンロード（進捗通知付き）
    return new Promise((resolve, reject) => {
      const WebSocket = require('ws');
      const ws = new WebSocket(`ws://127.0.0.1:8000/ws/youtube/download-segment`);
      
      ws.on('open', () => {
        log.info('WebSocket接続が確立されました');
        ws.send(JSON.stringify({
          url,
          start_time: startTime,
          end_time: endTime,
          output_path: finalOutputPath
        }));
      });
      
      ws.on('message', (data: Buffer) => {
        try {
          const message = JSON.parse(data.toString());
          
          if (message.type === 'progress') {
            const progress = message.data;
            if (mainWindow) {
              mainWindow.webContents.send('youtube-segment-download-progress', progress);
            }
          } else if (message.type === 'complete') {
            if (message.path) {
              log.info('YouTubeセグメントダウンロード完了:', message.path);
              ws.close();
              resolve(message.path);
            } else {
              ws.close();
              reject(new Error('ダウンロード完了しましたが、ファイルパスが取得できませんでした'));
            }
          } else if (message.type === 'error') {
            log.error('YouTubeセグメントダウンロードエラー:', message.error);
            ws.close();
            reject(new Error(message.error));
          }
        } catch (error: any) {
          log.error('WebSocketメッセージの解析エラー:', error);
        }
      });
      
      ws.on('error', (error: Error) => {
        log.error('WebSocketエラー:', error);
        reject(new Error(`WebSocket接続エラー: ${error.message}`));
      });
      
      ws.on('close', () => {
        log.info('WebSocket接続が閉じられました');
      });
    });
  } catch (error: any) {
    log.error('YouTube動画のセグメントダウンロードエラー:', error);
    throw new Error(`YouTube動画のセグメントダウンロードに失敗しました: ${error.message}`);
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

ipcMain.handle('select-save-path', async (_, defaultFilename: string) => {
  log.info('保存先選択ダイアログを表示:', defaultFilename);
  const result = await dialog.showSaveDialog(mainWindow!, {
    title: '動画の保存先を選択',
    defaultPath: defaultFilename,
    filters: [
      { name: '動画ファイル', extensions: ['mp4', 'webm', 'mkv'] },
      { name: 'すべてのファイル', extensions: ['*'] }
    ]
  });
  
  if (!result.canceled && result.filePath) {
    log.info('保存先が選択されました:', result.filePath);
    return result.filePath;
  }
  log.info('保存先の選択がキャンセルされました');
  return null;
});

ipcMain.handle('process-text-overlay', async (_, inputPath: string, outputPath: string, textOverlayConfig: any) => {
  try {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }
    const result = await callPythonAPI('/api/video/text-overlay', 'POST', {
      input_path: inputPath,
      output_path: outputPath,
      text: textOverlayConfig.text,
      start_time: textOverlayConfig.startTime,
      end_time: textOverlayConfig.endTime,
      font_size: textOverlayConfig.fontSize || 24,
      font_color: textOverlayConfig.fontColor || 'white',
      position: textOverlayConfig.position || 'bottom'
    });
    log.info('テキストオーバーレイが完了しました:', result.path);
    return result.path;
  } catch (error: any) {
    log.error('テキストオーバーレイエラー:', error.message);
    throw error;
  }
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

// 全画面表示の制御
ipcMain.handle('toggle-fullscreen', async () => {
  if (mainWindow) {
    const isFullscreen = mainWindow.isFullScreen();
    mainWindow.setFullScreen(!isFullscreen);
    return !isFullscreen;
  }
  return false;
});

ipcMain.handle('set-fullscreen', async (_, fullscreen: boolean) => {
  if (mainWindow) {
    mainWindow.setFullScreen(fullscreen);
    return fullscreen;
  }
  return false;
});

ipcMain.handle('is-fullscreen', async () => {
  if (mainWindow) {
    return mainWindow.isFullScreen();
  }
  return false;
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

// 文字起こしデータの保存・読み込み
ipcMain.handle('save-transcription', async (_, transcription: any[], videoPath: string) => {
  try {
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: '文字起こしデータを保存',
      defaultPath: `transcription_${Date.now()}.json`,
      filters: [
        { name: 'JSON Files', extensions: ['json'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });

    if (result.canceled || !result.filePath) {
      return { success: false, message: '保存がキャンセルされました' };
    }

    const data = {
      videoPath,
      transcription,
      createdAt: new Date().toISOString(),
      version: '1.0'
    };

    await fs.writeFile(result.filePath, JSON.stringify(data, null, 2), 'utf-8');
    log.info('文字起こしデータを保存しました:', result.filePath);
    return { success: true, filePath: result.filePath };
  } catch (error: any) {
    log.error('文字起こしデータの保存エラー:', error);
    return { success: false, message: error.message };
  }
});

ipcMain.handle('load-transcription', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: '文字起こしデータを読み込む',
      filters: [
        { name: 'JSON Files', extensions: ['json'] },
        { name: 'All Files', extensions: ['*'] }
      ],
      properties: ['openFile']
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { success: false, message: '読み込みがキャンセルされました' };
    }

    const filePath = result.filePaths[0];
    const fileContent = await fs.readFile(filePath, 'utf-8');
    const data = JSON.parse(fileContent);

    log.info('文字起こしデータを読み込みました:', filePath);
    return { 
      success: true, 
      videoPath: data.videoPath || '',
      transcription: data.transcription || [],
      filePath 
    };
  } catch (error: any) {
    log.error('文字起こしデータの読み込みエラー:', error);
    return { success: false, message: error.message };
  }
});

// プロジェクト管理
function ensureProjectFolders(projectPath: string): void {
  const folders = ['videos', 'transcriptions', 'analysis', 'exports'];
  folders.forEach(folder => {
    const folderPath = path.join(projectPath, folder);
    if (!fsSync.existsSync(folderPath)) {
      fsSync.mkdirSync(folderPath, { recursive: true });
      log.info(`プロジェクトフォルダを作成しました: ${folderPath}`);
    }
  });
}

ipcMain.handle('create-project', async (_, projectName: string) => {
  try {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'プロジェクトフォルダを選択',
      properties: ['openDirectory', 'createDirectory']
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { success: false, message: 'プロジェクトフォルダの選択がキャンセルされました' };
    }

    const projectDir = result.filePaths[0];

    // パストラバーサル対策: パス区切り文字等を除去し、選択したフォルダ配下に収まることを検証
    const sanitizedName = projectName.replace(/[\\/:*?"<>|]/g, '_').trim();
    if (!sanitizedName || sanitizedName === '.' || sanitizedName === '..') {
      return { success: false, message: '無効なプロジェクト名です' };
    }
    const projectPath = path.join(projectDir, sanitizedName);
    if (path.dirname(projectPath) !== path.resolve(projectDir)) {
      return { success: false, message: '無効なプロジェクト名です' };
    }

    // プロジェクトフォルダが既に存在する場合はエラー
    if (fsSync.existsSync(projectPath)) {
      return { success: false, message: '同じ名前のプロジェクトが既に存在します' };
    }

    // プロジェクトフォルダを作成
    fsSync.mkdirSync(projectPath, { recursive: true });
    ensureProjectFolders(projectPath);

    // プロジェクト情報を保存
    const projectInfo = {
      name: projectName,
      path: projectPath,
      createdAt: new Date().toISOString()
    };
    const infoPath = path.join(projectPath, 'project.json');
    await fs.writeFile(infoPath, JSON.stringify(projectInfo, null, 2), 'utf-8');

    log.info('プロジェクトを作成しました:', projectPath);
    return { success: true, projectPath, projectInfo };
  } catch (error: any) {
    log.error('プロジェクト作成エラー:', error);
    return { success: false, message: error.message };
  }
});

ipcMain.handle('select-project', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'プロジェクトフォルダを選択',
      properties: ['openDirectory']
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { success: false, message: 'プロジェクトフォルダの選択がキャンセルされました' };
    }

    const projectPath = result.filePaths[0];
    
    // project.jsonが存在するか確認
    const infoPath = path.join(projectPath, 'project.json');
    let projectInfo: { name: string; path: string; createdAt: string } | null = null;
    if (fsSync.existsSync(infoPath)) {
      const fileContent = await fs.readFile(infoPath, 'utf-8');
      projectInfo = JSON.parse(fileContent);
    } else {
      // project.jsonが存在しない場合は、フォルダ名をプロジェクト名として使用
      projectInfo = {
        name: path.basename(projectPath),
        path: projectPath,
        createdAt: new Date().toISOString()
      };
      // フォルダ構造を確認・作成
      ensureProjectFolders(projectPath);
    }

    log.info('プロジェクトを選択しました:', projectPath);
    return { success: true, projectPath, projectInfo };
  } catch (error: any) {
    log.error('プロジェクト選択エラー:', error);
    return { success: false, message: error.message };
  }
});

ipcMain.handle('get-project-path', async () => {
  // localStorageからプロジェクトパスを取得（IPC経由で取得できないため、レンダラーから渡す）
  return { success: false, projectPath: null };
});

ipcMain.handle('get-project-folders', async (_, projectPath: string) => {
  try {
    if (!projectPath || !fsSync.existsSync(projectPath)) {
      return { success: false, message: 'プロジェクトパスが無効です' };
    }

    ensureProjectFolders(projectPath);
    
    return {
      success: true,
      folders: {
        videos: path.join(projectPath, 'videos'),
        transcriptions: path.join(projectPath, 'transcriptions'),
        analysis: path.join(projectPath, 'analysis'),
        exports: path.join(projectPath, 'exports')
      }
    };
  } catch (error: any) {
    log.error('プロジェクトフォルダ取得エラー:', error);
    return { success: false, message: error.message };
  }
});

// レンダラープロセスからのログをメインプロセスで処理
// システムフォントを取得
ipcMain.handle('get-system-fonts', async () => {
  try {
    const fonts: string[] = [];
    const platform = process.platform;
    
    if (platform === 'darwin') {
      // macOS: システムフォントディレクトリをスキャン
      const fontDirs = [
        '/System/Library/Fonts',
        '/Library/Fonts',
        path.join(os.homedir(), 'Library/Fonts')
      ];
      
      for (const fontDir of fontDirs) {
        try {
          if (fsSync.existsSync(fontDir)) {
            const files = fsSync.readdirSync(fontDir);
            for (const file of files) {
              // .ttf, .ttc, .otf ファイルからフォント名を抽出
              if (file.match(/\.(ttf|ttc|otf)$/i)) {
                // ファイル名から拡張子を除いた部分をフォント名として使用
                const fontName = file.replace(/\.(ttf|ttc|otf)$/i, '');
                if (fontName && !fonts.includes(fontName)) {
                  fonts.push(fontName);
                }
              }
            }
          }
        } catch (error) {
          log.warn(`フォントディレクトリの読み込みエラー: ${fontDir}`, error);
        }
      }
    } else if (platform === 'win32') {
      // Windows: C:/Windows/Fonts をスキャン
      const fontDir = 'C:/Windows/Fonts';
      try {
        if (fsSync.existsSync(fontDir)) {
          const files = fsSync.readdirSync(fontDir);
          for (const file of files) {
            if (file.match(/\.(ttf|ttc|otf)$/i)) {
              const fontName = file.replace(/\.(ttf|ttc|otf)$/i, '');
              if (fontName && !fonts.includes(fontName)) {
                fonts.push(fontName);
              }
            }
          }
        }
      } catch (error) {
        log.warn('Windowsフォントディレクトリの読み込みエラー:', error);
      }
    }
    
    // ソートして返す
    fonts.sort();
    log.info(`システムフォントを取得しました: ${fonts.length}個`);
    return { success: true, fonts };
  } catch (error: any) {
    log.error('システムフォント取得エラー:', error);
    return { success: false, fonts: [], error: error.message };
  }
});

ipcMain.handle('log', (_, level: string, message: string, args: any[]) => {
  switch (level) {
    case 'info':
      log.info(message, ...args);
      break;
    case 'warn':
      log.warn(message, ...args);
      break;
    case 'error':
      log.error(message, ...args);
      break;
    case 'debug':
      log.debug(message, ...args);
      break;
    default:
      log.info(message, ...args);
  }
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

