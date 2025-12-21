import React, { useState, useRef, useEffect } from 'react';
import VideoPlayer from '@/renderer/components/VideoPlayer';
import Timeline from '@/renderer/components/Timeline';
import TranscriptionView from '@/renderer/components/TranscriptionView';
import AISceneDetector from '@/renderer/components/AISceneDetector';
import VideoInput from '@/renderer/components/VideoInput';
import RateLimitIndicator from '@/renderer/components/RateLimitIndicator';
import ProgressIndicator from '@/renderer/components/ProgressIndicator';
import TimeRangeSelector from '@/renderer/components/TimeRangeSelector';
import TextOverlayEditor from '@/renderer/components/TextOverlayEditor';
import TextStylePanel from '@/renderer/components/TextStylePanel';
import BatchExportPanel from '@/renderer/components/BatchExportPanel';
import ExportSettings from '@/renderer/components/ExportSettings';
import TemplateManager from '@/renderer/components/TemplateManager';
import Settings from '@/renderer/components/Settings';
import LogViewer from '@/renderer/components/LogViewer';
import ProjectManager from '@/renderer/components/ProjectManager';
import Tabs from '@/renderer/components/Tabs';
import ClipsAIPanel from '@/renderer/components/ClipsAIPanel';
import { TranscriptionSegment, VideoCut, TextStyle, TextOverlayItem, ExportSettings as ExportSettingsType } from '@/shared/types';
import { logger } from '@/renderer/utils/logger';
import { sanitizeFilename } from '@/renderer/utils/filename';

function App() {
  const [videoPath, setVideoPath] = useState<string>('');
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [transcription, setTranscription] = useState<TranscriptionSegment[]>([]);
  const [cuts, setCuts] = useState<VideoCut[]>([]);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionProgress, setTranscriptionProgress] = useState(0);
  const [transcriptionStatus, setTranscriptionStatus] = useState<string>('文字起こし中...');
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<string>('media');

  // 初回起動時のログ
  React.useEffect(() => {
    logger.info('[App] アプリケーションが起動しました');
    logger.info('[App] React version:', React.version);
    logger.info('[App] 環境:', (import.meta as any).env?.MODE || 'production');
    
    // Gemini APIキーの確認
    const apiKey = localStorage.getItem('gemini_api_key');
    if (apiKey) {
      logger.info('[App] Gemini APIキーが設定されています');
    } else {
      logger.warn('[App] Gemini APIキーが設定されていません。設定画面から登録してください。');
    }
  }, []);
  const [textStyle, setTextStyle] = useState<TextStyle>({
    fontSize: 24,
    fontColor: '#FFFFFF',
    position: 'bottom',
  });
  const [textOverlayItems, setTextOverlayItems] = useState<TextOverlayItem[]>([]);
  const [exportSettings, setExportSettings] = useState<ExportSettingsType>({
    resolution: '1080p',
    bitrate: '5000k',
    framerate: 30,
    audioQuality: 128,
  });
  const [showSettings, setShowSettings] = useState(false);
  const [projectPath, setProjectPath] = useState<string | null>(null);
  const [projectFolders, setProjectFolders] = useState<{ videos: string; transcriptions: string; analysis: string; exports: string } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const handleVideoLoad = (filePath: string, isYouTube: boolean) => {
    // YouTube URL形式かチェック
    if (isYouTube && filePath.startsWith('youtube://')) {
      const youtubeUrl = filePath.replace('youtube://', '');
      
      // 字幕データを確認
      const subtitleData = localStorage.getItem(`youtube_subtitles_${youtubeUrl}`);
      if (subtitleData) {
        try {
          const parsed = JSON.parse(subtitleData);
          setTranscription(parsed.transcription);
          logger.info('[App] YouTube字幕データを読み込みました');
          
          // 動画情報を保存（後でダウンロード時に使用）
          setVideoPath(youtubeUrl); // YouTube URLを保存
          setVideoUrl(''); // 実際の動画ファイルはまだない
          
          setCuts([]);
          return;
        } catch (error) {
          logger.error('[App] 字幕データの読み込みに失敗しました:', error);
        }
      }
      
      // 字幕がない場合は、通常の処理にフォールバック
      // この場合は動画をダウンロードする必要がある
      setVideoPath(youtubeUrl);
      setVideoUrl('');
      setTranscription([]);
      setCuts([]);
      return;
    }
    
    // 通常のローカルファイルの処理（変更なし）
    setVideoPath(filePath);
    // ファイルパスをfile://プロトコルで使用するために正規化
    // Windowsのバックスラッシュをスラッシュに変換
    let normalizedPath = filePath.replace(/\\/g, '/');
    // 先頭のスラッシュを確保（macOS/Linuxの場合）
    if (!normalizedPath.startsWith('/')) {
      normalizedPath = '/' + normalizedPath;
    }
    // パス全体をエンコード（スラッシュはエンコードしない）
    const encodedPath = normalizedPath.split('/').map(segment => encodeURIComponent(segment)).join('/');
    setVideoUrl(`file://${encodedPath}`);
    
    // 保存された文字起こしデータを確認
    const savedTranscription = localStorage.getItem(`transcription_${filePath}`);
    if (savedTranscription) {
      try {
        const parsed = JSON.parse(savedTranscription);
        setTranscription(parsed);
        logger.info('[App] 保存された文字起こしデータを読み込みました');
      } catch (error) {
        logger.error('[App] 保存された文字起こしデータの読み込みに失敗しました:', error);
        setTranscription([]);
      }
    } else {
      setTranscription([]);
    }
    setCuts([]);
  };

  const handleTranscribe = async () => {
    if (!videoPath) return;

    setIsTranscribing(true);
    setTranscriptionProgress(0);
    setTranscriptionStatus('準備中...');
    
    // 進捗リスナーを設定
    const progressHandler = (progress: any) => {
      setTranscriptionProgress(progress.percent || 0);
      if (progress.message) {
        setTranscriptionStatus(progress.message);
      }
      logger.info('[App] 文字起こし進捗:', progress);
    };
    
    (window as any).electronAPI.onTranscriptionProgress(progressHandler);
    
    try {
      // 一時的な音声ファイルパス（IPC経由で取得）
      const audioPath = await (window as any).electronAPI.getTempPath(`audio_${Date.now()}.wav`);
      
      // 音声を抽出（Electron API経由）
      setTranscriptionProgress(5);
      await (window as any).electronAPI.extractAudio(videoPath, audioPath);
      setTranscriptionProgress(10);

      // Pythonバックエンドで文字起こし（進捗通知付き）
      logger.info('[App] Pythonバックエンドで文字起こしを実行します');
      const segments = await (window as any).electronAPI.transcribeAudio(audioPath, 'ja');
      setTranscriptionProgress(100);
      setTranscription(segments);
      
      // 文字起こしデータをlocalStorageに自動保存
      try {
        localStorage.setItem(`transcription_${videoPath}`, JSON.stringify(segments));
        logger.info('[App] 文字起こしデータを自動保存しました');
      } catch (error) {
        logger.warn('[App] 文字起こしデータの自動保存に失敗しました:', error);
      }
    } catch (error: any) {
      logger.error('文字起こしエラー:', error);
      alert(`文字起こしに失敗しました: ${error.message}`);
    } finally {
      setIsTranscribing(false);
      setTranscriptionProgress(0);
    }
  };

  const handleExport = async (cut: VideoCut) => {
    if (!videoPath) return;

    try {
      // YouTube URLかチェック
      const isYouTubeUrl = videoPath.startsWith('http://') || videoPath.startsWith('https://');
      
      if (isYouTubeUrl) {
        // YouTube動画の場合、切り抜き部分だけをダウンロード
        // エクスポート先を決定（プロジェクトフォルダがあれば使用、なければ一時フォルダ）
        let outputPath: string;
        if (projectFolders) {
          const videoInfo = JSON.parse(localStorage.getItem(`youtube_info_${videoPath}`) || '{}');
          const videoName = sanitizeFilename(videoInfo.info?.title || 'video');
          const timestamp = `${Math.floor(cut.start)}_${Math.floor(cut.end)}`;
          outputPath = `${projectFolders.exports}/${videoName}_${timestamp}.mp4`;
        } else {
          outputPath = `/tmp/cut_${cut.start}_${cut.end}.mp4`;
        }
        
        // 切り抜き部分だけをダウンロード
        logger.info('[App] YouTube動画のセグメントをダウンロード中...');
        const downloadedPath = await (window as any).electronAPI.downloadYouTubeSegment(
          videoPath, // YouTube URL
          cut.start,
          cut.end,
          outputPath
        );
        
        // ダウンロードした動画を処理（エクスポート設定を適用）
        await (window as any).electronAPI.processVideo(
          downloadedPath,
          outputPath,
          0, // 既に切り抜き済みなので0から
          cut.end - cut.start,
          exportSettings
        );
        
        alert('切り抜き動画をエクスポートしました: ' + outputPath);
        logger.info('[App] YouTube動画をエクスポートしました:', outputPath);
      } else {
        // 通常のローカルファイルの処理（変更なし）
        // エクスポート先を決定（プロジェクトフォルダがあれば使用、なければ一時フォルダ）
        let outputPath: string;
        if (projectFolders) {
          const videoName = videoPath.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, '') || 'video';
          const timestamp = `${Math.floor(cut.start)}_${Math.floor(cut.end)}`;
          outputPath = `${projectFolders.exports}/${videoName}_${timestamp}.mp4`;
        } else {
          outputPath = `/tmp/cut_${cut.start}_${cut.end}.mp4`;
        }

        await (window as any).electronAPI.processVideo(
          videoPath,
          outputPath,
          cut.start,
          cut.end,
          exportSettings  // エクスポート設定を渡す
        );
        alert('切り抜き動画をエクスポートしました: ' + outputPath);
        logger.info('[App] 動画をエクスポートしました:', outputPath);
      }
    } catch (error) {
      logger.error('エクスポートエラー:', error);
      alert('エクスポートに失敗しました');
    }
  };

  const handleTextOverlayConfigChange = (config: { text: TextOverlayItem[]; style: TextStyle }) => {
    setTextOverlayItems(config.text);
    setTextStyle(config.style);
  };

  const handleTemplateLoad = (template: any) => {
    setTextStyle(template.textStyle);
    setExportSettings(template.exportSettings);
  };

  const handleProjectChange = async (newProjectPath: string | null, projectInfo: any) => {
    setProjectPath(newProjectPath);
    if (newProjectPath) {
      try {
        const result = await (window as any).electronAPI.getProjectFolders(newProjectPath);
        if (result.success && result.folders) {
          setProjectFolders(result.folders);
          logger.info('[App] プロジェクトフォルダを設定しました:', result.folders);
        }
      } catch (error: any) {
        logger.error('[App] プロジェクトフォルダ取得エラー:', error);
      }
    } else {
      setProjectFolders(null);
    }
  };

  return (
    <div className="app">
      <header>
        <h1>AI切り抜き動画作成アプリ</h1>
        <div className="header-right">
          <ProjectManager onProjectChange={handleProjectChange} />
          <LogViewer />
          <button onClick={() => setShowSettings(true)} className="btn-settings">
            設定
          </button>
        </div>
      </header>

      {showSettings && (
        <Settings onClose={() => setShowSettings(false)} />
      )}

      {!videoUrl ? (
        <VideoInput
          onVideoLoad={handleVideoLoad}
          onLoadingChange={setIsLoading}
          projectFolders={projectFolders}
        />
      ) : (
        <div className="main-content-with-tabs">
          <Tabs
            tabs={[
              { id: 'media', label: 'メディア', icon: '📁' },
              { id: 'analysis', label: '分析', icon: '🔍' },
              { id: 'edit', label: '編集', icon: '✂️' },
              { id: 'export', label: 'エクスポート', icon: '💾' }
            ]}
            activeTab={activeTab}
            onTabChange={setActiveTab}
          />
          
          {activeTab === 'media' && (
            <div className="tab-content">
              <div className="media-tab-layout">
                <div className="media-main">
                  <div className="media-section">
                    <VideoPlayer 
                      videoRef={videoRef} 
                      src={videoUrl}
                      textOverlayItems={textOverlayItems}
                      textStyle={textStyle}
                    />
                  </div>
                </div>

                <div className="right-sidebar">
                  <div className="panel-section">
                    <h3 className="panel-title">操作</h3>
                    <div className="controls-vertical">
                      <button onClick={handleTranscribe} disabled={isTranscribing} className="btn-primary" style={{ width: '100%' }}>
                        {isTranscribing ? '文字起こし中...' : '文字起こし開始'}
                      </button>
                      <button onClick={() => {
                        setVideoPath('');
                        setVideoUrl('');
                        setTranscription([]);
                        setCuts([]);
                      }} className="btn-secondary" style={{ width: '100%' }}>
                        別の動画を読み込む
                      </button>
                    </div>

                    {isTranscribing && (
                      <div style={{ marginTop: '1rem' }}>
                        <ProgressIndicator progress={transcriptionProgress} message={transcriptionStatus} />
                      </div>
                    )}
                  </div>

                  <div className="panel-section">
                    <h3 className="panel-title">動画情報</h3>
                    <div className="video-info">
                      {videoPath && (
                        <div className="info-item">
                          <span className="info-label">ファイル:</span>
                          <span className="info-value">{videoPath.split(/[/\\]/).pop() || videoPath}</span>
                        </div>
                      )}
                      {transcription.length > 0 && (
                        <div className="info-item">
                          <span className="info-label">文字起こしセグメント:</span>
                          <span className="info-value">{transcription.length}個</span>
                        </div>
                      )}
                      {cuts.length > 0 && (
                        <div className="info-item">
                          <span className="info-label">切り抜き数:</span>
                          <span className="info-value">{cuts.length}個</span>
                        </div>
                      )}
                    </div>
                  </div>
                  
                  {transcription.length > 0 && (
                    <div className="panel-section">
                      <h3 className="panel-title">文字起こし統計</h3>
                      <div className="transcription-stats">
                        <div className="stat-item">
                          <span className="stat-label">総文字数:</span>
                          <span className="stat-value">{transcription.reduce((sum, seg) => sum + (seg.text?.length || 0), 0)}文字</span>
                        </div>
                        <div className="stat-item">
                          <span className="stat-label">平均セグメント長:</span>
                          <span className="stat-value">{transcription.length > 0 ? Math.round(transcription.reduce((sum, seg) => sum + (seg.text?.length || 0), 0) / transcription.length) : 0}文字</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="panel-section">
                    <RateLimitIndicator />
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'analysis' && (
            <div className="tab-content">
              <div className="analysis-tab-layout">
                <div className="analysis-main">
                  {transcription.length > 0 ? (
                    <div className="analysis-panels">
                      <div className="panel-section">
                        <TranscriptionView
                          segments={transcription}
                          videoPath={videoPath}
                          onSegmentClick={(start) => {
                            videoRef.current!.currentTime = start;
                          }}
                          onTranscriptionLoad={(loadedTranscription, loadedVideoPath) => {
                            setTranscription(loadedTranscription);
                            if (loadedVideoPath !== videoPath) {
                              handleVideoLoad(loadedVideoPath, false);
                            }
                          }}
                        />
                      </div>
                      <div className="panel-section">
                        <AISceneDetector 
                          transcription={transcription} 
                          videoPath={videoPath}
                          onCutAdd={setCuts}
                          onHighlightsLoad={(highlights) => {
                            // 必要に応じて処理
                          }}
                        />
                      </div>
                      <div className="panel-section">
                        <ClipsAIPanel 
                          videoPath={videoPath}
                          projectFolders={projectFolders}
                          onClipsDetected={(clips) => {
                            // 検出されたクリップを既存のcutsに追加（オプション）
                            // または別の状態として管理
                            logger.info('[App] Clips AIでクリップを検出しました:', clips.length);
                          }}
                          onTranscriptionDetected={(transcription) => {
                            // Clips AIの文字起こし結果を通常の文字起こしとして保存
                            setTranscription(transcription);
                            logger.info('[App] Clips AIの文字起こし結果を保存しました:', transcription.length);
                            
                            // localStorageにも保存
                            try {
                              localStorage.setItem(`transcription_${videoPath}`, JSON.stringify(transcription));
                              logger.info('[App] 文字起こしデータをlocalStorageに保存しました');
                            } catch (error) {
                              logger.warn('[App] 文字起こしデータの保存に失敗しました:', error);
                            }
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="analysis-panels">
                      <div className="panel-section">
                        <div className="empty-state">
                          <p>文字起こしデータがありません。</p>
                          <p>「メディア」タブで動画を読み込み、文字起こしを実行してください。</p>
                        </div>
                      </div>
                      {videoPath && (
                        <div className="panel-section">
                          <ClipsAIPanel 
                            videoPath={videoPath}
                            projectFolders={projectFolders}
                            onClipsDetected={(clips) => {
                              // 検出されたクリップを既存のcutsに追加（オプション）
                              // または別の状態として管理
                              logger.info('[App] Clips AIでクリップを検出しました:', clips.length);
                            }}
                            onTranscriptionDetected={(transcription) => {
                              // Clips AIの文字起こし結果を通常の文字起こしとして保存
                              setTranscription(transcription);
                              logger.info('[App] Clips AIの文字起こし結果を保存しました:', transcription.length);
                              
                              // localStorageにも保存
                              try {
                                localStorage.setItem(`transcription_${videoPath}`, JSON.stringify(transcription));
                                logger.info('[App] 文字起こしデータをlocalStorageに保存しました');
                              } catch (error) {
                                logger.warn('[App] 文字起こしデータの保存に失敗しました:', error);
                              }
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="right-sidebar">
                  <div className="panel-section">
                    <h3 className="panel-title">分析統計</h3>
                    {transcription.length > 0 ? (
                      <div className="analysis-stats">
                        <div className="stat-item">
                          <span className="stat-label">総セグメント数:</span>
                          <span className="stat-value">{transcription.length}個</span>
                        </div>
                        <div className="stat-item">
                          <span className="stat-label">総文字数:</span>
                          <span className="stat-value">{transcription.reduce((sum, seg) => sum + (seg.text?.length || 0), 0)}文字</span>
                        </div>
                        <div className="stat-item">
                          <span className="stat-label">動画の長さ:</span>
                          <span className="stat-value">
                            {videoRef.current?.duration 
                              ? `${Math.floor(videoRef.current.duration / 60)}分${Math.floor(videoRef.current.duration % 60)}秒`
                              : '不明'}
                          </span>
                        </div>
                        {cuts.length > 0 && (
                          <div className="stat-item">
                            <span className="stat-label">検出された切り抜き:</span>
                            <span className="stat-value">{cuts.length}個</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="empty-state-small">
                        <p>文字起こしデータがありません</p>
                      </div>
                    )}
                  </div>

                  <div className="panel-section">
                    <RateLimitIndicator />
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'edit' && (
            <div className="tab-content">
              <div className="editor-layout">
                {/* 中央エリア - プレビュー + タイムライン */}
                <div className="center-area">
                  {/* プレビュー画面 */}
                  <div className="preview-section">
                    <VideoPlayer 
                      videoRef={videoRef} 
                      src={videoUrl}
                      textOverlayItems={textOverlayItems}
                      textStyle={textStyle}
                    />
                  </div>

                  {/* タイムライン */}
                  <div className="timeline-section">
                    <Timeline
                      videoRef={videoRef}
                      cuts={cuts}
                      onCutAdd={setCuts}
                      onCutExport={handleExport}
                      duration={videoRef.current?.duration}
                    />
                  </div>
                </div>

                {/* 右側パネル - フォント調整設定 */}
                <div className="right-panel">
                  {transcription.length > 0 && (
                    <>
                      <div className="panel-section">
                        <TextOverlayEditor
                          transcription={transcription}
                          onConfigChange={handleTextOverlayConfigChange}
                        />
                      </div>
                      <div className="panel-section">
                        <TextStylePanel
                          style={textStyle}
                          onStyleChange={setTextStyle}
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'export' && (
            <div className="tab-content">
              <div className="export-tab-layout">
                <div className="export-main">
                  {cuts.length > 0 ? (
                    <>
                      <div className="panel-section">
                        <BatchExportPanel
                          cuts={cuts}
                          inputPath={videoPath}
                          projectFolders={projectFolders}
                          exportSettings={exportSettings}
                        />
                      </div>
                      <div className="panel-section">
                        <ExportSettings
                          settings={exportSettings}
                          onSettingsChange={setExportSettings}
                        />
                      </div>
                    </>
                  ) : (
                    <div className="empty-state">
                      <p>切り抜きを追加すると、エクスポート設定が表示されます。</p>
                      <p>「編集」タブで切り抜きを作成してください。</p>
                    </div>
                  )}
                </div>

                <div className="right-sidebar">
                  {cuts.length > 0 && (
                    <div className="panel-section">
                      <h3 className="panel-title">エクスポート情報</h3>
                      <div className="export-info">
                        <div className="info-item">
                          <span className="info-label">切り抜き数:</span>
                          <span className="info-value">{cuts.length}個</span>
                        </div>
                        <div className="info-item">
                          <span className="info-label">解像度:</span>
                          <span className="info-value">{exportSettings.resolution}</span>
                        </div>
                        <div className="info-item">
                          <span className="info-label">ビットレート:</span>
                          <span className="info-value">{exportSettings.bitrate}</span>
                        </div>
                        <div className="info-item">
                          <span className="info-label">フレームレート:</span>
                          <span className="info-value">{exportSettings.framerate}fps</span>
                        </div>
                        <div className="info-item">
                          <span className="info-label">音声品質:</span>
                          <span className="info-value">{exportSettings.audioQuality}kbps</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="panel-section">
                    <TemplateManager onTemplateLoad={handleTemplateLoad} />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default App;

