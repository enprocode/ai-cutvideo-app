import React, { useState, useEffect, useRef } from 'react';
import { logger } from '@/renderer/utils/logger';

interface LogEntry {
  level: 'info' | 'warn' | 'error' | 'debug';
  message: string;
  timestamp: string;
}

export default function LogViewer() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [filterLevel, setFilterLevel] = useState<string>('all');
  const [logFilePath, setLogFilePath] = useState<string>('');
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // ログファイルのパスを取得
    if ((window as any).electronAPI?.getLogFilePath) {
      (window as any).electronAPI.getLogFilePath().then((path: string) => {
        setLogFilePath(path);
      });
    }

    // 既存のログを取得
    if ((window as any).electronAPI?.getLogs) {
      (window as any).electronAPI.getLogs().then((logEntries: LogEntry[]) => {
        setLogs(logEntries);
      });
    }

    // リアルタイムでログを受信
    if ((window as any).electronAPI?.onLog) {
      (window as any).electronAPI.onLog((logEntry: LogEntry) => {
        setLogs((prev) => [...prev, logEntry]);
      });
    }
  }, []);

  useEffect(() => {
    // 新しいログが追加されたら自動スクロール
    if (logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs]);

  const filteredLogs = filterLevel === 'all' 
    ? logs 
    : logs.filter(log => log.level === filterLevel);

  const clearLogs = () => {
    setLogs([]);
    if ((window as any).electronAPI?.clearLogs) {
      (window as any).electronAPI.clearLogs();
    }
  };

  const openLogFile = () => {
    if (logFilePath && (window as any).electronAPI?.openLogFile) {
      (window as any).electronAPI.openLogFile();
    }
  };

  const getLevelColor = (level: string) => {
    switch (level) {
      case 'error': return '#e74c3c';
      case 'warn': return '#f39c12';
      case 'info': return '#3498db';
      case 'debug': return '#95a5a6';
      default: return '#333';
    }
  };

  if (!isOpen) {
    return (
      <button 
        onClick={() => setIsOpen(true)} 
        className="btn-log-viewer"
        title="ログを表示"
      >
        📋 ログ
      </button>
    );
  }

  return (
    <div className="log-viewer-modal">
      <div className="log-viewer-content">
        <div className="log-viewer-header">
          <h2>ログビューアー</h2>
          <div className="log-viewer-actions">
            <select
              value={filterLevel}
              onChange={(e) => setFilterLevel(e.target.value)}
              className="log-filter"
            >
              <option value="all">すべて</option>
              <option value="info">Info</option>
              <option value="warn">Warn</option>
              <option value="error">Error</option>
              <option value="debug">Debug</option>
            </select>
            <button onClick={clearLogs} className="btn-small">
              クリア
            </button>
            {logFilePath && (
              <button onClick={openLogFile} className="btn-small">
                ログファイルを開く
              </button>
            )}
            <button onClick={() => setIsOpen(false)} className="btn-close">
              ×
            </button>
          </div>
        </div>
        
        <div className="log-viewer-body">
          <div className="log-list">
            {filteredLogs.length === 0 ? (
              <div className="log-empty">ログがありません</div>
            ) : (
              filteredLogs.map((log, index) => (
                <div key={index} className={`log-entry log-${log.level}`}>
                  <span className="log-timestamp">{log.timestamp}</span>
                  <span 
                    className="log-level"
                    style={{ color: getLevelColor(log.level) }}
                  >
                    [{log.level.toUpperCase()}]
                  </span>
                  <span className="log-message">{log.message}</span>
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </div>
        </div>
        
        {logFilePath && (
          <div className="log-viewer-footer">
            <small>ログファイル: {logFilePath}</small>
          </div>
        )}
      </div>
    </div>
  );
}

