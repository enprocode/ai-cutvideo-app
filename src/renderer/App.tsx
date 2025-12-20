import React, { useState, useRef } from 'react';
import VideoPlayer from './components/VideoPlayer';
import Timeline from './components/Timeline';
import TranscriptionView from './components/TranscriptionView';
import AISceneDetector from './components/AISceneDetector';
import VideoInput from './components/VideoInput';
import RateLimitIndicator from './components/RateLimitIndicator';
import ProgressIndicator from './components/ProgressIndicator';
import TimeRangeSelector from './components/TimeRangeSelector';
import TextOverlayEditor from './components/TextOverlayEditor';
import TextStylePanel from './components/TextStylePanel';
import BatchExportPanel from './components/BatchExportPanel';
import ExportSettings from './components/ExportSettings';
import TemplateManager from './components/TemplateManager';
import { transcribeAudio } from './services/whisper-service';
import { TranscriptionSegment, VideoCut, TextStyle, ExportSettings as ExportSettingsType } from '../shared/types';

function App() {
  const [videoPath, setVideoPath] = useState<string>('');
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [transcription, setTranscription] = useState<TranscriptionSegment[]>([]);
  const [cuts, setCuts] = useState<VideoCut[]>([]);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionProgress, setTranscriptionProgress] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [textStyle, setTextStyle] = useState<TextStyle>({
    fontSize: 24,
    fontColor: '#FFFFFF',
    position: 'bottom',
  });
  const [exportSettings, setExportSettings] = useState<ExportSettingsType>({
    resolution: '1080p',
    bitrate: '5000k',
    framerate: 30,
    audioQuality: 128,
  });
  const videoRef = useRef<HTMLVideoElement>(null);

  const handleVideoLoad = (path: string, isYouTube: boolean) => {
    setVideoPath(path);
    setVideoUrl(`file://${path}`);
    setTranscription([]);
    setCuts([]);
  };

  const handleTranscribe = async () => {
    if (!videoPath) return;

    setIsTranscribing(true);
    setTranscriptionProgress(0);
    
    try {
      // 一時的な音声ファイルパス
      const audioPath = `/tmp/audio_${Date.now()}.wav`;
      
      // 音声を抽出（Electron API経由）
      await (window as any).electronAPI.extractAudio(videoPath, audioPath);

      // 音声ファイルを読み込み
      const response = await fetch(`file://${audioPath}`);
      const arrayBuffer = await response.arrayBuffer();

      // Whisperで文字起こし
      const segments = await transcribeAudio(arrayBuffer, 'ja', (progress) => {
        setTranscriptionProgress(progress);
      });
      setTranscription(segments);
    } catch (error) {
      console.error('Transcription error:', error);
      alert('文字起こしに失敗しました');
    } finally {
      setIsTranscribing(false);
      setTranscriptionProgress(0);
    }
  };

  const handleExport = async (cut: VideoCut) => {
    if (!videoPath) return;

    try {
      const outputPath = `/tmp/cut_${cut.start}_${cut.end}.mp4`;
      await (window as any).electronAPI.processVideo(
        videoPath,
        outputPath,
        cut.start,
        cut.end
      );
      alert('切り抜き動画をエクスポートしました: ' + outputPath);
    } catch (error) {
      console.error('Export error:', error);
      alert('エクスポートに失敗しました');
    }
  };

  const handleTextOverlayConfigChange = (config: { text: any[]; style: TextStyle }) => {
    setTextStyle(config.style);
  };

  const handleTemplateLoad = (template: any) => {
    setTextStyle(template.textStyle);
    setExportSettings(template.exportSettings);
  };

  return (
    <div className="app">
      <header>
        <h1>AI切り抜き動画作成アプリ</h1>
        <RateLimitIndicator />
      </header>

      {!videoUrl ? (
        <VideoInput
          onVideoLoad={handleVideoLoad}
          onLoadingChange={setIsLoading}
        />
      ) : (
        <div className="main-content">
          <VideoPlayer videoRef={videoRef} src={videoUrl} />
          
          <div className="controls">
            <button onClick={handleTranscribe} disabled={isTranscribing}>
              {isTranscribing ? '文字起こし中...' : '文字起こし開始'}
            </button>
            <button onClick={() => {
              setVideoPath('');
              setVideoUrl('');
              setTranscription([]);
              setCuts([]);
            }}>
              別の動画を読み込む
            </button>
          </div>

          {isTranscribing && (
            <ProgressIndicator progress={transcriptionProgress} message="文字起こし中..." />
          )}

          {transcription.length > 0 && (
            <>
              <TranscriptionView
                segments={transcription}
                onSegmentClick={(start) => {
                  videoRef.current!.currentTime = start;
                }}
              />
              <AISceneDetector transcription={transcription} onCutAdd={setCuts} />
            </>
          )}

          <Timeline
            videoRef={videoRef}
            cuts={cuts}
            onCutAdd={setCuts}
            onCutExport={handleExport}
            duration={videoRef.current?.duration}
          />

          {transcription.length > 0 && (
            <div className="editing-panel">
              <TextOverlayEditor
                transcription={transcription}
                onConfigChange={handleTextOverlayConfigChange}
              />
              <TextStylePanel
                style={textStyle}
                onStyleChange={setTextStyle}
              />
            </div>
          )}

          {cuts.length > 0 && (
            <div className="export-panel">
              <BatchExportPanel
                cuts={cuts}
                inputPath={videoPath}
              />
              <ExportSettings
                settings={exportSettings}
                onSettingsChange={setExportSettings}
              />
              <TemplateManager onTemplateLoad={handleTemplateLoad} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default App;

