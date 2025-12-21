import React, { useState } from 'react';
import { logger } from '@/renderer/utils/logger';
import ProgressIndicator from './ProgressIndicator';

interface VideoInputProps {
  onVideoLoad: (videoPath: string, isYouTube: boolean) => void;
  onLoadingChange: (loading: boolean) => void;
  projectFolders?: { videos: string; transcriptions: string; analysis: string; exports: string } | null;
}

export default function VideoInput({ onVideoLoad, onLoadingChange, projectFolders }: VideoInputProps) {
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadStatus, setDownloadStatus] = useState<string>('');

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
    setDownloadProgress(0);
    setDownloadStatus('準備中...');

    // 進捗リスナーを設定
    const progressHandler = (progress: any) => {
      // エンコード処理中の場合は特別な表示
      if (progress.status === 'encoding' || progress.status === 'encoding_finished') {
        setDownloadProgress(progress.percent || 0);
        setDownloadStatus(progress.message || 'エンコード処理中...');
        return;
      }
      
      // ダウンロード進捗
      setDownloadProgress(progress.percent || 0);
      if (progress.status === 'downloading') {
        setDownloadStatus(`ダウンロード中: ${progress.percentStr || '0%'} - ${progress.speed || 'N/A'}`);
      } else if (progress.status === 'finished') {
        setDownloadStatus('ダウンロード完了、エンコード処理中...');
      }
    };
    
    (window as any).electronAPI.onYouTubeDownloadProgress(progressHandler);

    try {
      // YouTube情報を取得
      const info = await (window as any).electronAPI.getYouTubeInfo(youtubeUrl);
      const confirmDownload = confirm(
        `以下の動画をダウンロードしますか？\n\nタイトル: ${info.title}\n長さ: ${Math.floor(info.duration / 60)}分${info.duration % 60}秒`
      );

      if (!confirmDownload) {
        setIsDownloading(false);
        onLoadingChange(false);
        setDownloadProgress(0);
        setDownloadStatus('');
        return;
      }

      // 保存先を決定（プロジェクトフォルダがあれば使用、なければ選択ダイアログ）
      let savePath: string | null = null;
      if (projectFolders) {
        // プロジェクトフォルダのvideosフォルダを使用
        const safeTitle = info.title.replace(/[^\w\s-]/g, '').substring(0, 100);
        savePath = `${projectFolders.videos}/${safeTitle}.mp4`;
      } else {
        // プロジェクトフォルダがない場合は選択ダイアログを表示
        const safeTitle = info.title.replace(/[^\w\s-]/g, '').substring(0, 100);
        const defaultFilename = `${safeTitle}.mp4`;
        savePath = await (window as any).electronAPI.selectSavePath(defaultFilename);

        if (!savePath) {
          // 保存先が選択されなかった場合（キャンセル）
          setIsDownloading(false);
          onLoadingChange(false);
          setDownloadProgress(0);
          setDownloadStatus('');
          return;
        }
      }

      setDownloadStatus('ダウンロード開始...');

      // 動画をダウンロード（選択した保存先を使用）
      const downloadedPath = await (window as any).electronAPI.downloadYouTube(youtubeUrl, savePath);
      setDownloadProgress(100);
      setDownloadStatus('完了');
      onVideoLoad(downloadedPath, true);
    } catch (error: any) {
      alert(`YouTube動画の読み込みに失敗しました: ${error.message}`);
      setDownloadStatus('エラー');
    } finally {
      setIsDownloading(false);
      onLoadingChange(false);
      // 少し待ってからプログレスをリセット
      setTimeout(() => {
        setDownloadProgress(0);
        setDownloadStatus('');
      }, 2000);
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
        
        {isDownloading && (
          <div style={{ marginTop: '20px' }}>
            <ProgressIndicator
              progress={downloadProgress}
              message={downloadStatus || 'ダウンロード中...'}
            />
          </div>
        )}
      </div>
    </div>
  );
}

