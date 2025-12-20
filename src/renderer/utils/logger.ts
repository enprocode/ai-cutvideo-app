// レンダラープロセス用のlogger
// electron-logはメインプロセス専用なので、IPC経由でログを送信
export const logger = {
  info: (message: string, ...args: any[]) => {
    const logMessage = `[Renderer] ${message}`;
    // メインプロセスのelectron-logに送信
    if ((window as any).electronAPI?.log) {
      (window as any).electronAPI.log('info', logMessage, args);
    }
  },
  error: (message: string, ...args: any[]) => {
    const logMessage = `[Renderer] ${message}`;
    if ((window as any).electronAPI?.log) {
      (window as any).electronAPI.log('error', logMessage, args);
    }
  },
  warn: (message: string, ...args: any[]) => {
    const logMessage = `[Renderer] ${message}`;
    if ((window as any).electronAPI?.log) {
      (window as any).electronAPI.log('warn', logMessage, args);
    }
  },
  debug: (message: string, ...args: any[]) => {
    const logMessage = `[Renderer] ${message}`;
    if ((window as any).electronAPI?.log) {
      (window as any).electronAPI.log('debug', logMessage, args);
    }
  },
};

