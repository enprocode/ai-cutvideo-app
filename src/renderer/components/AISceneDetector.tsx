import React, { useState, useEffect } from 'react';
import { analyzeVideoWithGemini, getGeminiRateLimitStats } from '@/renderer/services/gemini-api';
import { TranscriptionSegment, VideoCut } from '@/shared/types';
import { logger } from '@/renderer/utils/logger';

interface AISceneDetectorProps {
  transcription: TranscriptionSegment[];
  onCutAdd: (cuts: VideoCut[]) => void;
  videoPath?: string;
  onHighlightsLoad?: (highlights: any[]) => void;
}

export default function AISceneDetector({ transcription, onCutAdd, videoPath, onHighlightsLoad }: AISceneDetectorProps) {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [highlights, setHighlights] = useState<any[]>([]);
  const [error, setError] = useState<string>('');

  // 動画パスが変更されたときに、保存されたAI分析データを読み込む
  useEffect(() => {
    if (videoPath) {
      const savedHighlights = localStorage.getItem(`ai_analysis_${videoPath}`);
      if (savedHighlights) {
        try {
          const parsed = JSON.parse(savedHighlights);
          setHighlights(parsed);
          // 切り抜き候補も復元
          const cuts: VideoCut[] = parsed.map((h: any, index: number) => ({
            id: `ai_cut_${Date.now()}_${index}`,
            start: h.start,
            end: h.end,
            label: h.reason
          }));
          onCutAdd(cuts);
          logger.info('[AISceneDetector] 保存されたAI分析データを読み込みました');
        } catch (error) {
          logger.error('[AISceneDetector] 保存されたAI分析データの読み込みに失敗しました:', error);
        }
      }
    }
  }, [videoPath, onCutAdd]);

  const handleAnalyze = async () => {
    setIsAnalyzing(true);
    setError('');

    try {
      // レート制限を事前チェック
      const stats = await getGeminiRateLimitStats();
      if (stats.requestsThisMinute >= stats.maxRPM) {
        throw new Error('1分あたりのリクエスト制限に達しています。しばらく待ってから再試行してください。');
      }
      if (stats.requestsToday >= stats.maxRPD) {
        throw new Error('1日あたりのリクエスト制限に達しています。24時間後に再試行してください。');
      }
      if (stats.tokensThisMinute >= stats.maxTPM) {
        throw new Error('1分あたりのトークン制限に達しています。しばらく待ってから再試行してください。');
      }

      const result = await analyzeVideoWithGemini(transcription);
      setHighlights(result.highlights);
      
      // 切り抜き候補を追加
      const cuts: VideoCut[] = result.highlights.map((h, index) => ({
        id: `ai_cut_${Date.now()}_${index}`,
        start: h.start,
        end: h.end,
        label: h.reason
      }));
      onCutAdd(cuts);

      // AI分析データをlocalStorageに自動保存
      if (videoPath) {
        try {
          localStorage.setItem(`ai_analysis_${videoPath}`, JSON.stringify(result.highlights));
          logger.info('[AISceneDetector] AI分析データを自動保存しました');
        } catch (error) {
          logger.warn('[AISceneDetector] AI分析データの自動保存に失敗しました:', error);
        }
      }
    } catch (err: any) {
      setError(err.message || '分析に失敗しました');
      logger.error('Analysis error:', err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSave = async () => {
    if (!videoPath || highlights.length === 0) {
      alert('保存するAI分析データがありません');
      return;
    }

    try {
      const result = await (window as any).electronAPI.saveTranscription(
        highlights.map(h => ({
          start: h.start,
          end: h.end,
          text: h.reason
        })),
        videoPath
      );
      if (result.success) {
        alert(`AI分析データを保存しました:\n${result.filePath}`);
        logger.info('[AISceneDetector] AI分析データを保存しました:', result.filePath);
      } else {
        alert(`保存に失敗しました: ${result.message}`);
        logger.error('[AISceneDetector] 保存エラー:', result.message);
      }
    } catch (error: any) {
      alert(`保存に失敗しました: ${error.message}`);
      logger.error('[AISceneDetector] 保存エラー:', error);
    }
  };

  const handleLoad = async () => {
    try {
      const result = await (window as any).electronAPI.loadTranscription();
      if (result.success && result.transcription) {
        // 読み込んだデータをhighlights形式に変換
        const loadedHighlights = result.transcription.map((item: any) => ({
          start: item.start,
          end: item.end,
          reason: item.text || item.reason || ''
        }));
        
        setHighlights(loadedHighlights);
        
        // 切り抜き候補も復元
        const cuts: VideoCut[] = loadedHighlights.map((h: any, index: number) => ({
          id: `ai_cut_${Date.now()}_${index}`,
          start: h.start,
          end: h.end,
          label: h.reason
        }));
        onCutAdd(cuts);

        // localStorageにも保存
        if (result.videoPath) {
          localStorage.setItem(`ai_analysis_${result.videoPath}`, JSON.stringify(loadedHighlights));
        }

        if (onHighlightsLoad) {
          onHighlightsLoad(loadedHighlights);
        }

        alert(`AI分析データを読み込みました:\n${result.filePath}`);
        logger.info('[AISceneDetector] AI分析データを読み込みました:', result.filePath);
      } else if (!result.success && result.message && !result.message.includes('キャンセル')) {
        alert(`読み込みに失敗しました: ${result.message}`);
        logger.error('[AISceneDetector] 読み込みエラー:', result.message);
      }
    } catch (error: any) {
      alert(`読み込みに失敗しました: ${error.message}`);
      logger.error('[AISceneDetector] 読み込みエラー:', error);
    }
  };

  return (
    <div className="ai-scene-detector">
      <div className="ai-scene-detector-header">
        <h2>AIシーン検出</h2>
        <div className="ai-scene-detector-actions">
          {highlights.length > 0 && videoPath && (
            <button onClick={handleSave} className="btn-small btn-primary">
              保存
            </button>
          )}
          <button onClick={handleLoad} className="btn-small btn-secondary">
            読み込み
          </button>
        </div>
      </div>
      <button onClick={handleAnalyze} disabled={isAnalyzing || transcription.length === 0} className="btn-primary">
        {isAnalyzing ? '分析中...' : 'Geminiでシーンを分析'}
      </button>
      
      {error && (
        <div className="error-message">
          {error}
        </div>
      )}

      {highlights.length > 0 && (
        <div className="highlights">
          <h3>検出されたシーン:</h3>
          <ul>
            {highlights.map((h, i) => (
              <li key={i}>
                {h.start.toFixed(1)}s - {h.end.toFixed(1)}s: {h.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

