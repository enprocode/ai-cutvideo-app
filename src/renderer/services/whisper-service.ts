import { pipeline, env } from '@xenova/transformers';
import { TranscriptionSegment } from '@/shared/types';
import { chunkVideo, mergeTranscriptionSegments } from '@/renderer/services/video-chunker';
import { logger } from '@/renderer/utils/logger';

env.allowLocalModels = false; // オンラインモデルを使用

let transcriber: any = null;

export async function initializeWhisper() {
  if (!transcriber) {
    logger.info('[Whisper] モデルの初期化を開始しています...');
    logger.info('[Whisper] モデル: Xenova/whisper-small');
    logger.info('[Whisper] 初回起動時はモデルのダウンロードに時間がかかる場合があります');
    
    const startTime = Date.now();
    try {
      transcriber = await pipeline(
        'automatic-speech-recognition',
        'Xenova/whisper-small', // または 'whisper-tiny', 'whisper-base', 'whisper-medium'
        { device: 'cpu' }
      );
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
      logger.info(`[Whisper] モデルの初期化が完了しました (${elapsed}秒)`);
    } catch (error: any) {
      logger.error('[Whisper] モデルの初期化に失敗しました:', error);
      throw error;
    }
  } else {
    logger.info('[Whisper] モデルは既に初期化済みです');
  }
  return transcriber;
}

export async function transcribeAudio(
  audioBuffer: ArrayBuffer,
  language: string = 'ja',
  onProgress?: (progress: number) => void
): Promise<TranscriptionSegment[]> {
  logger.info('[Whisper] 文字起こしを開始します');
  logger.info('[Whisper] 音声データサイズ:', (audioBuffer.byteLength / 1024 / 1024).toFixed(2), 'MB');
  logger.info('[Whisper] 言語:', language);
  
  const model = await initializeWhisper();
  
  // ArrayBufferをAudioContextでデコード
  logger.info('[Whisper] 音声データをデコードしています...');
  const audioContext = new AudioContext({ sampleRate: 16000 });
  const audioBuffer2 = await audioContext.decodeAudioData(audioBuffer);
  
  // Float32Arrayに変換
  const float32Array = audioBuffer2.getChannelData(0);
  logger.info('[Whisper] 音声データの長さ:', float32Array.length, 'サンプル');
  
  if (onProgress) {
    onProgress(50);
  }
  
  // 文字起こし実行
  logger.info('[Whisper] 文字起こしを実行しています（時間がかかる場合があります）...');
  const startTime = Date.now();
  const result = await model(float32Array, {
    language: language,
    task: 'transcribe',
    return_timestamps: true,
  });
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
  logger.info(`[Whisper] 文字起こしが完了しました (${elapsed}秒)`);

  if (onProgress) {
    onProgress(100);
  }

  // タイムスタンプ付きセグメントに変換
  const segments: TranscriptionSegment[] = result.chunks?.map((chunk: any) => ({
    text: chunk.text,
    start: chunk.timestamp[0],
    end: chunk.timestamp[1],
  })) || [];

  return segments;
}

// チャンク分割して文字起こし
export async function transcribeAudioChunked(
  audioChunks: ArrayBuffer[],
  language: string = 'ja',
  onProgress?: (progress: number) => void
): Promise<TranscriptionSegment[]> {
  const model = await initializeWhisper();
  const allSegments: TranscriptionSegment[][] = [];

  for (let i = 0; i < audioChunks.length; i++) {
    const chunk = audioChunks[i];
    const segments = await transcribeAudio(chunk, language);
    allSegments.push(segments);

    if (onProgress) {
      const progress = ((i + 1) / audioChunks.length) * 100;
      onProgress(progress);
    }
  }

  return mergeTranscriptionSegments(allSegments);
}

