import React, { useState, useRef, useEffect } from 'react';
import { TranscriptionSegment } from '../../shared/types';

interface TranscriptionViewProps {
  segments: TranscriptionSegment[];
  onSegmentClick: (start: number) => void;
}

export default function TranscriptionView({ segments, onSegmentClick }: TranscriptionViewProps) {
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

  return (
    <div className="transcription-view">
      <h3>文字起こし</h3>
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

