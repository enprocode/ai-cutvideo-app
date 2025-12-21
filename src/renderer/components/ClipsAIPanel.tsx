import React, { useState, useMemo, useCallback } from 'react';
import { logger } from '@/renderer/utils/logger';
import { sanitizeFilename } from '@/renderer/utils/filename';

interface Clip {
  id: number;
  start_time: number;
  end_time: number;
  duration: number;
  text: string;
}

interface ClipsAIPanelProps {
  videoPath: string;
  projectFolders?: { videos: string; transcriptions: string; analysis: string; exports: string } | null;
  onClipsDetected?: (clips: Clip[]) => void;
  onTranscriptionDetected?: (transcription: Array<{ text: string; start: number; end: number }>) => void;
}

export default function ClipsAIPanel({ videoPath, projectFolders, onClipsDetected, onTranscriptionDetected }: ClipsAIPanelProps) {
  const [isDetecting, setIsDetecting] = useState(false);
  const [clips, setClips] = useState<Clip[]>([]);
  const [selectedClips, setSelectedClips] = useState<Set<number>>(new Set());
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState({ completed: 0, total: 0, current: '' });
  const [detectionProgress, setDetectionProgress] = useState({ percent: 0, message: '' });
  const [minDuration, setMinDuration] = useState(5.0);
  const [maxDuration, setMaxDuration] = useState(60.0);

  const handleFindClips = async () => {
    if (!videoPath) {
      alert('動画ファイルを読み込んでください');
      return;
    }

    // YouTube URLの場合は実際のファイルパスが必要
    let actualVideoPath = videoPath;
    if (videoPath.startsWith('youtube://')) {
      alert('YouTube動画の場合は、先に動画をダウンロードしてください');
      return;
    }

    setIsDetecting(true);
    setClips([]);
    setSelectedClips(new Set());
    setDetectionProgress({ percent: 0, message: '準備中...' });

    // 進捗通知リスナーを設定
    const electronAPI = (window as any).electronAPI;
    const progressHandler = (progress: any) => {
      setDetectionProgress({
        percent: progress.percent || 0,
        message: progress.message || '処理中...'
      });
      logger.info('[ClipsAIPanel] 進捗:', progress);
    };
    
    electronAPI.onClipsAIProgress(progressHandler);

    try {
      logger.info('[ClipsAIPanel] クリップ検出を開始:', { videoPath: actualVideoPath, minDuration, maxDuration });
      
      const result = await electronAPI.findClipsWithClipsAI(
        actualVideoPath,
        minDuration,
        maxDuration
      );

      const detectedClips = result.clips || [];
      const transcription = result.transcription || [];

      logger.info('[ClipsAIPanel] クリップ検出完了:', { 
        clipsCount: detectedClips.length,
        transcriptionCount: transcription.length
      });
      setClips(detectedClips);
      
      // すべてのクリップを選択状態にする
      setSelectedClips(new Set(detectedClips.map((clip: Clip) => clip.id)));
      
      if (onClipsDetected) {
        onClipsDetected(detectedClips);
      }

      // 文字起こし結果を親コンポーネントに渡す
      if (onTranscriptionDetected && transcription.length > 0) {
        logger.info('[ClipsAIPanel] 文字起こし結果を親コンポーネントに渡します:', transcription.length);
        onTranscriptionDetected(transcription);
      }
    } catch (error: any) {
      logger.error('[ClipsAIPanel] クリップ検出エラー:', error);
      alert(`クリップ検出に失敗しました: ${error.message}`);
    } finally {
      setIsDetecting(false);
      setDetectionProgress({ percent: 0, message: '' });
      // 進捗リスナーをクリーンアップ（必要に応じて）
    }
  };

  const handleToggleClip = useCallback((clipId: number) => {
    setSelectedClips(prev => {
      const newSelected = new Set(prev);
      if (newSelected.has(clipId)) {
        newSelected.delete(clipId);
      } else {
        newSelected.add(clipId);
      }
      return newSelected;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedClips(prev => {
      if (prev.size === clips.length) {
        return new Set();
      } else {
        return new Set(clips.map(clip => clip.id));
      }
    });
  }, [clips]);

  const handleBatchExport = async () => {
    if (selectedClips.size === 0) {
      alert('エクスポートするクリップを選択してください');
      return;
    }

    if (!videoPath) {
      alert('動画ファイルを読み込んでください');
      return;
    }

    // YouTube URLの場合は実際のファイルパスが必要
    let actualVideoPath = videoPath;
    if (videoPath.startsWith('youtube://')) {
      alert('YouTube動画の場合は、先に動画をダウンロードしてください');
      return;
    }

    setIsExporting(true);
    setExportProgress({ completed: 0, total: selectedClips.size, current: '準備中...' });

    // 進捗通知リスナーを設定
    const electronAPI = (window as any).electronAPI;
    const progressHandler = (progress: any) => {
      setExportProgress({
        completed: progress.completed || 0,
        total: progress.total || selectedClips.size,
        current: progress.current || progress.message || '処理中...'
      });
      logger.info('[ClipsAIPanel] バッチエクスポート進捗:', progress);
    };
    
    electronAPI.onClipsAIBatchProgress(progressHandler);

    try {
      // 選択されたクリップを取得（メモ化されたリストを使用）
      const clipsToExport = clips.filter(clip => selectedClips.has(clip.id));
      
      // 出力ディレクトリを決定
      const outputDir = projectFolders 
        ? projectFolders.exports 
        : await electronAPI.getTempPath('clipsai_exports');
      
      logger.info('[ClipsAIPanel] バッチエクスポートを開始:', { 
        clipsCount: clipsToExport.length, 
        outputDir 
      });

      // Clips AIのバッチ作成APIを呼び出し（WebSocket経由で進捗通知付き）
      const outputPaths = await electronAPI.batchCreateClipsWithClipsAI(
        actualVideoPath,
        clipsToExport,
        outputDir,
        undefined, // aspect_ratio (オプション)
        "clip_{id:03d}_{start:.1f}s-{end:.1f}s.mp4"
      );

      logger.info('[ClipsAIPanel] バッチエクスポート完了:', { count: outputPaths.length });
      alert(`エクスポート完了: ${outputPaths.length}個のクリップを作成しました\n\n保存先: ${outputDir}`);
      
      setExportProgress({ completed: outputPaths.length, total: outputPaths.length, current: '完了' });
    } catch (error: any) {
      logger.error('[ClipsAIPanel] バッチエクスポートエラー:', error);
      alert(`エクスポートに失敗しました: ${error.message}`);
    } finally {
      setIsExporting(false);
    }
  };

  const formatTime = useCallback((seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }, []);

  // 選択されたクリップのリストをメモ化
  const selectedClipsList = useMemo(() => {
    return clips.filter(clip => selectedClips.has(clip.id));
  }, [clips, selectedClips]);

  return (
    <div className="clipsai-panel" style={{ padding: '1rem', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginBottom: '1rem' }}>
      <h3 style={{ marginTop: 0, marginBottom: '1rem' }}>Clips AI 自動クリップ検出</h3>
      
      <div style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '0.5rem', alignItems: 'center' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <span style={{ fontSize: '0.875rem' }}>最小長（秒）:</span>
            <input
              type="number"
              value={minDuration}
              onChange={(e) => setMinDuration(parseFloat(e.target.value) || 5.0)}
              min="1"
              max="300"
              step="1"
              style={{ padding: '0.5rem', width: '80px' }}
              disabled={isDetecting}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <span style={{ fontSize: '0.875rem' }}>最大長（秒）:</span>
            <input
              type="number"
              value={maxDuration}
              onChange={(e) => setMaxDuration(parseFloat(e.target.value) || 60.0)}
              min="1"
              max="600"
              step="1"
              style={{ padding: '0.5rem', width: '80px' }}
              disabled={isDetecting}
            />
          </label>
        </div>
        <button
          onClick={handleFindClips}
          disabled={isDetecting || !videoPath || videoPath.startsWith('youtube://')}
          style={{
            padding: '0.75rem 1.5rem',
            backgroundColor: isDetecting ? 'var(--bg-secondary)' : 'var(--accent)',
            color: 'white',
            border: 'none',
            borderRadius: 'var(--radius-md)',
            cursor: isDetecting ? 'not-allowed' : 'pointer',
            fontSize: '1rem',
            fontWeight: 'bold'
          }}
        >
          {isDetecting ? 'クリップ検出中...' : 'クリップを検出'}
        </button>
      </div>

      {isDetecting && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', marginBottom: '1rem' }}>
          <div style={{ marginBottom: '0.5rem' }}>
            <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              {detectionProgress.message || '処理中...'}
            </p>
            <div style={{ 
              width: '100%', 
              height: '8px', 
              backgroundColor: 'var(--bg-primary)', 
              borderRadius: '4px',
              overflow: 'hidden'
            }}>
              <div style={{
                width: `${detectionProgress.percent}%`,
                height: '100%',
                backgroundColor: 'var(--accent)',
                borderRadius: '4px'
              }} />
            </div>
            <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)', textAlign: 'right' }}>
              {Math.round(detectionProgress.percent)}%
            </p>
          </div>
        </div>
      )}

      {clips.length > 0 && (
        <div style={{ marginTop: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h4 style={{ margin: 0 }}>検出されたクリップ ({clips.length}個)</h4>
            <button
              onClick={handleSelectAll}
              style={{
                padding: '0.5rem 1rem',
                backgroundColor: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                cursor: 'pointer',
                fontSize: '0.875rem'
              }}
            >
              {selectedClips.size === clips.length ? 'すべて解除' : 'すべて選択'}
            </button>
          </div>

          <div style={{ maxHeight: '400px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '0.5rem' }}>
            {clips.map((clip) => (
              <div
                key={clip.id}
                style={{
                  padding: '0.75rem',
                  marginBottom: '0.5rem',
                  backgroundColor: selectedClips.has(clip.id) ? 'var(--accent-light)' : 'var(--bg-primary)',
                  border: `2px solid ${selectedClips.has(clip.id) ? 'var(--accent)' : 'transparent'}`,
                  borderRadius: 'var(--radius-md)',
                  cursor: 'pointer',
                  display: 'flex',
                  gap: '1rem',
                  alignItems: 'flex-start'
                }}
                onClick={() => handleToggleClip(clip.id)}
              >
                <input
                  type="checkbox"
                  checked={selectedClips.has(clip.id)}
                  onChange={() => handleToggleClip(clip.id)}
                  onClick={(e) => e.stopPropagation()}
                  style={{ marginTop: '0.25rem' }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', gap: '1rem', marginBottom: '0.5rem', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.875rem' }}>#{clip.id}</strong>
                    <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                      {formatTime(clip.start_time)} - {formatTime(clip.end_time)} ({clip.duration.toFixed(1)}秒)
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                    {clip.text || '(テキストなし)'}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div style={{ marginTop: '1rem', display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <span style={{ fontSize: '0.875rem' }}>
              選択中: {selectedClips.size} / {clips.length}
            </span>
            <button
              onClick={handleBatchExport}
              disabled={isExporting || selectedClips.size === 0}
              style={{
                padding: '0.75rem 1.5rem',
                backgroundColor: isExporting || selectedClips.size === 0 ? 'var(--bg-secondary)' : 'var(--accent)',
                color: 'white',
                border: 'none',
                borderRadius: 'var(--radius-md)',
                cursor: isExporting || selectedClips.size === 0 ? 'not-allowed' : 'pointer',
                fontSize: '1rem',
                fontWeight: 'bold'
              }}
            >
              {isExporting ? `エクスポート中... (${exportProgress.completed}/${exportProgress.total})` : '選択したクリップをエクスポート'}
            </button>
          </div>

          {isExporting && (
            <div style={{ marginTop: '0.5rem', padding: '0.75rem', backgroundColor: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ marginBottom: '0.5rem' }}>
                <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                  {exportProgress.current || 'エクスポート中...'}
                </p>
                <div style={{ 
                  width: '100%', 
                  height: '8px', 
                  backgroundColor: 'var(--bg-primary)', 
                  borderRadius: '4px',
                  overflow: 'hidden'
                }}>
                  <div style={{
                    width: `${exportProgress.total > 0 ? (exportProgress.completed / exportProgress.total) * 100 : 0}%`,
                    height: '100%',
                    backgroundColor: 'var(--accent)',
                    borderRadius: '4px'
                  }} />
                </div>
                <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)', textAlign: 'right' }}>
                  {exportProgress.completed} / {exportProgress.total} ({exportProgress.total > 0 ? Math.round((exportProgress.completed / exportProgress.total) * 100) : 0}%)
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

