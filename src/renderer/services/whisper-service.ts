import { pipeline, env } from '@xenova/transformers';
import { TranscriptionSegment } from '../../shared/types';
import { chunkVideo, mergeTranscriptionSegments } from './video-chunker';

env.allowLocalModels = false; // オンラインモデルを使用

let transcriber: any = null;

export async function initializeWhisper() {
  if (!transcriber) {
    transcriber = await pipeline(
      'automatic-speech-recognition',
      'Xenova/whisper-small', // または 'whisper-tiny', 'whisper-base', 'whisper-medium'
      { device: 'cpu' }
    );
  }
  return transcriber;
}

export async function transcribeAudio(
  audioBuffer: ArrayBuffer,
  language: string = 'ja',
  onProgress?: (progress: number) => void
): Promise<TranscriptionSegment[]> {
  const model = await initializeWhisper();
  
  // ArrayBufferをBlobに変換
  const audioBlob = new Blob([audioBuffer], { type: 'audio/wav' });
  const audioUrl = URL.createObjectURL(audioBlob);
  
  // 音声ファイルを読み込み
  const audio = new Audio(audioUrl);
  const audioContext = new AudioContext({ sampleRate: 16000 });
  const response = await fetch(audioUrl);
  const arrayBuffer = await response.arrayBuffer();
  const audioBuffer2 = await audioContext.decodeAudioData(arrayBuffer);
  
  // Float32Arrayに変換
  const float32Array = audioBuffer2.getChannelData(0);
  
  if (onProgress) {
    onProgress(50);
  }
  
  // 文字起こし実行
  const result = await model(float32Array, {
    language: language,
    task: 'transcribe',
    return_timestamps: true,
  });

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

