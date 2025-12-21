/**
 * Pythonバックエンドサーバーの管理
 * FastAPIサーバーの起動・停止・通信を担当
 */
import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import log from 'electron-log';

const SERVER_PORT = 8000;
const SERVER_URL = `http://127.0.0.1:${SERVER_PORT}`;
const MAX_RETRIES = 5;
const RETRY_DELAY = 2000;

let pythonProcess: ChildProcess | null = null;
let serverReady = false;

/**
 * Pythonサーバーが起動しているか確認
 */
async function checkServerHealth(): Promise<boolean> {
  try {
    const http = require('http');
    return new Promise((resolve) => {
      const req = http.get(`${SERVER_URL}/health`, { timeout: 1000 }, (res: any) => {
        resolve(res.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    });
  } catch (error) {
    return false;
  }
}

/**
 * Pythonサーバーを起動
 */
export async function startPythonServer(): Promise<void> {
  if (pythonProcess && !pythonProcess.killed) {
    log.info('Pythonサーバーは既に起動しています');
    return;
  }

  // Pythonのパスを取得
  const pythonCommand = getPythonCommand();
  if (!pythonCommand) {
    throw new Error('Pythonが見つかりません。Python 3.8以上をインストールしてください。');
  }

  // バックエンドディレクトリのパス
  // 実行時はdist/main/python-server.jsから実行されるため、distディレクトリを基準にする
  const backendPath = path.join(__dirname, '../../backend');
  const mainPyPath = path.join(backendPath, 'main.py');

  if (!fs.existsSync(mainPyPath)) {
    // 開発環境の場合、srcディレクトリから実行される可能性がある
    const altBackendPath = path.join(__dirname, '../../../backend');
    const altMainPyPath = path.join(altBackendPath, 'main.py');
    if (fs.existsSync(altMainPyPath)) {
      const finalBackendPath = altBackendPath;
      log.info('Pythonサーバーを起動しています...');
      log.info(`Python: ${pythonCommand}`);
      log.info(`Backend: ${finalBackendPath}`);

      // Pythonサーバーを起動
      pythonProcess = spawn(pythonCommand, ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', String(SERVER_PORT)], {
        cwd: finalBackendPath,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PYTHONUNBUFFERED: '1',
          PYTHONIOENCODING: 'utf-8',
          PYTHONPATH: finalBackendPath,
          // OpenMPの重複初期化エラーを回避
          KMP_DUPLICATE_LIB_OK: 'TRUE',
          // NumPyの警告を抑制
          NUMPY_EXPERIMENTAL_DTYPE_API: '0',
        },
      });
    } else {
      throw new Error(`Pythonバックエンドが見つかりません: ${mainPyPath}`);
    }
  } else {
    log.info('Pythonサーバーを起動しています...');
    log.info(`Python: ${pythonCommand}`);
    log.info(`Backend: ${backendPath}`);

    // Pythonサーバーを起動
    pythonProcess = spawn(pythonCommand, ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', String(SERVER_PORT)], {
      cwd: backendPath,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PYTHONUNBUFFERED: '1',
        PYTHONIOENCODING: 'utf-8',
        PYTHONPATH: backendPath,
        // OpenMPの重複初期化エラーを回避
        KMP_DUPLICATE_LIB_OK: 'TRUE',
        // NumPyの警告を抑制
        NUMPY_EXPERIMENTAL_DTYPE_API: '0',
      },
    });
  }

  // 標準出力・エラー出力をログに記録
  pythonProcess.stdout?.on('data', (data) => {
    const message = data.toString('utf-8').trim();
    if (message) {
      log.info(`[Python Server] ${message}`);
    }
  });

  pythonProcess.stderr?.on('data', (data) => {
    const message = data.toString('utf-8').trim();
    if (message) {
      // 不要な警告をフィルタリング
      const ignoredWarnings = [
        'No supported JavaScript runtime',
        'SABR streaming',
        'Some web_safari client',
        'Some web client',
        'CATransaction synchronize',
      ];
      
      const shouldIgnore = ignoredWarnings.some(warning => message.includes(warning));
      
      if (shouldIgnore) {
        // 無視する警告は何もしない
        return;
      }
      
      // ログレベルを判定（INFO, WARNING, ERROR, DEBUGなど）
      if (message.includes('[INFO]') || message.includes('INFO:')) {
        // INFOレベルのログは標準出力として扱う
        log.info(`[Python Server] ${message}`);
      } else if (message.includes('[WARNING]') || message.includes('WARNING:') || message.includes('[WARN]')) {
        // WARNINGレベルのログ
        log.warn(`[Python Server] ${message}`);
      } else if (message.includes('[ERROR]') || message.includes('ERROR:') || message.includes('Traceback') || message.includes('Exception')) {
        // エラーレベルのログ
        log.error(`[Python Server Error] ${message}`);
      } else {
        // その他のメッセージはINFOとして扱う（デフォルト）
        log.info(`[Python Server] ${message}`);
      }
    }
  });

  pythonProcess.on('error', (error) => {
    log.error('Pythonサーバーの起動エラー:', error);
    pythonProcess = null;
    serverReady = false;
  });

  pythonProcess.on('exit', (code, signal) => {
    log.warn(`Pythonサーバーが終了しました (code: ${code}, signal: ${signal})`);
    pythonProcess = null;
    serverReady = false;
  });

  // サーバーが起動するまで待機
  await waitForServer();
}

/**
 * Pythonサーバーが起動するまで待機
 */
async function waitForServer(retries = MAX_RETRIES): Promise<void> {
  for (let i = 0; i < retries; i++) {
    await new Promise(resolve => setTimeout(resolve, RETRY_DELAY));
    
    const isHealthy = await checkServerHealth();
    if (isHealthy) {
      serverReady = true;
      log.info('Pythonサーバーが起動しました');
      return;
    }
    
    log.info(`Pythonサーバーの起動を待っています... (${i + 1}/${retries})`);
  }
  
  throw new Error('Pythonサーバーの起動に失敗しました。タイムアウトしました。');
}

/**
 * Pythonサーバーを停止
 */
export async function stopPythonServer(): Promise<void> {
  if (pythonProcess && !pythonProcess.killed) {
    log.info('Pythonサーバーを停止しています...');
    pythonProcess.kill('SIGTERM');
    
    // プロセスが終了するまで待機
    await new Promise<void>((resolve) => {
      if (pythonProcess) {
        pythonProcess.on('exit', () => {
          log.info('Pythonサーバーが停止しました');
          resolve();
        });
        // 強制終了のタイムアウト
        setTimeout(() => {
          if (pythonProcess && !pythonProcess.killed) {
            pythonProcess.kill('SIGKILL');
          }
          resolve();
        }, 5000);
      } else {
        resolve();
      }
    });
    
    pythonProcess = null;
    serverReady = false;
  }
}

/**
 * Pythonコマンドのパスを取得
 * 仮想環境を優先的に使用、次にPython 3.12を優先
 */
function getPythonCommand(): string | null {
  // 環境変数から取得を試みる
  if (process.env.PYTHON_PATH) {
    return process.env.PYTHON_PATH;
  }

  // プロジェクトルートを取得
  const projectRoot = path.resolve(__dirname, '../..');
  
  // 仮想環境のPythonを優先的に試す
  // WindowsとMac/Linuxでパスが異なる
  const isWindows = process.platform === 'win32';
  const venvBinDir = isWindows ? 'Scripts' : 'bin';
  const pythonExe = isWindows ? 'python.exe' : 'python';
  
  const venvPaths = [
    path.join(projectRoot, 'venv', venvBinDir, 'python3.12' + (isWindows ? '.exe' : '')),
    path.join(projectRoot, 'venv', venvBinDir, 'python3' + (isWindows ? '.exe' : '')),
    path.join(projectRoot, 'venv', venvBinDir, pythonExe),
  ];
  
  for (const venvPath of venvPaths) {
    if (fs.existsSync(venvPath)) {
      log.info(`仮想環境のPythonを検出: ${venvPath}`);
      return venvPath;
    }
  }

  // 仮想環境が見つからない場合、システムのPythonを試す
  const commands = ['python3.12', 'python3.11', 'python3.10', 'python3', 'python', 'py'];
  
  for (const cmd of commands) {
    try {
      const { execSync } = require('child_process');
      const version = execSync(`${cmd} --version`, { encoding: 'utf-8' });
      if (version.includes('Python 3.')) {
        log.info(`Pythonコマンドを検出: ${cmd} (${version.trim()})`);
        return cmd;
      }
    } catch (error) {
      // コマンドが見つからない場合は次を試す
      continue;
    }
  }
  
  return null;
}

/**
 * PythonサーバーにHTTPリクエストを送信
 */
export async function callPythonAPI(
  endpoint: string,
  method: 'GET' | 'POST' = 'GET',
  body?: any
): Promise<any> {
  if (!serverReady) {
    // サーバーが起動していない場合は起動を試みる
    await startPythonServer();
  }

  const { URL } = require('url');
  const urlObj = new URL(`${SERVER_URL}${endpoint}`);
  
  const options: any = {
    method,
    hostname: urlObj.hostname,
    port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
    path: urlObj.pathname + urlObj.search,
    headers: {
      'Content-Type': 'application/json',
    },
  };

  const bodyString = body ? JSON.stringify(body) : null;
  if (bodyString) {
    options.headers['Content-Length'] = Buffer.byteLength(bodyString);
  }

  try {
    const http = require('http');
    const https = require('https');
    const client = urlObj.protocol === 'https:' ? https : http;

    return new Promise((resolve, reject) => {
      const req = client.request(options, (res: any) => {
        let data = '';
        
        res.on('data', (chunk: Buffer) => {
          data += chunk.toString();
        });
        
        res.on('end', () => {
          try {
            if (!data) {
              // 空のレスポンスの場合
              if (res.statusCode >= 200 && res.statusCode < 300) {
                resolve({});
              } else {
                reject(new Error(`APIエラー: HTTP ${res.statusCode}`));
              }
              return;
            }
            
            const jsonData = JSON.parse(data);
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(jsonData);
            } else {
              reject(new Error(`APIエラー: ${jsonData.detail || data}`));
            }
          } catch (error) {
            reject(new Error(`レスポンスの解析に失敗しました: ${data}`));
          }
        });
      });

      req.on('error', (error: Error) => {
        reject(new Error(`リクエストエラー: ${error.message}`));
      });

      req.setTimeout(1800000, () => { // 30分のタイムアウト（Whisperモデルの読み込みに時間がかかるため）
        req.destroy();
        reject(new Error('リクエストがタイムアウトしました（30分）'));
      });

      if (bodyString) {
        req.write(bodyString);
      }
      
      req.end();
    });
  } catch (error: any) {
    log.error(`Python API呼び出しエラー (${endpoint}):`, error);
    throw error;
  }
}

/**
 * サーバーの状態を取得
 */
export function isServerReady(): boolean {
  return serverReady;
}

// アプリ終了時にサーバーを停止
process.on('exit', () => {
  if (pythonProcess && !pythonProcess.killed) {
    pythonProcess.kill('SIGTERM');
  }
});

process.on('SIGINT', () => {
  stopPythonServer().then(() => {
    process.exit(0);
  });
});

process.on('SIGTERM', () => {
  stopPythonServer().then(() => {
    process.exit(0);
  });
});

