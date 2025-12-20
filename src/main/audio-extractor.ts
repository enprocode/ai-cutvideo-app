// @ts-ignore
const ffmpeg = require('fluent-ffmpeg');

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
      .on('start', (commandLine: string) => {
        console.log('FFmpeg audio extraction: ' + commandLine);
      })
      .on('progress', (progress: { percent?: number }) => {
        if (onProgress && progress.percent) {
          onProgress(progress.percent);
        }
      })
      .on('end', () => {
        resolve(audioPath);
      })
      .on('error', (err: Error) => {
        reject(err);
      });

    command.run();
  });
}

