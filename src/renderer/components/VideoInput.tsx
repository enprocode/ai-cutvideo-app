import React, { useState } from 'react';
import { logger } from '@/renderer/utils/logger';

interface VideoInputProps {
  onVideoLoad: (videoPath: string, isYouTube: boolean) => void;
  onLoadingChange: (loading: boolean) => void;
}

export default function VideoInput({ onVideoLoad, onLoadingChange }: VideoInputProps) {
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);

  const handleFileSelect = async () => {
    try {
      const filePath = await (window as any).electronAPI.selectVideoFile();
      if (filePath) {
        onVideoLoad(filePath, false);
      }
    } catch (error) {
      logger.error('File selection error:', error);
      alert('ファイルの選択に失敗しました');
    }
  };

  const handleYouTubeLoad = async () => {
    if (!youtubeUrl.trim()) {
      alert('YouTube URLを入力してください');
      return;
    }

    setIsDownloading(true);
    onLoadingChange(true);

    try {
      // YouTube情報を取得
      const info = await (window as any).electronAPI.getYouTubeInfo(youtubeUrl);
      const confirmDownload = confirm(
        `以下の動画をダウンロードしますか？\n\nタイトル: ${info.title}\n長さ: ${Math.floor(info.duration / 60)}分${info.duration % 60}秒`
      );

      if (!confirmDownload) {
        setIsDownloading(false);
        onLoadingChange(false);
        return;
      }

      // 保存先を選択
      const safeTitle = info.title.replace(/[^\w\s-]/g, '').substring(0, 100);
      const defaultFilename = `${safeTitle}.mp4`;
      const savePath = await (window as any).electronAPI.selectSavePath(defaultFilename);

      if (!savePath) {
        // 保存先が選択されなかった場合（キャンセル）
        setIsDownloading(false);
        onLoadingChange(false);
        return;
      }

      // 動画をダウンロード（選択した保存先を使用）
      const downloadedPath = await (window as any).electronAPI.downloadYouTube(youtubeUrl, savePath);
      onVideoLoad(downloadedPath, true);
    } catch (error: any) {
      alert(`YouTube動画の読み込みに失敗しました: ${error.message}`);
    } finally {
      setIsDownloading(false);
      onLoadingChange(false);
    }
  };

  return (
    <div className="video-input">
      <div className="input-section">
        <h2>動画を読み込む</h2>
        
        <div className="file-input">
          <button onClick={handleFileSelect} className="btn-primary">
            ファイルを選択
          </button>
        </div>

        <div className="divider">または</div>

        <div className="youtube-input">
          <input
            type="text"
            placeholder="YouTube URLを入力（例: https://www.youtube.com/watch?v=...）"
            value={youtubeUrl}
            onChange={(e) => setYoutubeUrl(e.target.value)}
            className="url-input"
            disabled={isDownloading}
          />
          <button
            onClick={handleYouTubeLoad}
            disabled={isDownloading || !youtubeUrl.trim()}
            className="btn-primary"
          >
            {isDownloading ? 'ダウンロード中...' : 'YouTubeから読み込む'}
          </button>
        </div>
      </div>
    </div>
  );
}

