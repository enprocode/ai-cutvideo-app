import * as ffmpeg from 'fluent-ffmpeg';

export async function extractAudio(
  videoPath: string,
  audioPath: string,
  onProgress?: (progress: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const command = ffmpeg(videoPath)
      .output(audioPath)
      .audioCodec('pcm_s16le')
      .audioFrequency(16000)
      .audioChannels(1)
      .on('start', (commandLine) => {
        console.log('FFmpeg audio extraction: ' + commandLine);
      })
      .on('progress', (progress) => {
        if (onProgress && progress.percent) {
          onProgress(progress.percent);
        }
      })
      .on('end', () => {
        resolve(audioPath);
      })
      .on('error', (err) => {
        reject(err);
      });

    command.run();
  });
}

