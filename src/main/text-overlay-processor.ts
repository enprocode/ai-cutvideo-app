// @ts-ignore
const ffmpeg = require('fluent-ffmpeg');
import { TextOverlayConfig } from '@/shared/types';

export async function processTextOverlay(
  inputPath: string,
  outputPath: string,
  config: TextOverlayConfig
): Promise<string> {
  return new Promise((resolve, reject) => {
    const command = ffmpeg(inputPath);

    // テキストオーバーレイの設定を適用
    if (config.text && config.text.length > 0) {
      config.text.forEach((textItem, index) => {
        const drawtextFilter = buildDrawTextFilter(textItem, config.style);
        command.videoFilters(drawtextFilter);
      });
    }

    command
      .output(outputPath)
      .videoCodec('libx264')
      .audioCodec('aac')
      .on('start', (commandLine: string) => {
        console.log('FFmpeg text overlay: ' + commandLine);
      })
      .on('end', () => {
        resolve(outputPath);
      })
      .on('error', (err: Error) => {
        reject(err);
      })
      .run();
  });
}

function buildDrawTextFilter(textItem: any, style: any): string {
  const { text, startTime, endTime, x, y } = textItem;
  const { font, fontSize, fontColor, backgroundColor, backgroundAlpha, outlineColor, outlineWidth, position } = style;

  let filter = `drawtext=text='${text.replace(/'/g, "\\'")}'`;
  
  if (font) {
    filter += `:fontfile='${font}'`;
  }
  if (fontSize) {
    filter += `:fontsize=${fontSize}`;
  }
  if (fontColor) {
    filter += `:fontcolor=${fontColor}`;
  }
  
  // 位置設定
  if (position === 'top') {
    filter += `:x=(w-text_w)/2:y=20`;
  } else if (position === 'bottom') {
    filter += `:x=(w-text_w)/2:y=h-th-20`;
  } else if (position === 'center') {
    filter += `:x=(w-text_w)/2:y=(h-text_h)/2`;
  } else if (x !== undefined && y !== undefined) {
    filter += `:x=${x}:y=${y}`;
  }

  // 背景
  if (backgroundColor && backgroundAlpha !== undefined) {
    filter += `:box=1:boxcolor=${backgroundColor}@${backgroundAlpha}`;
  }

  // アウトライン
  if (outlineColor && outlineWidth) {
    filter += `:borderw=${outlineWidth}:bordercolor=${outlineColor}`;
  }

  // 時間範囲
  if (startTime !== undefined && endTime !== undefined) {
    filter += `:enable='between(t,${startTime},${endTime})'`;
  }

  return filter;
}

