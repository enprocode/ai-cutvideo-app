import React, { useState, useEffect } from 'react';
import { VideoCut } from '@/shared/types';
import { logger } from '@/renderer/utils/logger';

interface BatchExportPanelProps {
  cuts: VideoCut[];
  inputPath: string;
  onExportComplete?: () => void;
}

export default function BatchExportPanel({ cuts, inputPath, onExportComplete }: BatchExportPanelProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: 0, current: '' });

  useEffect(() => {
    const electronAPI = (window as any).electronAPI;
    
    electronAPI.onBatchExportProgress((progressData: any) => {
      setProgress(progressData);
    });

    electronAPI.onBatchExportComplete((result: any) => {
      setIsExporting(false);
      if (onExportComplete) {
        onExportComplete();
      }
      alert(`エクスポート完了: ${result.completed}個成功, ${result.failed}個失敗`);
    });

    electronAPI.onBatchExportError((error: any) => {
      logger.error('Batch export error:', error);
    });
  }, [onExportComplete]);

  const handleStartExport = async () => {
    if (cuts.length === 0) {
      alert('切り抜きがありません');
      return;
    }

    setIsExporting(true);
    
    const electronAPI = (window as any).electronAPI;
    const tasks = cuts.map((cut, index) => ({
      id: cut.id,
      inputPath,
      outputPath: `/tmp/cut_${cut.id}_${Date.now()}.mp4`,
      startTime: cut.start,
      endTime: cut.end,
    }));

    await electronAPI.batchExportAdd(tasks);
    await electronAPI.batchExportStart();
  };

  return (
    <div className="batch-export-panel">
      <h3>一括エクスポート</h3>
      <p>切り抜き数: {cuts.length}</p>
      
      {isExporting && (
        <div className="export-progress">
          <div>進捗: {progress.completed} / {progress.total}</div>
          {progress.current && <div>処理中: {progress.current}</div>}
        </div>
      )}
      
      <button
        onClick={handleStartExport}
        disabled={isExporting || cuts.length === 0}
        className="btn-primary"
      >
        {isExporting ? 'エクスポート中...' : '一括エクスポート開始'}
      </button>
    </div>
  );
}

