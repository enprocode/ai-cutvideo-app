import React, { useState, useRef, useEffect } from 'react';
import { TranscriptionSegment } from '@/shared/types';
import { logger } from '@/renderer/utils/logger';

interface TranscriptionViewProps {
  segments: TranscriptionSegment[];
  onSegmentClick: (start: number) => void;
  videoPath?: string;
  onTranscriptionLoad?: (transcription: TranscriptionSegment[], videoPath: string) => void;
}

export default function TranscriptionView({ segments, onSegmentClick, videoPath, onTranscriptionLoad }: TranscriptionViewProps) {
  const [visibleRange, setVisibleRange] = useState({ start: 0, end: 50 });
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleScroll = () => {
      const scrollTop = container.scrollTop;
      const itemHeight = 50; // 仮の高さ
      const visibleStart = Math.floor(scrollTop / itemHeight);
      const visibleEnd = visibleStart + Math.ceil(container.clientHeight / itemHeight) + 10;

      setVisibleRange({
        start: Math.max(0, visibleStart - 5),
        end: Math.min(segments.length, visibleEnd + 5),
      });
    };

    container.addEventListener('scroll', handleScroll);
    handleScroll(); // 初期化

    return () => {
      container.removeEventListener('scroll', handleScroll);
    };
  }, [segments.length]);

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const visibleSegments = segments.slice(visibleRange.start, visibleRange.end);
  const itemHeight = 50;
  const totalHeight = segments.length * itemHeight;
  const offsetY = visibleRange.start * itemHeight;

  const handleSave = async () => {
    if (!videoPath || segments.length === 0) {
      alert('保存する文字起こしデータがありません');
      return;
    }

    try {
      const result = await (window as any).electronAPI.saveTranscription(segments, videoPath);
      if (result.success) {
        alert(`文字起こしデータを保存しました:\n${result.filePath}`);
        logger.info('[TranscriptionView] 文字起こしデータを保存しました:', result.filePath);
      } else {
        alert(`保存に失敗しました: ${result.message}`);
        logger.error('[TranscriptionView] 保存エラー:', result.message);
      }
    } catch (error: any) {
      alert(`保存に失敗しました: ${error.message}`);
      logger.error('[TranscriptionView] 保存エラー:', error);
    }
  };

  const handleLoad = async () => {
    try {
      const result = await (window as any).electronAPI.loadTranscription();
      if (result.success && result.transcription && result.videoPath) {
        if (onTranscriptionLoad) {
          onTranscriptionLoad(result.transcription, result.videoPath);
        }
        alert(`文字起こしデータを読み込みました:\n${result.filePath}`);
        logger.info('[TranscriptionView] 文字起こしデータを読み込みました:', result.filePath);
      } else if (!result.success) {
        // キャンセルされた場合は何もしない
        if (result.message && !result.message.includes('キャンセル')) {
          alert(`読み込みに失敗しました: ${result.message}`);
          logger.error('[TranscriptionView] 読み込みエラー:', result.message);
        }
      }
    } catch (error: any) {
      alert(`読み込みに失敗しました: ${error.message}`);
      logger.error('[TranscriptionView] 読み込みエラー:', error);
    }
  };

  return (
    <div className="transcription-view">
      <div className="transcription-header">
        <h3>文字起こし</h3>
        <div className="transcription-actions">
          {segments.length > 0 && videoPath && (
            <button onClick={handleSave} className="btn-small btn-primary">
              保存
            </button>
          )}
          <button onClick={handleLoad} className="btn-small btn-secondary">
            読み込み
          </button>
        </div>
      </div>
      <div
        ref={containerRef}
        className="transcription-list"
        style={{ height: '400px', overflowY: 'auto' }}
      >
        <div style={{ height: totalHeight, position: 'relative' }}>
          <div style={{ transform: `translateY(${offsetY}px)` }}>
            {visibleSegments.map((segment, index) => {
              const actualIndex = visibleRange.start + index;
              return (
                <div
                  key={actualIndex}
                  className="transcription-segment"
                  onClick={() => onSegmentClick(segment.start)}
                  style={{ height: itemHeight }}
                >
                  <span className="segment-time">
                    {formatTime(segment.start)} - {formatTime(segment.end)}
                  </span>
                  <span className="segment-text">{segment.text}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

