// @ts-ignore
const ytdl = require('ytdl-core');
import * as fs from 'fs';
import { pipeline } from 'stream/promises';

export async function downloadYouTubeVideo(
  url: string,
  outputPath: string
): Promise<string> {
  return new Promise(async (resolve, reject) => {
    try {
      // URLの検証
      if (!ytdl.validateURL(url)) {
        throw new Error('無効なYouTube URLです');
      }

      // 動画情報を取得
      const info = await ytdl.getInfo(url);
      const title = info.videoDetails.title.replace(/[^\w\s-]/g, '');
      
      // 出力パスを決定
      const finalOutputPath = outputPath || 
        require('path').join(require('os').tmpdir(), `${title}.mp4`);

      // 最高品質の動画ストリームを取得
      const videoStream = ytdl(url, {
        quality: 'highestvideo',
        filter: 'videoandaudio',
      });

      // ファイルに書き込み
      const writeStream = fs.createWriteStream(finalOutputPath);
      
      await pipeline(videoStream, writeStream);
      
      resolve(finalOutputPath);
    } catch (error) {
      reject(error);
    }
  });
}

export async function getYouTubeInfo(url: string) {
  if (!ytdl.validateURL(url)) {
    throw new Error('無効なYouTube URLです');
  }
  
  const info = await ytdl.getInfo(url);
  return {
    title: info.videoDetails.title,
    duration: parseInt(info.videoDetails.lengthSeconds),
    thumbnail: info.videoDetails.thumbnails[0]?.url,
  };
}

