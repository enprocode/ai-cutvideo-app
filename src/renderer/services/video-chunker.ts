export interface VideoChunk {
  start: number;
  end: number;
  index: number;
}

export function chunkVideo(duration: number, chunkSize: number = 1800): VideoChunk[] {
  const chunks: VideoChunk[] = [];
  let currentStart = 0;
  let index = 0;

  while (currentStart < duration) {
    const chunkEnd = Math.min(currentStart + chunkSize, duration);
    chunks.push({
      start: currentStart,
      end: chunkEnd,
      index: index++,
    });
    currentStart = chunkEnd;
  }

  return chunks;
}

export function mergeTranscriptionSegments(segments: Array<{ text: string; start: number; end: number }>[]): Array<{ text: string; start: number; end: number }> {
  const merged: Array<{ text: string; start: number; end: number }> = [];
  
  segments.forEach((chunkSegments) => {
    merged.push(...chunkSegments);
  });

  // 開始時間でソート
  merged.sort((a, b) => a.start - b.start);

  return merged;
}

