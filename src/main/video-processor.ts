// @ts-ignore
const ffmpeg = require('fluent-ffmpeg');

export async function processVideo(
  inputPath: string,
  outputPath: string,
  startTime: number,
  endTime: number,
  onProgress?: (progress: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const duration = endTime - startTime;

    const command = ffmpeg(inputPath)
      .setStartTime(startTime)
      .setDuration(duration)
      .output(outputPath)
      .videoCodec('libx264')
      .audioCodec('aac')
      .on('start', (commandLine: string) => {
        console.log('FFmpeg command: ' + commandLine);
      })
      .on('progress', (progress: { percent?: number }) => {
        if (onProgress && progress.percent) {
          onProgress(progress.percent);
        }
      })
      .on('end', () => {
        resolve(outputPath);
      })
      .on('error', (err: Error) => {
        reject(err);
      });

    command.run();
  });
}

