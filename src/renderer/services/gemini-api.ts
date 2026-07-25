/**
 * Gemini APIサービス（Pythonバックエンド経由）
 * https://ai.google.dev/gemini-api/docs?hl=ja
 */
import { TranscriptionSegment } from '@/shared/types';
import { logger } from '@/renderer/utils/logger';

function getApiKey(): string {
  if (typeof window !== 'undefined') {
    const savedKey = localStorage.getItem('gemini_api_key');
    if (savedKey) {
      return savedKey;
    }
  }
  return (import.meta.env?.VITE_GEMINI_API_KEY as string) || '';
}

export async function analyzeVideoWithGemini(
  transcription: TranscriptionSegment[],
  videoDescription?: string
): Promise<{
  highlights: Array<{ start: number; end: number; reason: string }>;
  summary: string;
}> {
  const API_KEY = getApiKey();
  if (!API_KEY) {
    throw new Error('Gemini APIキーが設定されていません。設定画面からAPIキーを登録してください。');
  }

  // レート制限チェック（Pythonバックエンドの統計を取得）
  try {
    const stats = await (window as any).electronAPI.getGeminiRateLimitStats();
    if (stats.requests_this_minute >= stats.max_per_minute) {
      throw new Error('1分あたりのリクエスト制限に達しています。しばらく待ってから再試行してください。');
    }
    if (stats.requests_today >= stats.max_per_day) {
      throw new Error('1日あたりのリクエスト制限に達しています。24時間後に再試行してください。');
    }
  } catch (error: any) {
    // 統計取得エラーは無視（バックエンドが起動していない場合など）
    logger.warn('レート制限統計の取得に失敗しました:', error);
  }

  try {
    // Pythonバックエンド経由でGemini APIを呼び出す
    const result = await (window as any).electronAPI.analyzeWithGemini(
      transcription,
      API_KEY,
      videoDescription
    );
    
    return result;
  } catch (error: any) {
    logger.error('Gemini API error:', error);
    throw error;
  }
}

export async function splitSubtitleText(
  text: string,
  maxLength: number = 50
): Promise<string[]> {
  const API_KEY = getApiKey();
  if (!API_KEY) {
    throw new Error('Gemini APIキーが設定されていません。設定画面からAPIキーを登録してください。');
  }

  try {
    // Pythonバックエンド経由でGemini APIを呼び出す
    const result = await (window as any).electronAPI.splitSubtitle(
      text,
      API_KEY,
      maxLength
    );
    
    return result;
  } catch (error: any) {
    logger.error('字幕分割エラー:', error);
    throw error;
  }
}

export async function getGeminiRateLimitStats() {
  try {
    // Pythonバックエンドから統計を取得
    const stats = await (window as any).electronAPI.getGeminiRateLimitStats();
    // フロントエンドの形式に変換
    return {
      requestsThisMinute: stats.requests_this_minute || 0,
      requestsToday: stats.requests_today || 0,
      tokensThisMinute: stats.tokens_this_minute || 0,
      maxRPM: stats.max_rpm || 15,
      maxTPM: stats.max_tpm || 32000,
      maxRPD: stats.max_rpd || 1500,
      remainingToday: stats.remaining_today || 1500,
      remainingTPM: stats.remaining_tpm || 32000
    };
  } catch (error: any) {
    logger.warn('レート制限統計の取得に失敗しました:', error);
    // デフォルト値を返す
    return {
      requestsThisMinute: 0,
      requestsToday: 0,
      tokensThisMinute: 0,
      maxRPM: 15,
      maxTPM: 32000,
      maxRPD: 1500,
      remainingToday: 1500,
      remainingTPM: 32000
    };
  }
}

