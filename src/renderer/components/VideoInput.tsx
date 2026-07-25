import React, { useState } from 'react';
import { logger } from '@/renderer/utils/logger';
import { sanitizeFilename } from '@/renderer/utils/filename';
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
      // 1. YouTube情報を取得
      const info = await (window as any).electronAPI.getYouTubeInfo(youtubeUrl);
      
      // 2. 字幕データを取得（あれば）
      let transcription: any[] = [];
      let hasSubtitles = false;
      
      try {
        setDownloadStatus('字幕データを取得中...');
        const subtitleResult = await (window as any).electronAPI.getYouTubeSubtitles(youtubeUrl);
        
        if (subtitleResult.segments && subtitleResult.segments.length > 0) {
          transcription = subtitleResult.segments;
          hasSubtitles = true;
          setDownloadStatus('字幕データを取得しました');
          logger.info(`字幕データを取得: ${transcription.length}セグメント`);
        }
      } catch (error) {
        // 字幕が取得できない場合は通常の文字起こしにフォールバック
        logger.warn('字幕の取得に失敗しました。通常の文字起こしを実行します。', error);
        hasSubtitles = false;
      }

      // 3. 確認ダイアログ（字幕の有無を表示）
      const subtitleMessage = hasSubtitles 
        ? `\n字幕データを取得しました（${transcription.length}セグメント）\n文字起こしは不要です。動画はダウンロードしません。`
        : `\n字幕データが見つかりませんでした。\n動画をダウンロード後に文字起こしを実行します。`;
      
      const confirmMessage = `以下の動画を読み込みますか？\n\nタイトル: ${info.title}\n長さ: ${Math.floor(info.duration / 60)}分${info.duration % 60}秒${subtitleMessage}`;
      
      const confirmDownload = confirm(confirmMessage);

      if (!confirmDownload) {
        setIsDownloading(false);
        onLoadingChange(false);
        setDownloadProgress(0);
        setDownloadStatus('');
        return;
      }

      if (hasSubtitles) {
        // 字幕がある場合: 動画はダウンロードしない
        // YouTube URLと字幕データを保存して、後で切り抜き時にダウンロード
        setDownloadStatus('準備完了');
        setDownloadProgress(100);
        
        // 動画パスの代わりにYouTube URLを渡す（特別な形式で識別）
        const youtubeVideoPath = `youtube://${youtubeUrl}`;
        
        // 字幕データをlocalStorageに保存（後で使用）
        localStorage.setItem(`youtube_subtitles_${youtubeUrl}`, JSON.stringify({
          url: youtubeUrl,
          transcription: transcription,
          info: info
        }));
        
        // 動画情報を保存
        localStorage.setItem(`youtube_info_${youtubeUrl}`, JSON.stringify({
          url: youtubeUrl,
          info: info,
          hasSubtitles: true
        }));
        
        // 動画を読み込む（URL形式で、実際のダウンロードは後で）
        onVideoLoad(youtubeVideoPath, true);
      } else {
        // 字幕がない場合: 動画をダウンロードする
        // 保存先を決定（プロジェクトフォルダがあれば使用、なければ選択ダイアログ）
        let savePath: string | null = null;
        // ファイル名を安全に変換（動画タイトルをできるだけ保持）
        const safeTitle = sanitizeFilename(info.title);
        
        if (projectFolders) {
          // プロジェクトフォルダのvideosフォルダを使用
          savePath = `${projectFolders.videos}/${safeTitle}.mp4`;
        } else {
          // プロジェクトフォルダがない場合は選択ダイアログを表示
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
        
        // 動画情報を保存
        localStorage.setItem(`youtube_info_${youtubeUrl}`, JSON.stringify({
          url: youtubeUrl,
          info: info,
          hasSubtitles: false
        }));
        
        // ダウンロードした動画を読み込む
        onVideoLoad(downloadedPath, true);
      }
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

