import React, { useState, useEffect } from 'react';
import { VideoCut, ExportSettings as ExportSettingsType } from '@/shared/types';
import { logger } from '@/renderer/utils/logger';
import { sanitizeFilename } from '@/renderer/utils/filename';

interface BatchExportPanelProps {
  cuts: VideoCut[];
  inputPath: string;
  onExportComplete?: () => void;
  projectFolders?: { videos: string; transcriptions: string; analysis: string; exports: string } | null;
  exportSettings?: ExportSettingsType;
}

export default function BatchExportPanel({ cuts, inputPath, onExportComplete, projectFolders, exportSettings }: BatchExportPanelProps) {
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
    
    // YouTube URLかチェック
    const isYouTubeUrl = inputPath.startsWith('http://') || inputPath.startsWith('https://');
    
    if (isYouTubeUrl) {
      // YouTube動画の場合、各切り抜き部分を個別にダウンロードしてからエクスポート
      logger.info('[BatchExportPanel] YouTube動画の一括エクスポートを開始');
      
      for (let i = 0; i < cuts.length; i++) {
        const cut = cuts[i];
        
        try {
          // エクスポート先を決定
          let outputPath: string;
          if (projectFolders) {
            const videoInfo = JSON.parse(localStorage.getItem(`youtube_info_${inputPath}`) || '{}');
            const videoName = sanitizeFilename(videoInfo.info?.title || 'video');
            const timestamp = `${Math.floor(cut.start)}_${Math.floor(cut.end)}`;
            outputPath = `${projectFolders.exports}/${videoName}_${timestamp}.mp4`;
          } else {
            outputPath = `/tmp/cut_${cut.id}_${Date.now()}.mp4`;
          }
          
          // 進捗更新
          setProgress({
            completed: i,
            total: cuts.length,
            current: `セグメント ${i + 1}/${cuts.length} をダウンロード中...`
          });
          
          // 切り抜き部分だけをダウンロード
          logger.info(`[BatchExportPanel] セグメント ${i + 1}/${cuts.length} をダウンロード中: ${cut.start}秒 ～ ${cut.end}秒`);
          const downloadedPath = await electronAPI.downloadYouTubeSegment(
            inputPath, // YouTube URL
            cut.start,
            cut.end,
            outputPath
          );
          
          // 進捗更新（エンコード中）
          setProgress({
            completed: i,
            total: cuts.length,
            current: `セグメント ${i + 1}/${cuts.length} をエンコード中...`
          });
          
          // ダウンロードした動画を処理（エクスポート設定を適用）
          if (exportSettings) {
            await electronAPI.processVideo(
              downloadedPath,
              outputPath,
              0, // 既に切り抜き済みなので0から
              cut.end - cut.start,
              exportSettings
            );
          }
          
          // 進捗更新（完了）
          setProgress({
            completed: i + 1,
            total: cuts.length,
            current: `セグメント ${i + 1}/${cuts.length} 完了`
          });
          
          logger.info(`[BatchExportPanel] セグメント ${i + 1} 完了: ${outputPath}`);
          
        } catch (error: any) {
          logger.error(`[BatchExportPanel] セグメント ${i + 1} のエクスポートに失敗:`, error);
          alert(`セグメント ${i + 1} のエクスポートに失敗しました: ${error.message}`);
        }
      }
      
      setIsExporting(false);
      alert(`一括エクスポート完了: ${cuts.length}個の切り抜きをエクスポートしました`);
      if (onExportComplete) {
        onExportComplete();
      }
      
    } else {
      // 通常のローカルファイルの処理（変更なし）
      const tasks = cuts.map((cut, index) => ({
        id: cut.id,
        inputPath,
        outputPath: projectFolders 
          ? `${projectFolders.exports}/cut_${cut.id}_${Date.now()}.mp4`
          : `/tmp/cut_${cut.id}_${Date.now()}.mp4`,
        startTime: cut.start,
        endTime: cut.end,
      }));

      await electronAPI.batchExportAdd(tasks);
      await electronAPI.batchExportStart();
    }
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

