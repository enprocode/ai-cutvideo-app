import { GoogleGenerativeAI } from '@google/generative-ai';
import { TranscriptionSegment } from '@/shared/types';
import { logger } from '@/renderer/utils/logger';

function getApiKey(): string {
  // まずlocalStorageから取得を試みる
  if (typeof window !== 'undefined') {
    const savedKey = localStorage.getItem('gemini_api_key');
    if (savedKey) {
      return savedKey;
    }
  }
  // フォールバック: Viteの環境変数（import.meta.env）
  return (import.meta.env?.VITE_GEMINI_API_KEY as string) || '';
}

// レート制限管理
class RateLimiter {
  private requestsPerMinute: number = 0;
  private requestsPerDay: number = 0;
  private lastMinuteReset: number = Date.now();
  private lastDayReset: number = Date.now();
  
  // 無料枠の制限
  private readonly MAX_PER_MINUTE = 60;
  private readonly MAX_PER_DAY = 1500;
  
  private minuteWindow: number[] = [];
  private dayWindow: number[] = [];

  canMakeRequest(): { allowed: boolean; reason?: string; waitTime?: number } {
    const now = Date.now();
    
    // 1分のウィンドウをリセット
    if (now - this.lastMinuteReset > 60000) {
      this.minuteWindow = this.minuteWindow.filter(
        time => now - time < 60000
      );
      this.lastMinuteReset = now;
    }
    
    // 1日のウィンドウをリセット
    if (now - this.lastDayReset > 86400000) {
      this.dayWindow = [];
      this.lastDayReset = now;
    }
    
    // 1分あたりの制限チェック
    if (this.minuteWindow.length >= this.MAX_PER_MINUTE) {
      const oldestRequest = this.minuteWindow[0];
      const waitTime = 60000 - (now - oldestRequest);
      return {
        allowed: false,
        reason: `1分あたりのリクエスト制限に達しました（${this.MAX_PER_MINUTE}リクエスト/分）。${Math.ceil(waitTime / 1000)}秒後に再試行してください。`,
        waitTime
      };
    }
    
    // 1日あたりの制限チェック
    if (this.dayWindow.length >= this.MAX_PER_DAY) {
      return {
        allowed: false,
        reason: `1日あたりのリクエスト制限に達しました（${this.MAX_PER_DAY}リクエスト/日）。24時間後に再試行してください。`
      };
    }
    
    return { allowed: true };
  }

  recordRequest(): void {
    const now = Date.now();
    this.minuteWindow.push(now);
    this.dayWindow.push(now);
  }

  getStats() {
    return {
      requestsThisMinute: this.minuteWindow.length,
      requestsToday: this.dayWindow.length,
      maxPerMinute: this.MAX_PER_MINUTE,
      maxPerDay: this.MAX_PER_DAY,
      remainingToday: this.MAX_PER_DAY - this.dayWindow.length
    };
  }
}

const rateLimiter = new RateLimiter();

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

  // レート制限チェック
  const canRequest = rateLimiter.canMakeRequest();
  if (!canRequest.allowed) {
    throw new Error(canRequest.reason || 'レート制限に達しました');
  }

  try {
    const genAI = new GoogleGenerativeAI(API_KEY);
    const model = genAI.getGenerativeModel({ model: 'gemini-pro' });

    // 長い文字起こしの場合は分割
    const MAX_TOKENS_PER_REQUEST = 30000; // 概算
    const chunks = splitTranscriptionForAPI(transcription, MAX_TOKENS_PER_REQUEST);

    if (chunks.length === 1) {
      // 1つのリクエストで処理可能
      return await analyzeChunk(chunks[0], videoDescription, model);
    } else {
      // 複数のチャンクに分割して処理
      const results = await Promise.all(
        chunks.map(chunk => analyzeChunk(chunk, videoDescription, model))
      );
      
      // 結果をマージ
      return mergeAnalysisResults(results);
    }
  } catch (error: any) {
    // APIエラーの場合、レート制限エラーかチェック
    if (error.message?.includes('429') || error.message?.includes('quota')) {
      rateLimiter.recordRequest(); // エラーでもカウント
      throw new Error('APIのレート制限に達しました。しばらく待ってから再試行してください。');
    }
    throw error;
  }
}

async function analyzeChunk(
  transcription: TranscriptionSegment[],
  videoDescription: string | undefined,
  model: any
): Promise<{
  highlights: Array<{ start: number; end: number; reason: string }>;
  summary: string;
}> {
  const transcriptionText = transcription
    .map((seg) => `[${seg.start.toFixed(2)}s-${seg.end.toFixed(2)}s] ${seg.text}`)
    .join('\n');

  const prompt = `
以下の動画の文字起こしデータを分析してください。

文字起こし:
${transcriptionText}

${videoDescription ? `動画の説明: ${videoDescription}` : ''}

以下の形式でJSONを返してください:
{
  "summary": "動画の要約（100文字程度）",
  "highlights": [
    {
      "start": 開始時間（秒）,
      "end": 終了時間（秒）,
      "reason": "このシーンが面白い理由"
    }
  ]
}

特に面白いシーンや重要なシーンを3-5個選んで、切り抜き候補として提案してください。
`;

  const result = await model.generateContent(prompt);
  const response = await result.response;
  const text = response.text();

  // リクエストを記録
  rateLimiter.recordRequest();

  // JSONを抽出
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    return JSON.parse(jsonMatch[0]);
  }

  throw new Error('Failed to parse Gemini response');
}

function splitTranscriptionForAPI(
  transcription: TranscriptionSegment[],
  maxTokens: number
): TranscriptionSegment[][] {
  const chunks: TranscriptionSegment[][] = [];
  let currentChunk: TranscriptionSegment[] = [];
  let currentTokens = 0;

  for (const segment of transcription) {
    // 概算トークン数（文字数 / 4）
    const segmentTokens = segment.text.length / 4;
    
    if (currentTokens + segmentTokens > maxTokens && currentChunk.length > 0) {
      chunks.push(currentChunk);
      currentChunk = [segment];
      currentTokens = segmentTokens;
    } else {
      currentChunk.push(segment);
      currentTokens += segmentTokens;
    }
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}

function mergeAnalysisResults(
  results: Array<{ highlights: Array<{ start: number; end: number; reason: string }>; summary: string }>
): {
  highlights: Array<{ start: number; end: number; reason: string }>;
  summary: string;
} {
  const allHighlights = results.flatMap(r => r.highlights);
  const summaries = results.map(r => r.summary).join(' ');

  return {
    highlights: allHighlights,
    summary: summaries.substring(0, 200), // 要約を200文字に制限
  };
}

export function getGeminiRateLimitStats() {
  return rateLimiter.getStats();
}

