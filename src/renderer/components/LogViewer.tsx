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
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [logFilePath, setLogFilePath] = useState<string>('');
  const logEndRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);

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

  // ESCキーでモーダルを閉じる
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isOpen]);

  // モーダルの背景クリックで閉じる
  const handleModalClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === modalRef.current) {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    // 新しいログが追加されたら自動スクロール
    if (logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs]);

  const filteredLogs = logs.filter(log => {
    // レベルフィルター
    if (filterLevel !== 'all' && log.level !== filterLevel) {
      return false;
    }
    // 検索クエリフィルター
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      return (
        log.message.toLowerCase().includes(query) ||
        log.level.toLowerCase().includes(query) ||
        log.timestamp.toLowerCase().includes(query)
      );
    }
    return true;
  });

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

  const exportLogs = () => {
    const logText = filteredLogs.map(log => 
      `[${log.timestamp}] [${log.level.toUpperCase()}] ${log.message}`
    ).join('\n');
    
    const blob = new Blob([logText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `logs_${new Date().toISOString().replace(/[:.]/g, '-')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div 
      className="log-viewer-modal" 
      ref={modalRef}
      onClick={handleModalClick}
    >
      <div className="log-viewer-content" onClick={(e) => e.stopPropagation()}>
        <div className="log-viewer-header">
          <h2>ログビューアー</h2>
          <div className="log-viewer-actions">
            <input
              type="text"
              placeholder="検索..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="log-search"
            />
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
            <button onClick={exportLogs} className="btn-small">
              エクスポート
            </button>
            {logFilePath && (
              <button onClick={openLogFile} className="btn-small">
                ログファイルを開く
              </button>
            )}
            <button onClick={() => setIsOpen(false)} className="btn-close" title="閉じる (ESC)">
              ×
            </button>
          </div>
        </div>
        
        <div className="log-viewer-body">
          <div className="log-list">
            {filteredLogs.length === 0 ? (
              <div className="log-empty">
                {searchQuery || filterLevel !== 'all' 
                  ? '条件に一致するログがありません' 
                  : 'ログがありません'}
              </div>
            ) : (
              <>
                <div className="log-count">
                  {filteredLogs.length} 件のログを表示中
                  {logs.length !== filteredLogs.length && ` (全 ${logs.length} 件)`}
                </div>
                {filteredLogs.map((log, index) => (
                  <div key={index} className={`log-entry log-${log.level}`}>
                    <span className="log-timestamp">
                      {new Date(log.timestamp).toLocaleString('ja-JP')}
                    </span>
                    <span 
                      className="log-level"
                      style={{ color: getLevelColor(log.level) }}
                    >
                      [{log.level.toUpperCase()}]
                    </span>
                    <span className="log-message">{log.message}</span>
                  </div>
                ))}
              </>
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

