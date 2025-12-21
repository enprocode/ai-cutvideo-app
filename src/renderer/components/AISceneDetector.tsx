import React, { useState } from 'react';
import { analyzeVideoWithGemini, getGeminiRateLimitStats } from '@/renderer/services/gemini-api';
import { TranscriptionSegment, VideoCut } from '@/shared/types';
import { logger } from '@/renderer/utils/logger';

interface AISceneDetectorProps {
  transcription: TranscriptionSegment[];
  onCutAdd: (cuts: VideoCut[]) => void;
}

export default function AISceneDetector({ transcription, onCutAdd }: AISceneDetectorProps) {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [highlights, setHighlights] = useState<any[]>([]);
  const [error, setError] = useState<string>('');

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
    } catch (err: any) {
      setError(err.message || '分析に失敗しました');
      logger.error('Analysis error:', err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="ai-scene-detector">
      <h2>AIシーン検出</h2>
      <button onClick={handleAnalyze} disabled={isAnalyzing || transcription.length === 0}>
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

